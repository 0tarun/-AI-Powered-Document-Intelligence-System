import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

const rawUrl = process.env.DATABASE_URL || "";
const isCloudDb = rawUrl.includes("sslmode=") || process.env.NODE_ENV === "production";

// connectionString থেকে sslmode প্যারামিটার সরিয়ে নিচ্ছি যাতে নিচের ssl config কাজ করে
const cleanConnectionString = rawUrl.replace(/([?&])sslmode=[^&]+(&?)/, (match, p1, p2) => {
  if (p1 === "?" && p2 === "&") return "?";
  if (p1 === "&" && p2 === "&") return "&";
  return "";
});

export const pool = new Pool({
  connectionString: cleanConnectionString,
  ssl: isCloudDb ? { rejectUnauthorized: false } : false,
});

export async function testPostgresConnection() {
  const client = await pool.connect();
  try {
    const res = await client.query("SELECT NOW() AS now, current_database() AS db");
    console.log("PostgreSQL connected:", res.rows[0]);
  } finally {
    client.release();
  }
}