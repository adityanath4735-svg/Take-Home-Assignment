import mongoose from "mongoose";

const JobRunSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true, enum: ["RECONCILIATION"], index: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    status: { type: String, required: true, enum: ["RUNNING", "SUCCESS", "FAILED"] },
    scheduledFor: { type: Date, default: null },
    stats: {
      processed: { type: Number, default: 0 },
      matched: { type: Number, default: 0 },
      discrepancy: { type: Number, default: 0 },
      pending: { type: Number, default: 0 },
      eventsPublished: { type: Number, default: 0 }
    },
    error: { type: String, default: "" }
  },
  { timestamps: true }
);

JobRunSchema.index({ kind: 1, startedAt: -1 });

export const JobRun = mongoose.model("JobRun", JobRunSchema);

