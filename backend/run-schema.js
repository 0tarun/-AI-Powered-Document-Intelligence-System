import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./src/config/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runSchema() {
  const schemaPath = path.join(__dirname, "src", "db", "schema.sql");
  const sql = await fs.readFile(schemaPath, "utf8");

  const client = await pool.connect();
  try {
    console.log("Applying schema to PostgreSQL...");
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");

    const res = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `);

    console.log("SUCCESS: Tables created in public schema:");
    console.table(res.rows);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("FAILED: Schema execution error:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runSchema();