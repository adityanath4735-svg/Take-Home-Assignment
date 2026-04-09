import cron from "node-cron";

import { config } from "./config.js";
import { runReconciliation } from "./reconcile/run.js";

export function startReconcileScheduler() {
  // IST scheduling (timezone-aware)
  cron.schedule(
    config.reconcileCronIST,
    async () => {
      try {
        await runReconciliation({ scheduledFor: new Date() });
      } catch (err) {
        console.error("reconciliation failed", err);
      }
    },
    { timezone: "Asia/Kolkata" }
  );
}

