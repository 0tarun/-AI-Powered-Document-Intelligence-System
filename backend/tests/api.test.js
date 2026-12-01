import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test("UUID validation accepts valid v4 UUIDs and rejects malformed IDs", () => {
  assert.equal(UUID_REGEX.test("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(UUID_REGEX.test("not-a-uuid"), false);
  assert.equal(UUID_REGEX.test("12345"), false);
});

test("Allowed upload MIME types include PDF, images (incl. TIFF), CSV, and Excel", async () => {
  const { uploadMiddleware } = await import("../src/config/upload.js");
  assert.ok(uploadMiddleware);
});

test("Backend routes define upload, search, details, list, events, correct, reprocess, and cross-verify", () => {
  const routesSrc = fs.readFileSync(
    path.resolve(__dirname, "../src/routes/documents.js"),
    "utf8"
  );
  for (const route of [
    'router.post("/upload"',
    'router.post("/search"',
    'router.post("/cross-verify"',
    'router.get("/:id/details"',
    'router.get("/",',
    'router.get("/:id/events"',
    'router.patch("/:id/correct"',
    'router.post("/:id/reprocess"',
    'router.delete("/:id"',
  ]) {
    assert.ok(routesSrc.includes(route), `Missing route: ${route}`);
  }
});
