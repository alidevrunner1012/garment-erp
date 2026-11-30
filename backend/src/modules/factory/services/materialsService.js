const mongoose = require('mongoose');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const FabricMovement = require('../models/FabricMovement');
const LabRequest = require('../models/LabRequest');
const Accessory = require('../models/Accessory');
const AccessoryMovement = require('../models/AccessoryMovement');
const { recordAudit } = require('../../shared/audit/auditService');
const { assertTransition } = require('../../shared/stateMachine');
const { Idempotency, hashPayload } = require('../../shared/idempotency/idempotency');

const LAB_TRANSITIONS = {
  FacLabRequest: {
    ARRIVED: ['INWARD_ENTERED'],
    INWARD_ENTERED: ['SAMPLE_REQUESTED'],
    SAMPLE_REQUESTED: ['SUBMITTED'],
    SUBMITTED: ['REPORT_RECEIVED'],
    REPORT_RECEIVED: ['QUALITY_REVIEW'],
    QUALITY_REVIEW: ['APPROVED', 'REJECTED', 'RETEST'],
    RETEST: ['QUALITY_REVIEW', 'APPROVED', 'REJECTED'],
  },
};
const rollIssueQueues = new Map();

const issueFabricToCutting = (args) => {
  const key = `${args.lotId}:${args.rollId}`;
  const previous = rollIssueQueues.get(key) || Promise.resolve();
  const task = previous.catch(() => {}).then(() => issueFabricToCuttingImpl(args));
  rollIssueQueues.set(key, task);
  task.finally(() => {
    if (rollIssueQueues.get(key) === task) rollIssueQueues.delete(key);
  }).catch(() => {});
  return task;
};

/**
 * Records an approved lab sample request and atomically deducts 20 metres from the lot.
 */
