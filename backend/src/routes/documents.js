import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { Router } from "express";
import { pool } from "../config/db.js";
import { uploadMiddleware } from "../config/upload.js";
import { documentQueue } from "../queues/documentQueue.js";

const router = Router();
const PROCESSOR_URL = process.env.PYTHON_PROCESSOR_URL || "http://127.0.0.1:8000";

// UUID format validation helper (Issue #10 fix)
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUUID(id, res) {
  if (!UUID_REGEX.test(id)) {
    res.status(400).json({ error: "Invalid document ID format. Expected a UUID." });
    return false;
  }
  return true;
}

async function computeSha256(filePath) {
  const buffer = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

// ─── Upload a document ───────────────────────────────────────────────────────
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
      `INSERT INTO documents (filename, file_type, file_hash, storage_path, size_bytes, status)
       VALUES ($1, $2, $3, $4, $5, 'queued')
       RETURNING id, filename, file_type, file_hash, size_bytes, status, created_at;`,
      [req.file.originalname, fileExt, fileHash, filePath, req.file.size]
    );
    const document = docResult.rows[0];
    await client.query(
      `INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
       VALUES ($1, 'upload', 'completed', 0, $2::jsonb);`,
      [document.id, JSON.stringify({ mimeType: req.file.mimetype, sizeBytes: req.file.size })]
    );
    await client.query("COMMIT");

    // Queue uses defaultJobOptions from documentQueue — no duplicate options (Issue #6 fix)
    const job = await documentQueue.add("process-document", {
      documentId: document.id,
      filePath,
      fileType: fileExt,
      filename: req.file.originalname,
    });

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

