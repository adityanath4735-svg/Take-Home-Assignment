import express from "express";

import { config } from "./config.js";
import { connectMongo } from "./db.js";
import { NotificationLog } from "./models/NotificationLog.js";
import { createDiscrepancyWorker, createQueues } from "./queue.js";

async function notifyWebhook({ url, payload, idempotencyKey }) {
  if (!url) throw new Error("NOTIFY_WEBHOOK_URL is not set");

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Webhook failed: ${resp.status} ${resp.statusText} ${text}`.trim());
  }
}

async function main() {
  await connectMongo(config.mongoUrl);

  const { deadLetterQueue } = createQueues({ redisUrl: config.redisUrl });

  const worker = createDiscrepancyWorker({
    redisUrl: config.redisUrl,
    processor: async (job) => {
      const data = job.data ?? {};
      const { jobRunId, settlementId, merchantId, awbNumber, discrepancyTypes } = data;
      const idempotencyKey = `notify:${jobRunId}:${settlementId}`;

      // Upsert log for visibility in dashboard
      await NotificationLog.updateOne(
        { idempotencyKey },
        {
          $setOnInsert: {
            idempotencyKey,
            merchantId,
            awbNumber,
            settlementId,
            discrepancyTypes: Array.isArray(discrepancyTypes) ? discrepancyTypes : [],
            payload: data,
            status: "QUEUED",
            attempts: 0,
          },
        },
        { upsert: true }
      );

      const attempts = job.attemptsMade + 1; // about-to-attempt
      await NotificationLog.updateOne(
        { idempotencyKey },
        {
          $set: { status: attempts > 1 ? "RETRYING" : "QUEUED", lastAttemptAt: new Date() },
          $inc: { attempts: 1 },
        }
      );

      await notifyWebhook({ url: config.notifyWebhookUrl, payload: data, idempotencyKey });

      await NotificationLog.updateOne(
        { idempotencyKey },
        { $set: { status: "SENT", sentAt: new Date(), lastError: "" } }
      );

      return { ok: true };
    },
  });

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const data = job.data ?? {};
    const idempotencyKey = `notify:${data.jobRunId}:${data.settlementId}`;

    const isFinalAttempt = job.attemptsMade >= (job.opts.attempts ?? config.notifyMaxAttempts);

    await NotificationLog.updateOne(
      { idempotencyKey },
      { $set: { status: isFinalAttempt ? "DEAD" : "FAILED", lastError: String(err?.message ?? err) } }
    );

    if (isFinalAttempt) {
      await deadLetterQueue.add("DISCREPANCY_EVENT_DEAD", data, {
        // BullMQ disallows ":" in custom job IDs.
        jobId: `dlq_${data.jobRunId}_${data.settlementId}`,
        removeOnComplete: true,
        removeOnFail: false,
      });
    }
  });

  const app = express();
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.listen(config.workerPort, () => console.log(`worker listening on :${config.workerPort}`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

