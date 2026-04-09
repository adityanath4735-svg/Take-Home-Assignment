import mongoose from "mongoose";

import { Order } from "../models/Order.js";
import { Settlement } from "../models/Settlement.js";
import { JobRun } from "../models/JobRun.js";
import { createQueues } from "../queue.js";
import { computeDiscrepancies } from "./rules.js";
import { config } from "../config.js";

async function getDuplicateAwbs() {
  const rows = await Settlement.aggregate([
    { $group: { _id: "$awbNumber", batches: { $addToSet: "$batchId" } } },
    { $project: { awbNumber: "$_id", batchCount: { $size: "$batches" } } },
    { $match: { batchCount: { $gt: 1 } } },
  ]);
  return new Set(rows.map((r) => r.awbNumber));
}

function suggestedAction(discrepancyTypes) {
  if (discrepancyTypes.includes("OVERDUE_REMITTANCE")) return "Escalate remittance delay with courier and share POD if needed.";
  if (discrepancyTypes.includes("DUPLICATE_SETTLEMENT")) return "Verify duplicate remittance entries; raise dispute for double charges if any.";
  if (discrepancyTypes.includes("PHANTOM_RTO_CHARGE")) return "Share delivery proof and request RTO charge reversal.";
  if (discrepancyTypes.includes("WEIGHT_DISPUTE")) return "Request weight audit; share pickup weight proof/packaging details.";
  if (discrepancyTypes.includes("COD_SHORT_REMITTANCE")) return "Raise COD remittance dispute with courier including expected COD value.";
  return "Review record and raise dispute with courier if needed.";
}

export async function runReconciliation({ scheduledFor = null } = {}) {
  const job = await JobRun.create({
    kind: "RECONCILIATION",
    startedAt: new Date(),
    finishedAt: null,
    status: "RUNNING",
    scheduledFor,
    stats: { processed: 0, matched: 0, discrepancy: 0, pending: 0, eventsPublished: 0 },
    error: "",
  });

  const session = await mongoose.startSession();
  const now = new Date();
  const { discrepancyQueue } = createQueues({ redisUrl: config.redisUrl });

  try {
    const duplicateAwbSet = await getDuplicateAwbs();

    const settlements = await Settlement.find({}).sort({ createdAt: -1 });
    const awbs = [...new Set(settlements.map((s) => s.awbNumber))];
    const orders = await Order.find({ awbNumber: { $in: awbs } }).lean();
    const orderByAwb = new Map(orders.map((o) => [o.awbNumber, o]));

    let processed = 0;
    let matched = 0;
    let discrepancy = 0;
    let pending = 0;
    let eventsPublished = 0;

    // Update statuses in a single transaction for consistency.
    await session.withTransaction(async () => {
      for (const settlement of settlements) {
        processed++;
        const order = orderByAwb.get(settlement.awbNumber) ?? null;
        const discrepancies = computeDiscrepancies({
          order,
          settlement,
          duplicateAwbSet,
          now,
        });

        let status = "MATCHED";
        if (!order) status = "PENDING_REVIEW";
        else if (discrepancies.length > 0) status = "DISCREPANCY";

        settlement.status = status;
        settlement.discrepancies = discrepancies;
        settlement.lastReconciledAt = now;
        await settlement.save({ session });

        if (status === "MATCHED") matched++;
        else if (status === "DISCREPANCY") discrepancy++;
        else pending++;

        if (status === "DISCREPANCY" && order) {
          const discrepancyTypes = discrepancies.map((d) => d.type).sort();
          const payload = {
            jobRunId: String(job._id),
            settlementId: String(settlement._id),
            merchantId: order.merchantId,
            awbNumber: settlement.awbNumber,
            courierPartner: order.courierPartner,
            discrepancyTypes,
            expected: {
              codAmount: order.codAmount,
              declaredWeight: order.declaredWeight,
              orderStatus: order.orderStatus,
              deliveryDate: order.deliveryDate,
            },
            actual: {
              settledCodAmount: settlement.settledCodAmount,
              chargedWeight: settlement.chargedWeight,
              rtoCharge: settlement.rtoCharge,
              settlementDate: settlement.settlementDate,
            },
            suggestedAction: suggestedAction(discrepancyTypes),
          };

          // Idempotency for queue: one event per settlement per job run.
          // BullMQ disallows ":" in custom job IDs.
          const jobId = `jobrun_${job._id}_settlement_${settlement._id}`;
          await discrepancyQueue.add("DISCREPANCY_EVENT", payload, {
            jobId,
            attempts: Number(process.env.NOTIFY_MAX_ATTEMPTS ?? 5),
            backoff: {
              type: "exponential",
              delay: Number(process.env.NOTIFY_INITIAL_BACKOFF_MS ?? 2000),
            },
            removeOnComplete: true,
            removeOnFail: false,
          });
          eventsPublished++;
        }
      }
    });

    job.status = "SUCCESS";
    job.finishedAt = new Date();
    job.stats = { processed, matched, discrepancy, pending, eventsPublished };
    await job.save();

    return { ok: true, jobId: String(job._id), stats: job.stats };
  } catch (err) {
    job.status = "FAILED";
    job.finishedAt = new Date();
    job.error = String(err?.stack ?? err?.message ?? err);
    await job.save();
    throw err;
  } finally {
    session.endSession();
  }
}

