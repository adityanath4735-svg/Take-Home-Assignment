import express from "express";
import cors from "cors";

import { config } from "./config.js";
import { connectMongo } from "./db.js";
import uploadRoutes from "./routes/upload.js";
import settlementRoutes from "./routes/settlements.js";
import jobRoutes from "./routes/jobs.js";
import notificationRoutes from "./routes/notifications.js";
import reconcileRoutes from "./routes/reconcile.js";
import { startReconcileScheduler } from "./scheduler.js";

async function main() {
  await connectMongo(config.mongoUrl);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use(uploadRoutes);
  app.use(settlementRoutes);
  app.use(jobRoutes);
  app.use(notificationRoutes);
  app.use(reconcileRoutes);

  // Last-resort error handler (avoid connection resets on thrown errors)
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error("unhandled error", err);
    res.status(500).json({ ok: false, error: "INTERNAL_SERVER_ERROR" });
  });

  startReconcileScheduler();

  app.listen(config.serverPort, () => {
    console.log(`server listening on :${config.serverPort}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

