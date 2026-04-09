import { Queue, Worker } from "bullmq";

export const QUEUE_NAMES = {
  DISCREPANCY: "discrepancy-events",
  DEAD_LETTER: "discrepancy-dead-letter",
};

export function createQueues({ redisUrl }) {
  const connection = { url: redisUrl };
  return {
    discrepancyQueue: new Queue(QUEUE_NAMES.DISCREPANCY, { connection }),
    deadLetterQueue: new Queue(QUEUE_NAMES.DEAD_LETTER, { connection }),
    connection,
  };
}

export function createDiscrepancyWorker({ redisUrl, processor }) {
  const connection = { url: redisUrl };
  return new Worker(QUEUE_NAMES.DISCREPANCY, processor, { connection });
}

