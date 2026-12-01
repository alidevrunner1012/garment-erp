const mongoose = require('mongoose');
const StageBalance = require('../models/StageBalance');
const StageLedger = require('../models/StageLedger');
const { recordAudit } = require('../../shared/audit/auditService');
const { Idempotency, hashPayload } = require('../../shared/idempotency/idempotency');

const stageRules = {
  CUT_OK: (balance, quantity) => balance.cut_ok + quantity <= balance.ordered * 1.03,
  STITCH_ISSUE: (balance, quantity) => balance.stitch_issued + quantity <= balance.cut_ok,
  FINISH_RECEIVED: (balance, quantity) => balance.finish_received + quantity <= balance.stitch_ok,
  QC_PASS: (balance, quantity) => balance.qc_pass + quantity <= balance.finish_pass,
  PACKED: (balance, quantity) => balance.packed + quantity <= balance.qc_pass,
  DISPATCHED: (balance, quantity) => balance.dispatched + quantity <= balance.packed,
};

/**
 * Atomically moves one PO grain through a production stage.
 */
const moveStage = async ({
  poItemId,
  stage,
  quantity,
  actorId,
  reason = '',
  bundleId = null,
  cartonId = null,
  challanId = null,
  idempotencyKey = null,
  poId = null,
  tolerancePercent = 3,
}) => {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Object.assign(new Error('Stage quantity must be positive'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: `stage.${stage}` }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ poItemId, stage, quantity, bundleId, cartonId, challanId })) throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        await session.commitTransaction();
        return existing.result;
      }
    }
    const balance = await StageBalance.findOne({ po_item_id: poItemId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const allowed = stageRules[stage];
    if (!allowed) throw Object.assign(new Error(`Unknown stage movement: ${stage}`), { statusCode: 400, code: 'VALIDATION_ERROR' });
    if (stage === 'CUT_OK') {
      const limit = balance.ordered + Math.floor(balance.ordered * tolerancePercent / 100);
      if (balance.cut_ok + quantity > limit) throw Object.assign(new Error('Cut quantity exceeds PO over-cut tolerance'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    } else if (!allowed(balance, quantity)) {
      throw Object.assign(new Error('Stage quantity exceeds eligible quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    }
    const field = {
      CUT_OK: 'cut_ok',
      STITCH_ISSUE: 'stitch_issued',
      STITCH_OK: 'stitch_ok',
      STITCH_REJ: 'stitch_rej',
      FINISH_RECEIVED: 'finish_received',
      FINISH_PASS: 'finish_pass',
      QC_PASS: 'qc_pass',
      PACKED: 'packed',
      DISPATCHED: 'dispatched',
    }[stage];
    if (!field) throw Object.assign(new Error(`Unsupported stage counter: ${stage}`), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const updated = await StageBalance.findOneAndUpdate(
      { _id: balance._id, $expr: { $lte: [{ $add: [`$${field}`, quantity] }, stage === 'CUT_OK' ? Math.floor(balance.ordered * (1 + tolerancePercent / 100)) : balance[field === 'cut_ok' ? 'ordered' : field] }] },
      {
        $inc: { [field]: quantity, ...(stage === 'DISPATCHED' ? { balance_po: -quantity } : {}) },
      },
      { new: true, session },
    );
    // The eligibility checks above are the authoritative pre-check; the $expr additionally protects concurrent writes.
    if (!updated) throw Object.assign(new Error('Stage balance changed during movement. Reload the latest version.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    await StageLedger.create([{
      po_item_id: poItemId,
      po_id: poId || balance.po_id,
      stage,
      quantity,
      bundle_id: bundleId,
      carton_id: cartonId,
      challan_id: challanId,
      reason,
      idempotency_key: idempotencyKey,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: `STAGE_${stage}`, entity: 'FacStageBalance', entityId: balance._id, qtyDelta: quantity, reason, session });
    const result = updated.toObject();
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: `stage.${stage}`, payload_hash: hashPayload({ poItemId, stage, quantity, bundleId, cartonId, challanId }), statusCode: 200, result }], { session });
    }
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

module.exports = { moveStage, stageRules };
