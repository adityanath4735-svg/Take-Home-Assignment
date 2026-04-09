import express from "express";
import { z } from "zod";

import { Settlement } from "../models/Settlement.js";
import { Order } from "../models/Order.js";

const router = express.Router();

router.get("/api/settlements", async (req, res) => {
  const qs = z
    .object({
      status: z
        .enum(["MATCHED", "DISCREPANCY", "PENDING_REVIEW"])
        .optional()
        .or(z.literal("").optional()),
      limit: z.coerce.number().int().min(1).max(500).optional(),
    })
    .safeParse(req.query);

  if (!qs.success) {
    return res.status(400).json({ error: "INVALID_QUERY", details: qs.error.flatten() });
  }

  const { status } = qs.data;
  const limit = qs.data.limit ?? 200;

  const filter = {};
  if (status) filter.status = status;

  const settlements = await Settlement.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  const awbs = [...new Set(settlements.map((s) => s.awbNumber))];
  const orders = await Order.find({ awbNumber: { $in: awbs } }).lean();
  const orderByAwb = new Map(orders.map((o) => [o.awbNumber, o]));

  return res.json({
    ok: true,
    settlements: settlements.map((s) => ({
      ...s,
      order: orderByAwb.get(s.awbNumber) ?? null,
    })),
  });
});

router.get("/api/settlements/:id", async (req, res) => {
  const id = req.params.id;
  const settlement = await Settlement.findById(id).lean();
  if (!settlement) return res.status(404).json({ error: "NOT_FOUND" });

  const order = await Order.findOne({ awbNumber: settlement.awbNumber }).lean();
  return res.json({ ok: true, settlement: { ...settlement, order: order ?? null } });
});

export default router;

