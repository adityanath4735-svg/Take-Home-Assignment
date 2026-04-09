import { config } from "./config.js";
import { connectMongo } from "./db.js";
import { Order } from "./models/Order.js";
import { Settlement } from "./models/Settlement.js";
import { SettlementBatch } from "./models/SettlementBatch.js";

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function daysAgo(n) {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

function makeAwb(i) {
  return `AWB${String(i).padStart(6, "0")}`;
}

async function main() {
  await connectMongo(config.mongoUrl);

  const courierPartners = ["shiprocket", "delhivery", "bluedart", "dtdc", "kwikship"];
  const merchantIds = ["m_1001", "m_1002", "m_1003", "m_1004", "m_1005"];

  // reset
  await Promise.all([
    Order.deleteMany({}),
    Settlement.deleteMany({}),
    SettlementBatch.deleteMany({}),
  ]);

  const orders = [];
  for (let i = 1; i <= 55; i++) {
    const awbNumber = makeAwb(i);
    const merchantId = pick(merchantIds);
    const courierPartner = pick(courierPartners);
    const codAmount = pick([0, 0, 0, 199, 299, 499, 999, 1499]);
    const declaredWeight = round2(pick([0.3, 0.5, 0.8, 1.0, 1.2, 1.5, 2.0]));
    const delivered = Math.random() < 0.75;
    const orderStatus = delivered ? "DELIVERED" : pick(["IN_TRANSIT", "RTO", "LOST"]);
    const orderDate = daysAgo(pick([3, 5, 7, 10, 12, 15, 20, 25]));
    const deliveryDate =
      orderStatus === "DELIVERED" ? daysAgo(pick([1, 2, 4, 8, 16, 18])) : null;

    orders.push({
      awbNumber,
      merchantId,
      courierPartner,
      orderStatus,
      codAmount,
      declaredWeight,
      orderDate,
      deliveryDate,
    });
  }

  await Order.insertMany(orders);

  // Create one settlement batch with intentional discrepancies
  const batchId = "batch_seed_001";
  await SettlementBatch.create({ batchId, sourceType: "JSON", recordCount: 40 });

  const orderMap = new Map(orders.map((o) => [o.awbNumber, o]));
  const awbsForSettlement = orders.slice(0, 40).map((o) => o.awbNumber);

  const settlements = awbsForSettlement.map((awbNumber, idx) => {
    const o = orderMap.get(awbNumber);
    const baseSettled = o.codAmount === 0 ? 0 : o.codAmount;
    const baseWeight = o.declaredWeight;

    let settledCodAmount = baseSettled;
    let chargedWeight = baseWeight;
    let rtoCharge = 0;
    let settlementDate = o.orderStatus === "DELIVERED" ? daysAgo(pick([2, 5, 8, 15])) : null;

    // Inject deterministic discrepancies
    if (idx % 10 === 1 && o.codAmount > 0) {
      // COD short-remittance
      settledCodAmount = Math.max(0, baseSettled - 25);
    }
    if (idx % 10 === 2) {
      // Weight dispute
      chargedWeight = round2(baseWeight * 1.25);
    }
    if (idx % 10 === 3 && o.orderStatus === "DELIVERED") {
      // Phantom RTO charge
      rtoCharge = 80;
    }
    if (idx % 10 === 4 && o.orderStatus === "DELIVERED" && o.deliveryDate) {
      // Overdue (no settlement date despite old delivery)
      settlementDate = null;
    }

    return {
      awbNumber,
      batchId,
      settledCodAmount: round2(settledCodAmount),
      chargedWeight: round2(chargedWeight),
      forwardCharge: round2(pick([35, 45, 55, 65, 75])),
      rtoCharge: round2(rtoCharge),
      codHandlingFee: round2(o.codAmount === 0 ? 0 : o.codAmount * 0.015),
      settlementDate,
      status: "PENDING_REVIEW",
      discrepancies: [],
      lastReconciledAt: null,
    };
  });

  await Settlement.insertMany(settlements);

  // Duplicate settlement rule: same awb appears in another batch
  const dupBatchId = "batch_seed_002";
  await SettlementBatch.create({ batchId: dupBatchId, sourceType: "JSON", recordCount: 2 });
  const dupAwb = awbsForSettlement[5];
  await Settlement.insertMany([
    {
      awbNumber: dupAwb,
      batchId: dupBatchId,
      settledCodAmount: 0,
      chargedWeight: 0.5,
      forwardCharge: 40,
      rtoCharge: 0,
      codHandlingFee: 0,
      settlementDate: daysAgo(1),
      status: "PENDING_REVIEW",
      discrepancies: [],
      lastReconciledAt: null,
    },
  ]);

  console.log(
    JSON.stringify(
      {
        seededOrders: orders.length,
        seededSettlements: settlements.length + 1,
        batches: [batchId, dupBatchId],
        duplicateAwb: dupAwb,
      },
      null,
      2
    )
  );

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

