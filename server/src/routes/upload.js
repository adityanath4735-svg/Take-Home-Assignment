import express from "express";
import rateLimit from "express-rate-limit";
import { parse as parseCsv } from "csv-parse/sync";
import { z } from "zod";

import { config } from "../config.js";
import { Settlement } from "../models/Settlement.js";
import { SettlementBatch } from "../models/SettlementBatch.js";

const router = express.Router();

const uploadLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.uploadRateLimitPerMin,
  standardHeaders: true,
  legacyHeaders: false,
});

const SettlementRowSchema = z.object({
  awbNumber: z.string().min(1),
  settledCodAmount: z.coerce.number().min(0),
  chargedWeight: z.coerce.number().min(0),
  forwardCharge: z.coerce.number().min(0),
  rtoCharge: z.coerce.number().min(0),
  codHandlingFee: z.coerce.number().min(0),
  settlementDate: z.preprocess(
    (v) => {
      if (v == null) return null;
      if (v instanceof Date) return v;
      const s = String(v).trim();
      if (s === "") return null;
      return s;
    },
    z.union([z.string().datetime({ offset: true }), z.string().min(1), z.date()]).nullable().optional()
  ),
});

function parseSettlementDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

router.post("/api/settlements/upload", uploadLimiter, async (req, res) => {
  const bodySchema = z.object({
    batchId: z.string().min(1),
    sourceType: z.enum(["CSV", "JSON"]),
    // For JSON: rows is array. For CSV: csvText is provided and parsed.
    rows: z.array(z.unknown()).optional(),
    csvText: z.string().optional(),
  });

  const parsedBody = bodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: "INVALID_BODY", details: parsedBody.error.flatten() });
  }

  const { batchId, sourceType } = parsedBody.data;

  const existingBatch = await SettlementBatch.findOne({ batchId }).lean();
  if (existingBatch) {
    return res.status(200).json({
      ok: true,
      idempotent: true,
      batch: { batchId, recordCount: existingBatch.recordCount, createdAt: existingBatch.createdAt },
    });
  }

  let rawRows = [];
  if (sourceType === "JSON") {
    rawRows = parsedBody.data.rows ?? [];
  } else {
    const csvText = parsedBody.data.csvText ?? "";
    if (!csvText.trim()) {
      return res.status(400).json({ error: "CSV_EMPTY" });
    }
    rawRows = parseCsv(csvText, { columns: true, skip_empty_lines: true, trim: true });
  }

  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return res.status(400).json({ error: "NO_ROWS" });
  }
  if (rawRows.length > 1000) {
    return res.status(400).json({ error: "TOO_MANY_ROWS", max: 1000 });
  }

  const parsedRows = [];
  const rowErrors = [];
  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const parsed = SettlementRowSchema.safeParse(row);
    if (!parsed.success) {
      rowErrors.push({ index: i, error: parsed.error.flatten() });
      continue;
    }
    parsedRows.push({
      ...parsed.data,
      settlementDate: parseSettlementDate(parsed.data.settlementDate),
    });
  }

  if (rowErrors.length > 0) {
    return res.status(400).json({ error: "ROW_VALIDATION_FAILED", rowErrors });
  }

  // Create batch marker first for idempotency (if insertion fails, we delete it).
  const batchDoc = await SettlementBatch.create({
    batchId,
    sourceType,
    recordCount: parsedRows.length,
  });

  try {
    const docs = parsedRows.map((r) => ({
      ...r,
      awbNumber: r.awbNumber,
      batchId,
      status: "PENDING_REVIEW",
      discrepancies: [],
      lastReconciledAt: null,
    }));

    await Settlement.insertMany(docs, { ordered: false });

    return res.json({
      ok: true,
      idempotent: false,
      batch: { batchId, recordCount: parsedRows.length, createdAt: batchDoc.createdAt },
    });
  } catch (err) {
    await SettlementBatch.deleteOne({ _id: batchDoc._id });
    // Common case: duplicate awb within same batch
    return res.status(409).json({ error: "BATCH_INSERT_FAILED", message: String(err?.message ?? err) });
  }
});

export default router;

