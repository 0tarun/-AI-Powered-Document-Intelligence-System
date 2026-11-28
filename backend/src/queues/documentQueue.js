import { Queue } from "bullmq";
import { redisConnection } from "../config/redis.js";

export const DOCUMENT_QUEUE_NAME = "document-processing";

export const documentQueue = new Queue(DOCUMENT_QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 3000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 200 },
  },
});
