export const DISCREPANCY_TYPES = {
  COD_SHORT: "COD_SHORT_REMITTANCE",
  WEIGHT: "WEIGHT_DISPUTE",
  PHANTOM_RTO: "PHANTOM_RTO_CHARGE",
  OVERDUE: "OVERDUE_REMITTANCE",
  DUPLICATE: "DUPLICATE_SETTLEMENT",
  ORDER_MISSING: "ORDER_NOT_FOUND",
};

export function codTolerance(codAmount) {
  const pct = 0.02 * codAmount;
  return Math.min(pct, 10);
}

export function computeDiscrepancies({ order, settlement, duplicateAwbSet, now = new Date() }) {
  const discrepancies = [];

  if (!order) {
    discrepancies.push({
      type: DISCREPANCY_TYPES.ORDER_MISSING,
      expectedValue: null,
      actualValue: null,
      message: "No matching order record found for this AWB.",
    });
    return discrepancies;
  }

  // Rule 1: COD short-remittance
  if (order.codAmount > 0) {
    const tol = codTolerance(order.codAmount);
    if (settlement.settledCodAmount < order.codAmount - tol) {
      discrepancies.push({
        type: DISCREPANCY_TYPES.COD_SHORT,
        expectedValue: order.codAmount,
        actualValue: settlement.settledCodAmount,
        message: `Courier remitted less than expected (tolerance ₹${tol.toFixed(2)}).`,
      });
    }
  }

  // Rule 2: Weight dispute
  if (settlement.chargedWeight > order.declaredWeight * 1.1) {
    discrepancies.push({
      type: DISCREPANCY_TYPES.WEIGHT,
      expectedValue: order.declaredWeight,
      actualValue: settlement.chargedWeight,
      message: "Charged weight is > 10% above declared weight.",
    });
  }

  // Rule 3: Phantom RTO charge
  if (settlement.rtoCharge > 0 && order.orderStatus === "DELIVERED") {
    discrepancies.push({
      type: DISCREPANCY_TYPES.PHANTOM_RTO,
      expectedValue: 0,
      actualValue: settlement.rtoCharge,
      message: "RTO charges applied even though order is marked DELIVERED.",
    });
  }

  // Rule 4: Overdue remittance (delivered > 14 days ago but no settlementDate)
  if (
    order.orderStatus === "DELIVERED" &&
    order.deliveryDate &&
    !settlement.settlementDate
  ) {
    const daysSinceDelivery =
      (now.getTime() - new Date(order.deliveryDate).getTime()) / (24 * 60 * 60 * 1000);
    if (daysSinceDelivery > 14) {
      discrepancies.push({
        type: DISCREPANCY_TYPES.OVERDUE,
        expectedValue: "settlementDate",
        actualValue: null,
        message: "Delivery is older than 14 days but remittance has not been recorded.",
      });
    }
  }

  // Rule 5: Duplicate settlement across batches
  if (duplicateAwbSet?.has(settlement.awbNumber)) {
    discrepancies.push({
      type: DISCREPANCY_TYPES.DUPLICATE,
      expectedValue: "unique per batch",
      actualValue: settlement.batchId,
      message: "This AWB appears in more than one settlement batch.",
    });
  }

  return discrepancies;
}

