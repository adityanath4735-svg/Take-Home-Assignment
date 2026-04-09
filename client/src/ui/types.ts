export type OrderStatus = "DELIVERED" | "RTO" | "IN_TRANSIT" | "LOST";

export type SettlementStatus = "MATCHED" | "DISCREPANCY" | "PENDING_REVIEW";

export type Settlement = {
  _id: string;
  awbNumber: string;
  batchId: string;
  settledCodAmount: number;
  chargedWeight: number;
  forwardCharge: number;
  rtoCharge: number;
  codHandlingFee: number;
  settlementDate: string | null;
  status: SettlementStatus;
  discrepancies: Array<{
    type: string;
    expectedValue: unknown;
    actualValue: unknown;
    message?: string;
  }>;
  lastReconciledAt: string | null;
  createdAt: string;
  updatedAt: string;
  order: null | {
    awbNumber: string;
    merchantId: string;
    courierPartner: string;
    orderStatus: OrderStatus;
    codAmount: number;
    declaredWeight: number;
    orderDate: string;
    deliveryDate: string | null;
  };
};

export type JobRun = {
  _id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "RUNNING" | "SUCCESS" | "FAILED";
  stats: {
    processed: number;
    matched: number;
    discrepancy: number;
    pending: number;
    eventsPublished: number;
  };
  error?: string;
};

export type NotificationLog = {
  _id: string;
  idempotencyKey: string;
  merchantId: string;
  awbNumber: string;
  settlementId: string;
  discrepancyTypes: string[];
  status: "QUEUED" | "SENT" | "FAILED" | "RETRYING" | "DEAD";
  attempts: number;
  lastError?: string;
  lastAttemptAt: string | null;
  sentAt: string | null;
  createdAt: string;
};

