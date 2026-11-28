import { Pinecone } from "@pinecone-database/pinecone";
import dotenv from "dotenv";

dotenv.config();

const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY,
});

export const pineconeIndex = pinecone.index(process.env.PINECONE_INDEX);

export async function testPineconeConnection() {
  const stats = await pineconeIndex.describeIndexStats();
  console.log("Pinecone connected. Total records:", stats.totalRecordCount ?? 0);
}