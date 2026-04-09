import express from "express";

import { JobRun } from "../models/JobRun.js";

const router = express.Router();

router.get("/api/jobs", async (_req, res) => {
  const jobs = await JobRun.find({ kind: "RECONCILIATION" })
    .sort({ startedAt: -1 })
    .limit(10)
    .lean();
  res.json({ ok: true, jobs });
});

export default router;

