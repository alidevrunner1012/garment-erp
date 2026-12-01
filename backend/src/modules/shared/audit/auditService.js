const AuditLog = require('./auditLog');

const EVENT_CATALOGUE = Object.freeze({
  USER_UPDATED: 'USER_UPDATED',
  SETTINGS_UPDATED: 'SETTINGS_UPDATED',
  PO_CREATED: 'PO_CREATED',
  PO_CONFIRMED: 'PO_CONFIRMED',
  PO_AMENDED: 'PO_AMENDED',
  FABRIC_SAMPLE_REQUESTED: 'FABRIC_SAMPLE_REQUESTED',
  FABRIC_APPROVED: 'FABRIC_APPROVED',
  FABRIC_ISSUE: 'FABRIC_ISSUE',
  ACCESSORY_ISSUE: 'ACCESSORY_ISSUE',
  STAGE_CUT_OK: 'STAGE_CUT_OK',
  STAGE_STITCH_ISSUE: 'STAGE_STITCH_ISSUE',
  STAGE_STITCH_OK: 'STAGE_STITCH_OK',
  STAGE_STITCH_REJ: 'STAGE_STITCH_REJ',
  STAGE_FINISH_RECEIVED: 'STAGE_FINISH_RECEIVED',
  STAGE_FINISH_PASS: 'STAGE_FINISH_PASS',
  STAGE_QC_PASS: 'STAGE_QC_PASS',
  STAGE_PACKED: 'STAGE_PACKED',
  STAGE_DISPATCHED: 'STAGE_DISPATCHED',
  SUPPLIER_BILL_POSTED: 'SUPPLIER_BILL_POSTED',
  BUYER_INVOICE_POSTED: 'BUYER_INVOICE_POSTED',
  SUPPLIER_PAYMENT_POSTED: 'SUPPLIER_PAYMENT_POSTED',
  BUYER_RECEIPT_POSTED: 'BUYER_RECEIPT_POSTED',
  COST_SNAPSHOT_FROZEN: 'COST_SNAPSHOT_FROZEN',
  WH_GRN_CREATED: 'WH_GRN_CREATED',
  WH_GRN_SUBMITTED: 'WH_GRN_SUBMITTED',
  WH_GRN_POSTED: 'WH_GRN_POSTED',
  LEGACY_MUTATION: 'LEGACY_MUTATION',
  CP_REQUEST_SUBMITTED: 'CP_REQUEST_SUBMITTED',
  CP_REQUEST_CONFIRMED: 'CP_REQUEST_CONFIRMED',
  CP_REQUEST_CANCELLED: 'CP_REQUEST_CANCELLED',
  CUSTOMER_ACCOUNT_OWNER_ASSIGNED: 'CUSTOMER_ACCOUNT_OWNER_ASSIGNED',
  CUSTOMER_ACCOUNT_APPROVED: 'CUSTOMER_ACCOUNT_APPROVED',
  WH_SHIPMENT_CREATED: 'WH_SHIPMENT_CREATED',
  WH_SHIPMENT_STATUS_UPDATED: 'WH_SHIPMENT_STATUS_UPDATED',
});

const redact = (value) => {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (/password|secret|token|authorization/i.test(key)) output[key] = '[REDACTED]';
    else output[key] = redact(entry);
  }
  return output;
};

/**
 * Records an append-only audit entry. Call inside a transaction when changing data.
 */
const recordAudit = async ({ actor, module, action, entity, entityId, before, after, qtyDelta, reason, session }) => {
  if (!EVENT_CATALOGUE[action]) throw new Error(`Unknown audit event: ${action}`);
  const [entry] = await AuditLog.create([{
    actor: actor || null,
    module,
    action,
    entity,
    entityId,
    before: redact(before),
    after: redact(after),
    qtyDelta,
    reason,
  }], { session });
  return entry;
};

module.exports = { EVENT_CATALOGUE, redact, recordAudit };
