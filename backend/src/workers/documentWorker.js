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
        const response = await fetch(`${PROCESSOR_URL}/process`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            document_id: documentId,
            file_path: filePath,
            file_type: fileType,
            index_to_pinecone: true,
          }),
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

      const durationMs = Date.now() - startTime;

      await client.query(
        `UPDATE documents SET status = 'completed', updated_at = NOW() WHERE id = $1;`,
        [documentId]
      );

      await client.query(
        `
        INSERT INTO processing_events (document_id, stage, status, duration_ms, details)
        VALUES ($1, 'worker_complete', 'completed', $2, $3::jsonb);
        `,
        [documentId, durationMs, JSON.stringify({ jobId: job.id })]
      );

      console.log(`[Job ${job.id}] Completed document ${documentId} in ${durationMs}ms.`);
      return { documentId, status: "completed", processorResult };
    } catch (err) {
      const durationMs = Date.now() - startTime;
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
              attempt: job.attemptsMade + 1,
              error: err.message,
            }),
          ]
        )
        .catch(() => {});

      if (job.attemptsMade + 1 >= (job.opts.attempts || 1)) {
        await client
          .query(
            `UPDATE documents SET status = 'failed', updated_at = NOW() WHERE id = $1;`,
            [documentId]
          )
          .catch(() => {});
      }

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