const requestLabSample = async ({ lotId, articleId, labId, quantityBase = 2000, actorId, idempotencyKey }) => {
  if (!Number.isSafeInteger(quantityBase) || quantityBase < 0) throw Object.assign(new Error('Sample quantity must be integer base units'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'fabric.sample' }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ lotId, articleId, labId, quantityBase })) {
          throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        }
        await session.commitTransaction();
        return existing.result;
      }
    }
    const lot = await FabricLot.findOneAndUpdate(
      { _id: lotId, balance_base: { $gte: quantityBase }, is_deleted: false },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!lot) throw Object.assign(new Error('Lot balance is insufficient'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    let lab = await LabRequest.findOne({ lot_id: lotId }).session(session);
    if (!lab) {
      [lab] = await LabRequest.create([{
        lot_id: lotId,
        article_id: articleId,
        lab_id: labId,
        sample_quantity_base: quantityBase,
        status: 'SAMPLE_REQUESTED',
        approval_history: [{ status: 'SAMPLE_REQUESTED', actor_id: actorId }],
        created_by: actorId,
      }], { session });
    } else {
      lab.article_id = articleId;
      lab.lab_id = labId;
      lab.sample_quantity_base = quantityBase;
      lab.status = 'SAMPLE_REQUESTED';
      lab.approval_history.push({ status: 'SAMPLE_REQUESTED', actor_id: actorId });
      await lab.save({ session });
    }
    await FabricMovement.create([{
      lot_id: lotId,
      movement_type: 'SAMPLE_TO_LAB',
      quantity_base: -quantityBase,
      reason: 'Lab sample request',
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_SAMPLE_REQUESTED', entity: 'FacLabRequest', entityId: lab._id, qtyDelta: -quantityBase, reason: 'Lab sample request', session });
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: 'fabric.sample', payload_hash: hashPayload({ lotId, articleId, labId, quantityBase }), statusCode: 200, result: lab.toObject() }], { session });
    }
    await session.commitTransaction();
    return lab;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Moves a lab request to an approved/rejected/retest status.
 */
const decideLab = async ({ labId, status, reason = '', report = {}, actorId }) => {
  if (!['APPROVED', 'REJECTED', 'RETEST', 'SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW'].includes(status)) {
    throw Object.assign(new Error('Invalid lab status'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const lab = await LabRequest.findById(labId).session(session);
    if (!lab) throw Object.assign(new Error('Lab request not found'), { statusCode: 404, code: 'NOT_FOUND' });
    assertTransition('FacLabRequest', lab.status, status, actorId, LAB_TRANSITIONS);
    const before = lab.toObject();
    lab.status = status;
    lab.report = { ...lab.report, ...report };
    lab.approval_history.push({ status, actor_id: actorId, reason });
    await lab.save({ session });
    const lot = await FabricLot.findById(lab.lot_id).session(session);
    if (lot) {
      lot.lab_status = status;
      if (status === 'APPROVED') lot.lab_status = 'APPROVED';
      await lot.save({ session });
    }
    await recordAudit({ actor: actorId, module: 'factory', action: status === 'APPROVED' ? 'FABRIC_APPROVED' : 'FABRIC_APPROVED', entity: 'FacLabRequest', entityId: lab._id, before, after: lab.toObject(), reason, session });
    await session.commitTransaction();
    return lab;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const bulkReleaseLot = async ({ lotId, actorId, reason = '' }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const lot = await FabricLot.findById(lotId).session(session);
    if (!lot) throw Object.assign(new Error('Fabric lot not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (lot.lab_status !== 'APPROVED') throw Object.assign(new Error('Fabric lot is not lab approved'), { statusCode: 409, code: 'LAB_NOT_APPROVED' });
    lot.bulk_released = true;
    await lot.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_APPROVED', entity: 'FacFabricLot', entityId: lot._id, before: { bulk_released: false }, after: lot.toObject(), reason, session });
    await session.commitTransaction();
    return lot;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Atomically issues approved fabric roll balance to cutting.
 */
const issueFabricToCuttingImpl = async ({ lotId, rollId, quantityBase, poId, layId, actorId, idempotencyKey, retryCount = 0 }) => {
  if (!Number.isSafeInteger(quantityBase) || quantityBase < 1) throw Object.assign(new Error('Issue quantity must be a positive integer'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'fabric.issue' }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ lotId, rollId, quantityBase, poId, layId })) throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        await session.commitTransaction();
        return existing.result;
      }
    }
    const lot = await FabricLot.findOne({ _id: lotId, lab_status: 'APPROVED', bulk_released: true, is_deleted: false }).session(session);
    if (!lot) throw Object.assign(new Error('Fabric lot is not approved and bulk released'), { statusCode: 409, code: 'LAB_NOT_APPROVED' });
    const roll = await FabricRoll.findOneAndUpdate(
      { _id: rollId, lot_id: lotId, inspection_status: 'APPROVED', balance_base: { $gte: quantityBase }, is_deleted: false },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!roll) throw Object.assign(new Error('Roll is not approved or has insufficient balance'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    await FabricMovement.create([{
      lot_id: lotId,
      roll_id: rollId,
      movement_type: 'ISSUE',
      quantity_base: -quantityBase,
      po_id: poId || null,
      lay_id: layId || null,
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_ISSUE', entity: 'FacFabricRoll', entityId: roll._id, qtyDelta: -quantityBase, session });
    const result = { roll_id: roll._id, balance_base: roll.balance_base, issued_base: quantityBase };
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: 'fabric.issue', payload_hash: hashPayload({ lotId, rollId, quantityBase, poId, layId }), statusCode: 200, result }], { session });
    }
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    if (retryCount < 50 && (error.code === 112 || error.code === 24 || error.code === 244 || error.code === 251 ||
      error.hasErrorLabel?.('TransientTransactionError') ||
      /catalog changes|Please retry/i.test(error.message || ''))) {
      await new Promise((resolve) => setTimeout(resolve, 5 + Math.floor(Math.random() * 15)));
      return issueFabricToCuttingImpl({
        lotId,
        rollId,
        quantityBase,
        poId,
        layId,
        actorId,
        idempotencyKey,
        retryCount: retryCount + 1,
      });
    }
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Atomically issues accessory stock and records an immutable movement.
 */
const issueAccessory = async ({ accessoryId, quantityBase, poId, department, reason, actorId, idempotencyKey }) => {
  if (!Number.isSafeInteger(quantityBase) || quantityBase < 1) throw Object.assign(new Error('Issue quantity must be positive'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'accessory.issue' }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ accessoryId, quantityBase, poId, department })) throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        await session.commitTransaction();
        return existing.result;
      }
    }
    const accessory = await Accessory.findOneAndUpdate(
      { _id: accessoryId, is_deleted: false, balance_base: { $gte: quantityBase } },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!accessory) throw Object.assign(new Error('Accessory balance is insufficient'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    await AccessoryMovement.create([{
      accessory_id: accessoryId,
      movement_type: 'ISSUE',
      quantity_base: -quantityBase,
      po_id: poId || null,
      department,
      reason,
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'ACCESSORY_ISSUE', entity: 'FacAccessory', entityId: accessory._id, qtyDelta: -quantityBase, reason, session });
    const result = { accessory_id: accessory._id, balance_base: accessory.balance_base };
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: 'accessory.issue', payload_hash: hashPayload({ accessoryId, quantityBase, poId, department }), statusCode: 200, result }], { session });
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

module.exports = { requestLabSample, decideLab, bulkReleaseLot, issueFabricToCutting, issueAccessory };
