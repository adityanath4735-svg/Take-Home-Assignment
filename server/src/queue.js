import { Queue } from "bullmq";

export const QUEUE_NAMES = {
  DISCREPANCY: "discrepancy-events",
};

export function createQueues({ redisUrl }) {
  const connection = { url: redisUrl };
  const discrepancyQueue = new Queue(QUEUE_NAMES.DISCREPANCY, { connection });
  return { discrepancyQueue };
}

