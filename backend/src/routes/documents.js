import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { Router } from "express";
import { pool } from "../config/db.js";
import { uploadMiddleware } from "../config/upload.js";
import { documentQueue } from "../queues/documentQueue.js";

const router = Router();
const PROCESSOR_URL = process.env.PYTHON_PROCESSOR_URL || "http://127.0.0.1:8000";

async function computeSha256(filePath) {
  const buffer = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

router.post("/upload", uploadMiddleware.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded. Use form field 'file'." });
  }
  const filePath = req.file.path;
  const client = await pool.connect();
  try {
    const fileHash = await computeSha256(filePath);

    const existing = await client.query(
      `SELECT id, filename, file_type, file_hash, size_bytes, status, created_at
       FROM documents WHERE file_hash = $1 LIMIT 1;`,
      [fileHash]
    );
    if (existing.rows.length > 0) {
      await fs.unlink(filePath).catch(() => {});
      return res.status(200).json({
        message: "Duplicate file detected. Returning existing document.",
        duplicate: true,
        document: existing.rows[0],
      });
    }

    const fileExt = path.extname(req.file.originalname).toLowerCase().replace(".", "") || "unknown";
    await client.query("BEGIN");
    const docResult = await client.query(
      `INSERT INTO documents (filename, file_type, file_hash, storage_path, size_bytes, status) VALUES ($1, $2, $3, $4, $5, 'queued') RETURNING id, filename, file_type, file_hash, size_bytes, status, created_at;`,
      [req.file.originalname, fileExt, fileHash, filePath, req.file.size]
    );
    const document = docResult.rows[0];
    await client.query(
      `INSERT INTO processing_events (document_id, stage, status, duration_ms, details) VALUES ($1, 'upload', 'completed', 0, $2::jsonb);`,
      [document.id, JSON.stringify({ mimeType: req.file.mimetype, sizeBytes: req.file.size })]
    );
    await client.query("COMMIT");
    const job = await documentQueue.add(
      "process-document",
      {
        documentId: document.id,
        filePath,
        fileType: fileExt,
        filename: req.file.originalname,
      },
      {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 3000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      }
    );
    return res.status(202).json({ message: "File uploaded and queued for processing.", document, jobId: job.id });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    await fs.unlink(filePath).catch(() => {});
    console.error("Upload error:", err);
    return res.status(500).json({ error: "Failed to upload document." });
  } finally {
    client.release();
  }
});

