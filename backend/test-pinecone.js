import { testPineconeConnection } from "./src/config/pinecone.js";

try {
  await testPineconeConnection();
  console.log("SUCCESS: Pinecone connected!");
} catch (err) {
  console.error("FAILED: Pinecone connection error:", err.message);
}