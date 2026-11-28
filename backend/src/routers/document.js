import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { Router } from "express";
import { pool } from "../config/db.js";
import { uploadMiddleware } from "../config/upload.js";
import { documentQueue } from "../queues/documentQueue.js";

const router = Router();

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
    const fileExt = path.extname(req.file.originalname).toLowerCase().replace(".", "") || "unknown";

    await client.query("BEGIN");

    const docResult = await client.query(
      `
      INSERT INTO documents (
        filename, file_type, file_hash, storage_path, size_bytes, status
      )
      VALUES ($1, $2, $3, $4, $5, 'queued')
      RETURNING id, filename, file_type, file_hash, size_bytes, status, created_at;
      `,
      [req.file.originalname, fileExt, fileHash, filePath, req.file.size]
    );

    const document = docResult.rows[0];

    await client.query(
      `
      INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
      VALUES ($1, 'upload', 'completed', 0, $2::jsonb);
      `,
      [
        document.id,
        JSON.stringify({
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
        }),
      ]
    );

    await client.query("COMMIT");

    const job = await documentQueue.add("process-document", {
      documentId: document.id,
      filePath,
      fileType: fileExt,
      filename: req.file.originalname,
    });

    return res.status(202).json({
      message: "File uploaded and queued for processing.",
      document,
      jobId: job.id,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    await fs.unlink(filePath).catch(() => {});
    console.error("Upload error:", err);
    return res.status(500).json({ error: "Failed to upload document." });
  } finally {
    client.release();
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM documents WHERE id = $1;`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Document not found." });
    }
    return res.json({ document: rows[0] });
  } catch (err) {
    console.error("Get document error:", err);
    return res.status(500).json({ error: "Failed to fetch document." });
  }
});

export default router;