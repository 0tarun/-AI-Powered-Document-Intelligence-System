import express from "express";
import cors from "cors";
import helmet from "helmet";
import "dotenv/config";
import documentsRouter from "./routes/documents.js";
import { pool } from "./config/db.js";
import { redisConnection } from "./config/redis.js";
import "./workers/documentWorker.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(helmet());
app.use(express.json());

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    const pong = await redisConnection.ping();
    res.json({ status: "ok", postgres: "connected", redis: pong });
  } catch (err) {
    res.status(500).json({ status: "error", error: err.message });
  }
});

app.use("/api/documents", documentsRouter);

app.use((err, _req, res, _next) => {
  if (err?.message?.startsWith("Unsupported file type")) {
    return res.status(400).json({ error: err.message });
  }
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File size exceeds 20 MB limit." });
  }
  console.error("Unhandled error:", err);
  return res.status(500).json({ error: "Internal server error." });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
