import dotenv from "dotenv";

dotenv.config();

export const config = {
  mongoUrl: process.env.MONGO_URL ?? "mongodb://localhost:27017/cleverbooks",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  workerPort: Number(process.env.WORKER_PORT ?? 8081),
  notifyWebhookUrl: process.env.NOTIFY_WEBHOOK_URL ?? "",
  notifyMaxAttempts: Number(process.env.NOTIFY_MAX_ATTEMPTS ?? 5),
};

