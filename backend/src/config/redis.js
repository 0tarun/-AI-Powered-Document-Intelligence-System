import IORedis from "ioredis";
import "dotenv/config";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("Missing REDIS_URL in environment variables");
}

const isTls = redisUrl.startsWith("rediss://");

export const redisConnection = new IORedis(redisUrl, {
  maxRetriesPerRequest: null,
  ...(isTls ? { tls: {} } : {}),
});

redisConnection.on("connect", () => {
  console.log("Redis connected.");
});

redisConnection.on("error", (err) => {
  console.error("Redis connection error:", err.message);
});