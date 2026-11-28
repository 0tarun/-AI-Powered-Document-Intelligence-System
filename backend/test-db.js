import { testPostgresConnection } from "./src/config/db.js";

try {
  await testPostgresConnection();
  console.log("SUCCESS: PostgreSQL connected!");
  process.exit(0);
} catch (err) {
  console.error("FAILED: PostgreSQL connection error:", err.message);
  process.exit(1);
}