import { redisConnection } from "./src/config/redis.js";

console.log("Checking Redis connection...");

try {
  const pong = await redisConnection.ping();
  console.log("PING response:", pong);
  console.log("SUCCESS: Redis connected!");
} catch (err) {
  console.error("FAILED: Redis connection error:", err);
  process.exitCode = 1;
} finally {
  await redisConnection.quit();
}