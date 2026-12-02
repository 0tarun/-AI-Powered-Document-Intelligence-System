import fs from "node:fs/promises";
import { Worker } from "bullmq";
import "dotenv/config";
import { redisConnection } from "../config/redis.js";
import { pool } from "../config/db.js";
import { DOCUMENT_QUEUE_NAME } from "../queues/documentQueue.js";

const PROCESSOR_URL = process.env.PYTHON_PROCESSOR_URL || "http://127.0.0.1:8000";

console.log(`Starting BullMQ worker for queue "${DOCUMENT_QUEUE_NAME}"...`);

const worker = new Worker(
  DOCUMENT_QUEUE_NAME,
  async (job) => {
    const startTime = Date.now();
    const { documentId, filePath, fileType, filename } = job.data;

    console.log(`[Job ${job.id}] Processing document ${documentId} (${filename})...`);

    const client = await pool.connect();
    try {
      await client.query(
        `UPDATE documents SET status = 'processing', updated_at = NOW() WHERE id = $1;`,
        [documentId]
      );

      await client.query(
        `
        INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
        VALUES ($1, 'worker_start', 'started', 0, $2::jsonb);
        `,
        [documentId, JSON.stringify({ jobId: job.id, fileType, filePath })]
      );

      // Call Python processor -> Extract -> Analyze -> Validate -> Pinecone indexing
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5 * 60 * 1000);

      let processorResult;
      try {
        let fileBuffer;
        try {
          fileBuffer = await fs.readFile(filePath);
        } catch (readErr) {
          if (readErr?.code === "ENOENT") {
            throw new Error(
              "Uploaded file is missing on server (Render ephemeral storage resets on redeploy). Please delete and re-upload this document."
            );
          }
          throw readErr;
        }
        const formData = new FormData();
        formData.append("file", new Blob([fileBuffer]), filename || "document");
        formData.append("document_id", String(documentId));
        if (fileType) formData.append("file_type", String(fileType));
        formData.append("index_to_pinecone", "true");

        const response = await fetch(`${PROCESSOR_URL}/process-upload`, {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Processor HTTP ${response.status}: ${errorText}`);
        }

        processorResult = await response.json();
      } finally {
        clearTimeout(timeoutId);
      }

      await client.query("BEGIN");

      // 1. Save extracted pages into document_pages
      const pages = processorResult?.extraction?.pages || processorResult?.pages || [];
      const extractionMethod =
        processorResult?.extraction?.method || processorResult?.method || fileType || "extractor";

      const savedPages = [];

      if (Array.isArray(pages) && pages.length > 0) {
        for (let i = 0; i < pages.length; i++) {
          const p = pages[i];
          const pageNumber = p.page_number ?? p.page ?? i + 1;
          const pageText = typeof p === "string" ? p : p.text ?? p.content ?? "";
          const method = p.method || extractionMethod;
          const ocrConfidence = p.ocr_confidence ?? null;

          await client.query(
            `
            INSERT INTO document_pages (document_id, page_number, text, method, ocr_confidence)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (document_id, page_number)
            DO UPDATE SET text = EXCLUDED.text,
                          method = EXCLUDED.method,
                          ocr_confidence = EXCLUDED.ocr_confidence;
            `,
            [documentId, pageNumber, pageText, method, ocrConfidence]
          );
          savedPages.push({ pageNumber, text: pageText });
        }
      } else {
        const fullText =
          processorResult?.extraction?.full_text ||
          processorResult?.extraction?.text ||
          processorResult?.text ||
          "";
        if (fullText.trim()) {
          await client.query(
            `
            INSERT INTO document_pages (document_id, page_number, text, method)
            VALUES ($1, 1, $2, $3)
            ON CONFLICT (document_id, page_number)
            DO UPDATE SET text = EXCLUDED.text, method = EXCLUDED.method;
            `,
            [documentId, fullText, extractionMethod]
          );
          savedPages.push({ pageNumber: 1, text: fullText });
        }
      }

      // 2. Save chunks into chunks table (from processorResult or fallback from savedPages)
      let chunks = processorResult?.indexing?.chunks || processorResult?.chunks || [];
      const embeddingModel =
        processorResult?.indexing?.embedding_model ||
        processorResult?.embedding_model ||
        "llama-text-embed-v2";

      if ((!Array.isArray(chunks) || chunks.length === 0) && savedPages.length > 0) {
        const chunkSize = 1000;
        const derivedChunks = [];
        let idx = 0;

        for (const sp of savedPages) {
          const clean = (sp.text || "").trim();
          if (!clean) continue;
          for (let start = 0; start < clean.length; start += chunkSize) {
            derivedChunks.push({
              chunk_index: idx,
              page_number: sp.pageNumber,
              content: clean.slice(start, start + chunkSize),
              pinecone_id: `${documentId}_chunk_${idx}`,
            });
            idx++;
          }
        }
        chunks = derivedChunks;
      }

      if (Array.isArray(chunks) && chunks.length > 0) {
        for (let i = 0; i < chunks.length; i++) {
          const c = chunks[i];
          const chunkIndex = c.chunk_index ?? i;
          const content =
            typeof c === "string"
              ? c
              : c.text || c.chunk_text || c.content || c.fields?.chunk_text || "";
          if (!content.trim()) continue;

          const pineconeId = c.id || c.pinecone_id || `${documentId}_chunk_${chunkIndex}`;
          const pageNumber = c.page_number ?? null;

          await client.query(
            `
            INSERT INTO chunks (document_id, page_number, chunk_index, content, pinecone_id, embedding_model)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (document_id, chunk_index)
            DO UPDATE SET content = EXCLUDED.content,
                          pinecone_id = EXCLUDED.pinecone_id,
                          embedding_model = EXCLUDED.embedding_model;
            `,
            [documentId, pageNumber, chunkIndex, content, pineconeId, embeddingModel]
          );
        }
      }

      // 3. Save structured invoice analysis, line items & validation issues
      const analysis = processorResult?.analysis || {};
      const validation = processorResult?.validation || {};

      if (analysis && typeof analysis === "object" && Object.keys(analysis).length > 0) {
        const keyFields = Array.isArray(analysis.key_fields) ? analysis.key_fields : [];
        const findKeyField = (...names) => {
          const hit = keyFields.find((kf) =>
            names.some((n) => String(kf?.name || "").toLowerCase().includes(n))
          );
          return hit?.value ? String(hit.value).trim() : null;
        };

        const rawDate = analysis.invoice_date ?? findKeyField("invoice date", "date");
        const parsedDate =
          rawDate && /^\d{4}-\d{2}-\d{2}$/.test(String(rawDate).trim())
            ? String(rawDate).trim()
            : null;

        const invoiceNumber =
          analysis.invoice_number ?? findKeyField("invoice number", "invoice no", "invoice #") ?? null;
        const supplierName =
          analysis.supplier_name ?? analysis.vendor_name ?? findKeyField("supplier", "vendor", "from") ?? null;
        const customerName =
          analysis.customer_name ?? analysis.client_name ?? findKeyField("customer", "billed to", "client") ?? null;

        const fin = analysis.financials || {};
        const subtotal = analysis.subtotal ?? fin.subtotal ?? null;
        const tax = analysis.tax ?? analysis.tax_amount ?? fin.tax ?? null;
        const total = analysis.total ?? analysis.total_amount ?? fin.total ?? null;
        const currency = (analysis.currency || fin.currency || "USD").slice(0, 3).toUpperCase();

        // Check for duplicate invoice across other documents (Task 3)
        let isDuplicateInvoice = false;
        if (invoiceNumber) {
          const dupCheck = await client.query(
            `SELECT id, document_id FROM invoices
             WHERE LOWER(invoice_number) = LOWER($1)
               AND LOWER(COALESCE(supplier_name, '')) = LOWER(COALESCE($2, ''))
               AND document_id != $3
             LIMIT 1;`,
            [invoiceNumber, supplierName, documentId]
          );
          isDuplicateInvoice = dupCheck.rows.length > 0;
        }

        const issues =
          validation.issues ||
          [
            ...(validation.errors || []).map((msg) => ({
              rule: msg?.code || "validation_error",
              severity: "error",
              message: typeof msg === "string" ? msg : msg.message || JSON.stringify(msg),
              field: msg?.field ?? null,
            })),
            ...(validation.warnings || []).map((msg) => ({
              rule: msg?.code || "validation_warning",
              severity: "warning",
              message: typeof msg === "string" ? msg : msg.message || JSON.stringify(msg),
              field: msg?.field ?? null,
            })),
          ];

        if (isDuplicateInvoice) {
          issues.push({
            rule: "DUPLICATE_INVOICE",
            severity: "warning",
            message: `Duplicate invoice detected: '${invoiceNumber}' from supplier '${supplierName || "unknown"}' already exists.`,
            field: "invoice_number",
          });
        }

        const needsReview =
          validation.is_valid === false ||
          validation.status === "passed_with_warnings" ||
          issues.length > 0;

        const invoiceRes = await client.query(
          `
          INSERT INTO invoices (
            document_id, invoice_number, invoice_date, supplier_name, customer_name,
            subtotal, tax, total, currency, field_confidence, raw_extraction, review_status
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12)
          RETURNING id;
          `,
          [
            documentId,
            invoiceNumber,
            parsedDate,
            supplierName,
            customerName,
            subtotal,
            tax,
            total,
            currency,
            JSON.stringify(analysis.field_confidence || {}),
            JSON.stringify(analysis),
            needsReview ? "needs_review" : "pending",
          ]
        );

        const invoiceId = invoiceRes.rows[0].id;

        // 4. Save invoice line items if present
        const lineItems = analysis.line_items || analysis.items || [];
        if (Array.isArray(lineItems) && lineItems.length > 0) {
          for (let i = 0; i < lineItems.length; i++) {
            const item = lineItems[i];
            await client.query(
              `
              INSERT INTO invoice_line_items (
                invoice_id, line_no, description, quantity, unit_price, line_total
              )
              VALUES ($1, $2, $3, $4, $5, $6)
              ON CONFLICT (invoice_id, line_no)
              DO UPDATE SET description = EXCLUDED.description,
                            quantity = EXCLUDED.quantity,
                            unit_price = EXCLUDED.unit_price,
                            line_total = EXCLUDED.line_total;
              `,
              [
                invoiceId,
                item.line_no ?? i + 1,
                item.description || item.name || "Item",
                item.quantity ?? 1,
                item.unit_price ?? 0,
                item.line_total ?? item.total ?? 0,
              ]
            );
          }
        }

        // 5. Save validation issues if any
        if (Array.isArray(issues) && issues.length > 0) {
          for (const issue of issues) {
            await client.query(
              `
              INSERT INTO validation_issues (invoice_id, rule, severity, message, field)
              VALUES ($1, $2, $3, $4, $5);
              `,
              [
                invoiceId,
                issue.rule || "general_check",
                issue.severity || "warning",
                issue.message || String(issue),
                issue.field ?? null,
              ]
            );
          }
        }
      }

      // 6. Log python_process event & mark document completed
      await client.query(
        `
        INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
        VALUES ($1, 'python_process', 'completed', $2, $3::jsonb);
        `,
        [
          documentId,
          processorResult?.timings_ms?.total ?? 0,
          JSON.stringify({
            jobId: job.id,
            model: processorResult?.model,
            isValid: processorResult?.validation?.is_valid,
            indexed: processorResult?.indexing?.indexed,
            chunksCount: processorResult?.indexing?.chunks_count,
            timingsMs: processorResult?.timings_ms,
          }),
        ]
      );

      const pageCount =
        processorResult?.extraction?.page_count ??
        (Array.isArray(pages) && pages.length > 0 ? pages.length : null);

      const durationMs = Date.now() - startTime;

      await client.query(
        `
        UPDATE documents
        SET status = 'completed',
            page_count = COALESCE($2, page_count),
            error_message = NULL,
            updated_at = NOW()
        WHERE id = $1;
        `,
        [documentId, pageCount]
      );

      await client.query(
        `
        INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
        VALUES ($1, 'worker_complete', 'completed', $2, $3::jsonb);
        `,
        [documentId, durationMs, JSON.stringify({ jobId: job.id })]
      );

      await client.query("COMMIT");

      console.log(`[Job ${job.id}] Completed document ${documentId} in ${durationMs}ms.`);
      return { documentId, status: "completed", processorResult };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      const durationMs = Date.now() - startTime;
      const attemptNumber = job.attemptsMade + 1;
      const isFinalAttempt = attemptNumber >= (job.opts.attempts || 1);

      await client
        .query(
          `
          INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
          VALUES ($1, 'worker_error', 'failed', $2, $3::jsonb);
          `,
          [
            documentId,
            durationMs,
            JSON.stringify({
              jobId: job.id,
              attempt: attemptNumber,
              error: err.message,
            }),
          ]
        )
        .catch(() => {});

      await client
        .query(
          `
          UPDATE documents
          SET status = CASE WHEN $2 THEN 'failed' ELSE status END,
              retry_count = $3,
              error_message = $4,
              updated_at = NOW()
          WHERE id = $1;
          `,
          [documentId, isFinalAttempt, attemptNumber, err.message]
        )
        .catch(() => {});

      throw err;
    } finally {
      client.release();
    }
  },
  {
    connection: redisConnection,
    concurrency: 2,
  }
);

worker.on("failed", (job, err) => {
  console.error(`[Job ${job?.id}] Failed with error:`, err.message);
});

worker.on("error", (err) => {
  console.error("Worker error:", err.message);
});