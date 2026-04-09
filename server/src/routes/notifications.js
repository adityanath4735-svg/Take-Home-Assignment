import express from "express";
import { z } from "zod";

import { NotificationLog } from "../models/NotificationLog.js";

const router = express.Router();

router.get("/api/notifications", async (req, res) => {
  const qs = z
    .object({
      limit: z.coerce.number().int().min(1).max(500).optional(),
    })
    .safeParse(req.query);

  if (!qs.success) {
    return res.status(400).json({ error: "INVALID_QUERY", details: qs.error.flatten() });
  }

  const limit = qs.data.limit ?? 200;
  const notifications = await NotificationLog.find({})
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  res.json({ ok: true, notifications });
});

export default router;

