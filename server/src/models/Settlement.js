import mongoose from "mongoose";

const DiscrepancySchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    expectedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    actualValue: { type: mongoose.Schema.Types.Mixed, default: null },
    message: { type: String, default: "" },
  },
  { _id: false }
);

const SettlementSchema = new mongoose.Schema(
  {
    awbNumber: { type: String, required: true, index: true },
    batchId: { type: String, required: true, index: true },

    settledCodAmount: { type: Number, required: true, min: 0 },
    chargedWeight: { type: Number, required: true, min: 0 },
    forwardCharge: { type: Number, required: true, min: 0 },
    rtoCharge: { type: Number, required: true, min: 0 },
    codHandlingFee: { type: Number, required: true, min: 0 },
    settlementDate: { type: Date, default: null },

    status: {
      type: String,
      required: true,
      enum: ["PENDING_REVIEW", "MATCHED", "DISCREPANCY"],
      default: "PENDING_REVIEW",
      index: true,
    },
    discrepancies: { type: [DiscrepancySchema], default: [] },
    lastReconciledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SettlementSchema.index({ batchId: 1, awbNumber: 1 }, { unique: true });

export const Settlement = mongoose.model("Settlement", SettlementSchema);

