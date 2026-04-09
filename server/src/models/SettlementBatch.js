import mongoose from "mongoose";

const SettlementBatchSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, unique: true, index: true },
    sourceType: { type: String, required: true, enum: ["CSV", "JSON"] },
    recordCount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

export const SettlementBatch = mongoose.model(
  "SettlementBatch",
  SettlementBatchSchema
);