// Semantic Search via FastAPI + PostgreSQL metadata enrichment
router.post("/search", async (req, res) => {
  const { query, top_k = 5 } = req.body || {};
  if (!query || typeof query !== "string" || !query.trim()) {
    return res.status(400).json({ error: "Field 'query' is required." });
  }

  try {
    const pyRes = await fetch(`${PROCESSOR_URL}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim(), top_k: Number(top_k) || 5 }),
    });

    if (!pyRes.ok) {
      const errText = await pyRes.text();
      return res.status(502).json({ error: "Search service failed", detail: errText });
    }

    const searchData = await pyRes.json();
    const matches = searchData?.results?.matches || [];

    const docIds = [
      ...new Set(
        matches
          .map((m) => (typeof m.id === "string" ? m.id.split("_chunk_")[0] : null))
          .filter(Boolean)
      ),
    ];

    let docsById = {};
    if (docIds.length > 0) {
      const { rows } = await pool.query(
        `SELECT id, filename, file_type, status, created_at FROM documents WHERE id = ANY($1::uuid[]);`,
        [docIds]
      );
      docsById = Object.fromEntries(rows.map((d) => [d.id, d]));
    }

    const enrichedMatches = matches.map((m) => {
      const docId = typeof m.id === "string" ? m.id.split("_chunk_")[0] : null;
      return {
        ...m,
        documentId: docId,
        document: docId ? docsById[docId] || null : null,
      };
    });

    return res.json({
      query: query.trim(),
      namespace: searchData?.results?.namespace,
      matches: enrichedMatches,
    });
  } catch (err) {
    console.error("Search error:", err);
    return res.status(500).json({ error: "Failed to perform semantic search." });
  }
});

// Full document details (document + pages + chunks + invoices + line_items + validation_issues + events)
router.get("/:id/details", async (req, res) => {
  const { id } = req.params;
  try {
    const docRes = await pool.query(`SELECT * FROM documents WHERE id = $1;`, [id]);
    if (docRes.rows.length === 0) {
      return res.status(404).json({ error: "Document not found." });
    }

    const [pagesRes, chunksRes, invoicesRes, eventsRes] = await Promise.all([
      pool.query(
        `SELECT id, document_id, page_number, text, method, ocr_confidence
         FROM document_pages
         WHERE document_id = $1
         ORDER BY page_number ASC;`,
        [id]
      ),
      pool.query(
        `SELECT id, document_id, page_number, chunk_index, content, pinecone_id, embedding_model, created_at
         FROM chunks
         WHERE document_id = $1
         ORDER BY chunk_index ASC;`,
        [id]
      ),
      pool.query(
        `SELECT *
         FROM invoices
         WHERE document_id = $1
         ORDER BY created_at ASC;`,
        [id]
      ),
      pool.query(
        `SELECT id, document_id, stage, status, duration_ms, details, created_at
         FROM processing_events
         WHERE document_id = $1
         ORDER BY created_at ASC;`,
        [id]
      ),
    ]);

    const invoices = invoicesRes.rows;
    let validationIssues = [];

    if (invoices.length > 0) {
      const invoiceIds = invoices.map((inv) => inv.id);

      const [lineItemsRes, issuesRes] = await Promise.all([
        pool.query(
          `SELECT *
           FROM invoice_line_items
           WHERE invoice_id = ANY($1::uuid[])
           ORDER BY line_no ASC;`,
          [invoiceIds]
        ),
        pool.query(
          `SELECT id, invoice_id, rule, severity, message, field, resolved, created_at
           FROM validation_issues
           WHERE invoice_id = ANY($1::uuid[])
           ORDER BY created_at ASC;`,
          [invoiceIds]
        ),
      ]);

      const itemsByInvoice = lineItemsRes.rows.reduce((acc, item) => {
        (acc[item.invoice_id] ||= []).push(item);
        return acc;
      }, {});

      for (const inv of invoices) {
        inv.line_items = itemsByInvoice[inv.id] || [];
      }

      validationIssues = issuesRes.rows;
    }

    return res.json({
      document: docRes.rows[0],
      pages: pagesRes.rows,
      chunks: chunksRes.rows,
      invoices,
      validation_issues: validationIssues,
      events: eventsRes.rows,
    });
  } catch (err) {
    console.error("Get document details error:", err);
    return res.status(500).json({
      error: "Failed to fetch document details.",
      detail: err.message,
    });
  }
});

// List documents (optional ?status=completed)
router.get("/", async (req, res) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const params = [];
    let whereClause = "";

    if (status) {
      params.push(status);
      whereClause = "WHERE status = $1";
    }

    const { rows } = await pool.query(
      `SELECT id, filename, file_type, size_bytes, page_count, status, retry_count, error_message, created_at, updated_at
       FROM documents
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT 50;`,
      params
    );

    return res.json({ documents: rows });
  } catch (err) {
    console.error("List documents error:", err);
    return res.status(500).json({ error: "Failed to list documents." });
  }
});

// Processing events timeline for a document
router.get("/:id/events", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, stage, status, duration_ms, details, created_at
       FROM processing_events
       WHERE document_id = $1
       ORDER BY created_at ASC;`,
      [req.params.id]
    );
    return res.json({ documentId: req.params.id, events: rows });
  } catch (err) {
    console.error("Get events error:", err);
    return res.status(500).json({ error: "Failed to fetch processing events." });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT * FROM documents WHERE id = $1;`, [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: "Document not found." });
    return res.json({ document: rows[0] });
  } catch (err) {
    console.error("Get document error:", err);
    return res.status(500).json({ error: "Failed to fetch document." });
  }
});

export default router;