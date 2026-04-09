import dotenv from "dotenv";

dotenv.config();

export const config = {
  mongoUrl: process.env.MONGO_URL ?? "mongodb://localhost:27017/cleverbooks",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  serverPort: Number(process.env.SERVER_PORT ?? 8080),
  reconcileCronIST: process.env.RECONCILE_CRON_IST ?? "0 2 * * *",
  uploadRateLimitPerMin: Number(process.env.UPLOAD_RATE_LIMIT_PER_MIN ?? 5),
};

