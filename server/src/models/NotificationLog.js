import mongoose from "mongoose";

const NotificationLogSchema = new mongoose.Schema(
  {
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    merchantId: { type: String, required: true, index: true },
    awbNumber: { type: String, required: true, index: true },
    settlementId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },

    discrepancyTypes: { type: [String], default: [] },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },

    status: {
      type: String,
      required: true,
      enum: ["QUEUED", "SENT", "FAILED", "RETRYING", "DEAD"],
      default: "QUEUED",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: "" },
    lastAttemptAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

NotificationLogSchema.index({ merchantId: 1, createdAt: -1 });

export const NotificationLog = mongoose.model(
  "NotificationLog",
  NotificationLogSchema
);

