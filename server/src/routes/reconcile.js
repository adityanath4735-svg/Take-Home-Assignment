import express from "express";

import { runReconciliation } from "../reconcile/run.js";

const router = express.Router();

router.post("/api/reconcile/run", async (_req, res) => {
  try {
    const result = await runReconciliation({ scheduledFor: null });
    res.json(result);
  } catch (err) {
    console.error("manual reconcile failed", err);
    res.status(500).json({ ok: false, error: "RECONCILIATION_FAILED", message: String(err?.message ?? err) });
  }
});

export default router;