// ─── Semantic Search via FastAPI + PostgreSQL metadata enrichment ─────────────
router.post("/search", async (req, res) => {
  const { query, top_k = 5, file_type = "" } = req.body || {};
  if (!query || typeof query !== "string" || !query.trim()) {
    return res.status(400).json({ error: "Field 'query' is required." });
  }

  const startedAt = Date.now();
  try {
    const requestedTopK = Math.min(50, Math.max(1, Number(top_k) || 5));
    const pyRes = await fetch(`${PROCESSOR_URL}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim(), top_k: requestedTopK }),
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
          .filter((id) => id && UUID_REGEX.test(id))
      ),
    ];
    const pineconeIds = matches.map((m) => m.id).filter(Boolean);

    let docsById = {};
    let invoicesByDocId = {};
    let chunksByPineconeId = {};

    if (docIds.length > 0) {
      const [docsRes, invRes, chunksRes] = await Promise.all([
        pool.query(
          `SELECT id, filename, file_type, page_count, status, created_at
           FROM documents
           WHERE id = ANY($1::uuid[]);`,
          [docIds]
        ),
        pool.query(
          `SELECT DISTINCT ON (document_id)
             document_id, invoice_number, invoice_date, supplier_name, customer_name,
             total, currency, review_status
           FROM invoices
           WHERE document_id = ANY($1::uuid[])
           ORDER BY document_id, created_at DESC;`,
          [docIds]
        ),
        pineconeIds.length > 0
          ? pool.query(
              `SELECT pinecone_id, page_number, chunk_index
               FROM chunks
               WHERE pinecone_id = ANY($1::text[]);`,
              [pineconeIds]
            )
          : Promise.resolve({ rows: [] }),
      ]);

      docsById = Object.fromEntries(docsRes.rows.map((d) => [d.id, d]));
      invoicesByDocId = Object.fromEntries(invRes.rows.map((inv) => [inv.document_id, inv]));
      chunksByPineconeId = Object.fromEntries(
        chunksRes.rows.map((c) => [c.pinecone_id, c])
      );
    }

    let enrichedMatches = matches.map((m) => {
      const docId = typeof m.id === "string" ? m.id.split("_chunk_")[0] : null;
      const chunkMeta = chunksByPineconeId[m.id] || null;
      return {
        ...m,
        documentId: docId,
        document: docId ? docsById[docId] || null : null,
        invoice: docId ? invoicesByDocId[docId] || null : null,
        page_number: chunkMeta?.page_number ?? null,
        chunk_index: chunkMeta?.chunk_index ?? null,
      };
    });

    if (typeof file_type === "string" && file_type.trim()) {
      const targetType = file_type.trim().toLowerCase();
      enrichedMatches = enrichedMatches.filter(
        (m) => (m.document?.file_type || "").toLowerCase() === targetType
      );
    }

    return res.json({
      query: query.trim(),
      namespace: searchData?.results?.namespace,
      duration_ms: Date.now() - startedAt,
      matches: enrichedMatches,
    });
  } catch (err) {
    console.error("Search error:", err);
    return res.status(500).json({ error: "Failed to perform semantic search." });
  }
});

// ─── Full document details ───────────────────────────────────────────────────
router.get("/:id/details", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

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

// ─── List documents with pagination & keyword filtering (Task 5) ─────────────
//     Optional query params: ?status=completed&q=invoice&page=1&limit=20
router.get("/", async (req, res) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const keyword = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const filterParams = [];
    const conditions = [];
    let paramIdx = 1;

    if (status) {
      filterParams.push(status);
      conditions.push(`d.status = $${paramIdx}`);
      paramIdx++;
    }

    if (keyword) {
      filterParams.push(`%${keyword}%`);
      const likeParam = `$${paramIdx}`;
      paramIdx++;

      filterParams.push(keyword);
      const tsParam = `$${paramIdx}`;
      paramIdx++;

      conditions.push(`(
        d.filename ILIKE ${likeParam}
        OR d.file_type ILIKE ${likeParam}
        OR EXISTS (
          SELECT 1 FROM document_pages dp
          WHERE dp.document_id = d.id
            AND dp.search_vector @@ plainto_tsquery('english', ${tsParam})
        )
        OR EXISTS (
          SELECT 1 FROM invoices inv
          WHERE inv.document_id = d.id
            AND (
              inv.invoice_number ILIKE ${likeParam}
              OR inv.supplier_name ILIKE ${likeParam}
              OR inv.customer_name ILIKE ${likeParam}
            )
        )
      )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const countResult = await pool.query(
      `SELECT COUNT(*) AS total FROM documents d ${whereClause};`,
      filterParams.slice()
    );
    const total = parseInt(countResult.rows[0].total, 10);

    const { rows } = await pool.query(
      `SELECT d.id, d.filename, d.file_type, d.size_bytes, d.page_count, d.status,
              d.retry_count, d.error_message, d.created_at, d.updated_at
       FROM documents d
       ${whereClause}
       ORDER BY d.created_at DESC
       LIMIT $${paramIdx} OFFSET $${paramIdx + 1};`,
      [...filterParams, limit, offset]
    );

    return res.json({
      documents: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("List documents error:", err);
    return res.status(500).json({ error: "Failed to list documents." });
  }
});

// ─── Cross-verify two documents (PDF-to-PDF or PDF-to-Excel) ─────────────────
router.post("/cross-verify", async (req, res) => {
  const { sourceDocumentId, targetDocumentId, tolerance = 0.05 } = req.body || {};
  if (!sourceDocumentId || !targetDocumentId) {
    return res.status(400).json({ error: "Both 'sourceDocumentId' and 'targetDocumentId' are required." });
  }
  if (!validateUUID(sourceDocumentId, res) || !validateUUID(targetDocumentId, res)) return;

  try {
    const loadInvoice = async (docId) => {
      const invRes = await pool.query(
        `SELECT * FROM invoices WHERE document_id = $1 ORDER BY created_at DESC LIMIT 1;`,
        [docId]
      );
      if (invRes.rows.length === 0) return null;
      const inv = invRes.rows[0];
      const itemsRes = await pool.query(
        `SELECT description, quantity, unit_price, line_total FROM invoice_line_items WHERE invoice_id = $1 ORDER BY line_no ASC;`,
        [inv.id]
      );
      return { ...inv, line_items: itemsRes.rows };
    };

    const [sourceInv, targetInv] = await Promise.all([
      loadInvoice(sourceDocumentId),
      loadInvoice(targetDocumentId),
    ]);

    if (!sourceInv || !targetInv) {
      return res.status(404).json({ error: "Extracted invoice data not found for one or both documents." });
    }

    const pyRes = await fetch(`${PROCESSOR_URL}/cross-verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: sourceInv, target: targetInv, tolerance }),
    });

    if (!pyRes.ok) {
      const errText = await pyRes.text();
      return res.status(502).json({ error: "Cross-verification service failed", detail: errText });
    }

    const verification = await pyRes.json();
    return res.json({
      sourceDocumentId,
      targetDocumentId,
      verification,
    });
  } catch (err) {
    console.error("Cross-verify error:", err);
    return res.status(500).json({ error: "Failed to cross-verify documents." });
  }
});

// ─── Processing events timeline for a document ──────────────────────────────
router.get("/:id/events", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

  try {
    const { rows } = await pool.query(
      `SELECT id, stage, status, duration_ms, details, created_at
       FROM processing_events
       WHERE document_id = $1
       ORDER BY created_at ASC;`,
      [id]
    );
    return res.json({ documentId: id, events: rows });
  } catch (err) {
    console.error("Get events error:", err);
    return res.status(500).json({ error: "Failed to fetch processing events." });
  }
});

// ─── Manual correction of invoice fields (Issue #5 fix — Task 4) ────────────
router.patch("/:id/correct", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

  const corrections = req.body?.corrections;
  if (
    !corrections ||
    typeof corrections !== "object" ||
    Array.isArray(corrections) ||
    Object.keys(corrections).length === 0
  ) {
    return res.status(400).json({
      error: "Request body must include 'corrections' object with field:value pairs.",
      example: { corrections: { invoice_number: "INV-001", total: 150.0 } },
    });
  }

  const ALLOWED_FIELDS = new Set([
    "invoice_number",
    "invoice_date",
    "supplier_name",
    "customer_name",
    "subtotal",
    "tax",
    "total",
    "currency",
  ]);

  const invalidFields = Object.keys(corrections).filter((f) => !ALLOWED_FIELDS.has(f));
  if (invalidFields.length > 0) {
    return res.status(400).json({
      error: `Invalid fields: ${invalidFields.join(", ")}. Allowed: ${[...ALLOWED_FIELDS].join(", ")}`,
    });
  }

  const client = await pool.connect();
  try {
    const invoiceRes = await client.query(
      `SELECT * FROM invoices WHERE document_id = $1 ORDER BY created_at DESC LIMIT 1;`,
      [id]
    );
    if (invoiceRes.rows.length === 0) {
      return res.status(404).json({ error: "No invoice found for this document." });
    }

    const invoice = invoiceRes.rows[0];
    const invoiceId = invoice.id;

    await client.query("BEGIN");

    for (const [field, newValue] of Object.entries(corrections)) {
      const oldValue = invoice[field] != null ? String(invoice[field]) : null;

      // Update the invoice field (field name is validated against ALLOWED_FIELDS above)
      await client.query(
        `UPDATE invoices SET ${field} = $1, updated_at = NOW() WHERE id = $2;`,
        [newValue, invoiceId]
      );

      // Log the correction in audit table
      await client.query(
        `INSERT INTO corrections (invoice_id, field, old_value, new_value, corrected_by)
         VALUES ($1, $2, $3, $4, $5);`,
        [invoiceId, field, oldValue, newValue != null ? String(newValue) : null, "user"]
      );
    }

    // Mark review status as corrected
    await client.query(
      `UPDATE invoices SET review_status = 'corrected', updated_at = NOW() WHERE id = $1;`,
      [invoiceId]
    );

    await client.query("COMMIT");

    const updatedRes = await client.query(`SELECT * FROM invoices WHERE id = $1;`, [invoiceId]);

    return res.json({
      message: "Corrections applied successfully.",
      invoice: updatedRes.rows[0],
      corrected_fields: Object.keys(corrections),
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Correction error:", err);
    return res.status(500).json({ error: "Failed to apply corrections." });
  } finally {
    client.release();
  }
});

// ─── Reprocess a failed document (Issue #5 fix — Task 4) ────────────────────
router.post("/:id/reprocess", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

  try {
    const docRes = await pool.query(
      `SELECT id, filename, file_type, storage_path, status FROM documents WHERE id = $1;`,
      [id]
    );
    if (docRes.rows.length === 0) {
      return res.status(404).json({ error: "Document not found." });
    }

    const doc = docRes.rows[0];
    if (doc.status !== "failed") {
      return res.status(400).json({
        error: `Document status is '${doc.status}'. Only failed documents can be reprocessed.`,
      });
    }

    // Reset document status to queued
    await pool.query(
      `UPDATE documents SET status = 'queued', error_message = NULL, updated_at = NOW() WHERE id = $1;`,
      [id]
    );

    // Log the reprocess event
    await pool.query(
      `INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
       VALUES ($1, 'reprocess', 'queued', 0, '{}'::jsonb);`,
      [id]
    );

    // Re-queue the job (uses queue defaultJobOptions)
    const job = await documentQueue.add("process-document", {
      documentId: doc.id,
      filePath: doc.storage_path,
      fileType: doc.file_type,
      filename: doc.filename,
    });

    return res.status(202).json({
      message: "Document re-queued for processing.",
      documentId: doc.id,
      jobId: job.id,
    });
  } catch (err) {
    console.error("Reprocess error:", err);
    return res.status(500).json({ error: "Failed to reprocess document." });
  }
});

// ─── Delete a document & its local file (CASCADE cleans child tables) ──────
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

  try {
    const docRes = await pool.query(
      `SELECT id, filename, storage_path FROM documents WHERE id = $1;`,
      [id]
    );
    if (docRes.rows.length === 0) {
      return res.status(404).json({ error: "Document not found." });
    }

    const doc = docRes.rows[0];
    await pool.query(`DELETE FROM documents WHERE id = $1;`, [id]);

    if (doc.storage_path) {
      await fs.unlink(doc.storage_path).catch(() => {});
    }

    return res.json({
      message: "Document deleted successfully.",
      deletedId: doc.id,
      filename: doc.filename,
    });
  } catch (err) {
    console.error("Delete document error:", err);
    return res.status(500).json({ error: "Failed to delete document." });
  }
});

// ─── Get a single document ──────────────────────────────────────────────────
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  if (!validateUUID(id, res)) return;

  try {
    const { rows } = await pool.query(`SELECT * FROM documents WHERE id = $1;`, [id]);
    if (rows.length === 0) return res.status(404).json({ error: "Document not found." });
    return res.json({ document: rows[0] });
  } catch (err) {
    console.error("Get document error:", err);
    return res.status(500).json({ error: "Failed to fetch document." });
  }
});

export default router;
