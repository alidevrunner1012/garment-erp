const mongoose = require('mongoose');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const FabricMovement = require('../models/FabricMovement');
const LabRequest = require('../models/LabRequest');
const Accessory = require('../models/Accessory');
const AccessoryMovement = require('../models/AccessoryMovement');
const FactoryMaster = require('../models/FactoryMaster');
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
    RETEST: ['SUBMITTED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED'],
  },
};
const rollIssueQueues = new Map();
const SQUARE_CENTIMETRES_PER_SQUARE_YARD = 8361.2736;
const formatMetres = (centimetres) => `${(centimetres / 100).toFixed(2)} m`;
const formatAccessoryQuantity = (base, scale, unit) => {
  const amount = Number((base / scale).toFixed(2));
  const value = Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  const displayUnit = amount === 1 || unit.endsWith('s') ? unit : `${unit}s`;
  return `${value} ${displayUnit}`;
};
const safePage = (value) => Math.max(1, Number.parseInt(value, 10) || 1);
const safeLimit = (value) => Math.min(100, Math.max(1, Number.parseInt(value, 10) || 20));
const paginated = async (Model, filter, { page = 1, limit = 20, sort = { createdAt: -1 }, populate } = {}) => {
  const currentPage = safePage(page);
  const pageSize = safeLimit(limit);
  let listQuery = Model.find(filter).sort(sort).skip((currentPage - 1) * pageSize).limit(pageSize).lean();
  if (populate) listQuery = listQuery.populate(populate);
  const [items, total] = await Promise.all([listQuery, Model.countDocuments(filter)]);
  return { items, total, page: currentPage, limit: pageSize, pages: Math.ceil(total / pageSize) };
};
const searchFilter = (search, fields) => {
  const escaped = String(search || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped ? { $or: fields.map((field) => ({ [field]: { $regex: escaped, $options: 'i' } })) } : {};
};

const listFabricLots = ({ search, status, supplier_id, page, limit } = {}) => {
  const filter = { is_deleted: { $ne: true }, ...searchFilter(search, ['lot_no']) };
  if (status) filter.lab_status = status;
  if (supplier_id) filter.supplier_id = supplier_id;
  return paginated(FabricLot, filter, { page, limit });
};

const listFabricRolls = ({ search, status, supplier_id, lot_id, shade_band, page, limit } = {}) => {
  const filter = { is_deleted: { $ne: true }, ...searchFilter(search, ['roll_id', 'supplier_roll_no', 'shade_band']) };
  if (status) filter.inspection_status = status;
  if (supplier_id) filter.supplier_id = supplier_id;
  if (lot_id) filter.lot_id = lot_id;
  if (shade_band) filter.shade_band = shade_band;
  return paginated(FabricRoll, filter, {
    page,
    limit,
    populate: { path: 'lot_id', select: 'lot_no lab_status bulk_released' },
  });
};

const listLabRequests = async ({ search, status, page, limit } = {}) => {
  const filter = {};
  if (status) filter.status = status;
  const escaped = String(search || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (escaped) {
    const lots = await FabricLot.distinct('_id', { lot_no: { $regex: escaped, $options: 'i' } });
    filter.$or = [
      { status: { $regex: escaped, $options: 'i' } },
      { lot_id: { $in: lots } },
    ];
  }
  return paginated(LabRequest, filter, {
    page,
    limit,
    populate: [
      { path: 'lot_id', select: 'lot_no lab_status bulk_released balance_base fabric_quality_id', populate: { path: 'fabric_quality_id', select: 'code name config' } },
      { path: 'roll_id', select: 'roll_id supplier_roll_no shade_band balance_base inspection_status' },
      { path: 'article_id', select: 'article_no description' },
      { path: 'lab_id', select: 'username name' },
    ],
  });
};

const listAccessories = ({ search, low_stock, page, limit } = {}) => {
  const filter = { is_deleted: { $ne: true }, ...searchFilter(search, ['item_code', 'name']) };
  if (low_stock === true || low_stock === 'true') filter.$expr = { $lte: ['$balance_base', '$reorder_level_base'] };
  return paginated(Accessory, filter, { page, limit, sort: { item_code: 1 } });
};

const listFabricMovements = async ({ supplier_id, lot_id, roll_id, page, limit } = {}) => {
  const filter = {};
  if (supplier_id) {
    const lotIds = await FabricLot.distinct('_id', { supplier_id });
    filter.lot_id = { $in: lotIds };
  }
  if (lot_id) filter.lot_id = lot_id;
  if (roll_id) filter.roll_id = roll_id;
  return paginated(FabricMovement, filter, { page, limit });
};

const listAccessoryMovements = ({ accessory_id, page, limit } = {}) => {
  const filter = accessory_id ? { accessory_id } : {};
  return paginated(AccessoryMovement, filter, { page, limit });
};

const supplierFabricLedger = async ({ supplierId, page, limit }) => {
  const lots = await FabricLot.find({ supplier_id: supplierId, is_deleted: { $ne: true } })
    .select('_id lot_no fabric_quality_id lab_status bulk_released balance_base').lean();
  const movementResult = await listFabricMovements({ supplier_id: supplierId, page, limit });
  return { lots, ...movementResult };
};

const createFabricInward = async ({ lotNo, supplierId, fabricQualityId, rolls, actorId, idempotencyKey }) => {
  if (!Array.isArray(rolls) || !rolls.length) throw Object.assign(new Error('Add at least one fabric roll to the inward.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  if (rolls.some((roll) => !Number.isSafeInteger(roll.quantity_base) || roll.quantity_base < 1 ||
      !Number.isFinite(roll.width_cm) || roll.width_cm <= 0 || !Number.isFinite(roll.gsm) || roll.gsm <= 0)) {
    throw Object.assign(new Error('Each roll needs a positive integer quantity and positive width and GSM.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }
  const totalBase = rolls.reduce((total, roll) => total + roll.quantity_base, 0);
  if (!Number.isSafeInteger(totalBase) || totalBase <= 0) throw Object.assign(new Error('Total inward quantity must be positive integer base units.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const payloadHash = hashPayload({ lotNo, supplierId, fabricQualityId, rolls });
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'fabric.inward' }).session(session);
      if (existing) {
        if (existing.payload_hash !== payloadHash) throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        await session.commitTransaction();
        return existing.result;
      }
    }
    const [lot] = await FabricLot.create([{
      lot_no: lotNo,
      supplier_id: supplierId,
      fabric_quality_id: fabricQualityId,
      lab_status: 'INWARD_ENTERED',
      balance_base: totalBase,
      created_by: actorId,
    }], { session });
    const createdRolls = await FabricRoll.create(rolls.map((roll) => ({
      ...roll,
      lot_id: lot._id,
      supplier_id: supplierId,
      balance_base: roll.quantity_base,
      inspection_status: 'HOLD',
      created_by: actorId,
    })), { session, ordered: true });
    await FabricMovement.create(createdRolls.map((roll) => ({
      lot_id: lot._id,
      roll_id: roll._id,
      movement_type: 'INWARD',
      quantity_base: roll.quantity_base,
      created_by: actorId,
    })), { session, ordered: true });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_INWARD', entity: 'FacFabricLot', entityId: lot._id, qtyDelta: totalBase, after: lot.toObject(), session });
    const result = { lot: lot.toObject(), rolls: createdRolls.map((roll) => roll.toObject()), total_base: totalBase };
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: 'fabric.inward', payload_hash: payloadHash, statusCode: 201, result }], { session });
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

const createAccessory = async ({ payload, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [accessory] = await Accessory.create([{
      ...payload,
      unit_scale: payload.unit_scale || 1,
      reorder_level_base: payload.reorder_level_base || 0,
      balance_base: 0,
    }], { session });
    if (payload.balance_base > 0) {
      accessory.balance_base = payload.balance_base;
      await accessory.save({ session });
      await AccessoryMovement.create([{
        accessory_id: accessory._id,
        movement_type: 'INWARD',
        quantity_base: payload.balance_base,
        reason: 'Opening balance',
        created_by: actorId,
      }], { session });
    }
    await recordAudit({ actor: actorId, module: 'factory', action: 'ACCESSORY_CREATED', entity: 'FacAccessory', entityId: accessory._id, after: accessory.toObject(), session });
    await session.commitTransaction();
    return accessory;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const inspectFabricRoll = async ({ rollId, points, notes = '', shadeBand, expectedVersion, actorId }) => {
  if (!Array.isArray(points) || points.length > 500 || points.some((point) => !Number.isInteger(point) || point < 1 || point > 4)) {
    throw Object.assign(new Error('Enter up to 500 defect scores, each from 1 to 4 points.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const roll = await FabricRoll.findById(rollId).session(session);
    if (!roll) throw Object.assign(new Error('Fabric roll not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (expectedVersion !== undefined && roll.__v !== expectedVersion) {
      throw Object.assign(new Error('Fabric roll changed while it was being inspected. Reload the latest version.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    }
    const lot = await FabricLot.findById(roll.lot_id).session(session).lean();
    const fabricQuality = lot && await FactoryMaster.findOne({ _id: lot.fabric_quality_id, kind: 'fabric_quality' }).session(session).lean();
    const threshold = fabricQuality?.config?.inspection_max_points_per_100_sqyd;
    if (!Number.isFinite(threshold) || threshold < 0) {
      throw Object.assign(new Error('Configure the fabric quality four-point acceptance limit before inspecting rolls.'), { statusCode: 409, code: 'FABRIC_SPEC_NOT_CONFIGURED' });
    }
    const areaSqyd = (roll.balance_base * roll.width_cm) / SQUARE_CENTIMETRES_PER_SQUARE_YARD;
    if (areaSqyd <= 0) throw Object.assign(new Error('The roll has no available area to inspect.'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    const totalPoints = points.reduce((sum, point) => sum + point, 0);
    const score = (totalPoints / areaSqyd) * 100;
    const status = score <= threshold ? 'APPROVED' : 'REJECTED';
    const before = roll.toObject();
    roll.inspection_points = points;
    roll.inspection_area_sqyd = areaSqyd;
    roll.inspection_points_per_100_sqyd = score;
    roll.inspection_notes = notes;
    roll.inspection_status = status;
    if (shadeBand !== undefined) roll.shade_band = shadeBand;
    await roll.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_ROLL_INSPECTED', entity: 'FacFabricRoll', entityId: roll._id, before, after: roll.toObject(), session });
    await session.commitTransaction();
    return roll;
  } catch (error) {
    await session.abortTransaction();
    if (error.name === 'VersionError') throw Object.assign(new Error('Fabric roll changed while it was being inspected. Reload the latest version.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    throw error;
  } finally {
    session.endSession();
  }
};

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
const requestLabSample = async ({ lotId, rollId, articleId, labId, quantityBase = 2000, actorId, idempotencyKey }) => {
  if (!Number.isSafeInteger(quantityBase) || quantityBase < 1) throw Object.assign(new Error('Sample quantity must be positive integer base units'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'fabric.sample' }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ lotId, rollId, articleId, labId, quantityBase })) {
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
    if (!lot) {
      const current = await FabricLot.findById(lotId).session(session).lean();
      if (!current) throw Object.assign(new Error('Fabric lot not found'), { statusCode: 404, code: 'NOT_FOUND' });
      throw Object.assign(new Error(`Only ${formatMetres(current.balance_base)} eligible, requested ${formatMetres(quantityBase)}.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible: current.balance_base, requested: quantityBase } });
    }
    const roll = await FabricRoll.findOneAndUpdate(
      { _id: rollId, lot_id: lotId, balance_base: { $gte: quantityBase }, is_deleted: false },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!roll) {
      const current = await FabricRoll.findOne({ _id: rollId, lot_id: lotId }).session(session).lean();
      if (!current) throw Object.assign(new Error('Fabric roll not found in the selected lot.'), { statusCode: 404, code: 'NOT_FOUND' });
      throw Object.assign(new Error(`Only ${formatMetres(current.balance_base)} eligible, requested ${formatMetres(quantityBase)}.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible: current.balance_base, requested: quantityBase } });
    }
    let lab = await LabRequest.findOne({ lot_id: lotId }).session(session);
    if (!lab) {
      [lab] = await LabRequest.create([{
        lot_id: lotId,
        roll_id: roll._id,
        article_id: articleId,
        lab_id: labId,
        sample_quantity_base: quantityBase,
        status: 'SAMPLE_REQUESTED',
        approval_history: [{ status: 'SAMPLE_REQUESTED', actor_id: actorId }],
        created_by: actorId,
      }], { session });
    } else {
      lab.roll_id = roll._id;
      lab.article_id = articleId;
      lab.lab_id = labId;
      lab.sample_quantity_base = quantityBase;
      lab.status = 'SAMPLE_REQUESTED';
      lab.approval_history.push({ status: 'SAMPLE_REQUESTED', actor_id: actorId });
      await lab.save({ session });
    }
    await FabricMovement.create([{
      lot_id: lotId,
      roll_id: roll._id,
      movement_type: 'SAMPLE_TO_LAB',
      quantity_base: -quantityBase,
      reason: 'Lab sample request',
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_SAMPLE_REQUESTED', entity: 'FacLabRequest', entityId: lab._id, qtyDelta: -quantityBase, reason: 'Lab sample request', session });
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope: 'fabric.sample', payload_hash: hashPayload({ lotId, rollId, articleId, labId, quantityBase }), statusCode: 200, result: lab.toObject() }], { session });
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
    if (status === 'REPORT_RECEIVED') {
      const lot = await FabricLot.findById(lab.lot_id).session(session).lean();
      const quality = lot && await FactoryMaster.findOne({ _id: lot.fabric_quality_id, kind: 'fabric_quality' }).session(session).lean();
      const limits = quality?.config?.lab_limits;
      const metrics = Object.keys(lab.report.toObject ? lab.report.toObject() : lab.report);
      const complete = metrics.every((metric) => Number.isFinite(lab.report[metric]));
      const configured = complete && metrics.every((metric) => {
        const range = limits?.[metric];
        return range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.min <= range.max;
      });
      lab.advisory = !complete ? 'INCOMPLETE' : !configured ? 'NOT_CONFIGURED' : metrics.every((metric) => {
        const range = limits[metric];
        return lab.report[metric] >= range.min && lab.report[metric] <= range.max;
      }) ? 'MEETS' : 'DOES_NOT_MEET';
    }
    if (status === 'APPROVED' && lab.advisory !== 'MEETS') {
      throw Object.assign(new Error(`Lab advisory is ${lab.advisory}; Quality cannot approve this lot.`), { statusCode: 409, code: 'LAB_ADVISORY_NOT_MET', details: { advisory: lab.advisory } });
    }
    if (status === 'SUBMITTED') lab.submission_date = new Date().toISOString().slice(0, 10);
    if (status === 'REPORT_RECEIVED') lab.report_date = new Date().toISOString().slice(0, 10);
    lab.approval_history.push({ status, actor_id: actorId, reason });
    await lab.save({ session });
    const lot = await FabricLot.findById(lab.lot_id).session(session);
    if (lot) {
      lot.lab_status = status;
      if (status === 'APPROVED') lot.lab_status = 'APPROVED';
      await lot.save({ session });
    }
    await recordAudit({ actor: actorId, module: 'factory', action: `LAB_${status}`, entity: 'FacLabRequest', entityId: lab._id, before, after: lab.toObject(), reason, session });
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
    if (lot.lab_status !== 'APPROVED') throw Object.assign(new Error('Fabric lot must be lab approved before bulk release.'), { statusCode: 409, code: 'LAB_NOT_APPROVED' });
    lot.bulk_released = true;
    await lot.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_BULK_RELEASED', entity: 'FacFabricLot', entityId: lot._id, before: { bulk_released: false }, after: lot.toObject(), reason, session });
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
    if (!lot) throw Object.assign(new Error('Fabric lot must be lab-approved and bulk-released before cutting issue.'), { statusCode: 409, code: 'LAB_NOT_APPROVED' });
    const roll = await FabricRoll.findOneAndUpdate(
      { _id: rollId, lot_id: lotId, inspection_status: 'APPROVED', balance_base: { $gte: quantityBase }, is_deleted: false },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!roll) {
      const current = await FabricRoll.findById(rollId).session(session).lean();
      if (!current) throw Object.assign(new Error('Fabric roll not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (current.inspection_status !== 'APPROVED') throw Object.assign(new Error('Roll must be quality-approved before issue.'), { statusCode: 409, code: 'ROLL_NOT_APPROVED' });
      throw Object.assign(new Error(`Only ${formatMetres(current.balance_base)} eligible, requested ${formatMetres(quantityBase)}.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible: current.balance_base, requested: quantityBase } });
    }
    const updatedLot = await FabricLot.findOneAndUpdate(
      { _id: lotId, balance_base: { $gte: quantityBase }, lab_status: 'APPROVED', bulk_released: true, is_deleted: false },
      { $inc: { balance_base: -quantityBase } },
      { new: true, session },
    );
    if (!updatedLot) {
      const current = await FabricLot.findById(lotId).session(session).lean();
      const eligible = current?.balance_base || 0;
      throw Object.assign(new Error(`Only ${formatMetres(eligible)} eligible, requested ${formatMetres(quantityBase)}.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible, requested: quantityBase } });
    }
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
    if (!accessory) {
      const current = await Accessory.findById(accessoryId).session(session).lean();
      if (!current) throw Object.assign(new Error('Accessory item not found'), { statusCode: 404, code: 'NOT_FOUND' });
      throw Object.assign(new Error(`Only ${formatAccessoryQuantity(current.balance_base, current.unit_scale, current.unit_name)} eligible, requested ${formatAccessoryQuantity(quantityBase, current.unit_scale, current.unit_name)}.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible: current.balance_base, requested: quantityBase } });
    }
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

const receiveAccessory = async ({ accessoryId, quantityBase, actorId, movementType = 'INWARD', reason = '', idempotencyKey }) => {
  if (!Number.isSafeInteger(quantityBase) || quantityBase < 1) throw Object.assign(new Error('Received quantity must be a positive integer base-unit amount.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  if (!['INWARD', 'RETURN'].includes(movementType)) throw Object.assign(new Error('Accessory receipt must be an inward or return.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const scope = `accessory.${movementType.toLowerCase()}`;
    if (idempotencyKey) {
      const existing = await Idempotency.findOne({ key: idempotencyKey, scope }).session(session);
      if (existing) {
        if (existing.payload_hash !== hashPayload({ accessoryId, quantityBase, movementType, reason })) {
          throw Object.assign(new Error('Idempotency key used with a different payload'), { statusCode: 409, code: 'CONFLICT' });
        }
        await session.commitTransaction();
        return existing.result;
      }
    }
    const accessory = await Accessory.findOneAndUpdate(
      { _id: accessoryId, is_deleted: false },
      { $inc: { balance_base: quantityBase } },
      { new: true, session },
    );
    if (!accessory) throw Object.assign(new Error('Accessory item not found'), { statusCode: 404, code: 'NOT_FOUND' });
    await AccessoryMovement.create([{
      accessory_id: accessoryId,
      movement_type: movementType,
      quantity_base: quantityBase,
      reason,
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: `ACCESSORY_${movementType}`, entity: 'FacAccessory', entityId: accessory._id, qtyDelta: quantityBase, reason, session });
    const result = { accessory_id: accessory._id, balance_base: accessory.balance_base };
    if (idempotencyKey) {
      await Idempotency.create([{ key: idempotencyKey, scope, payload_hash: hashPayload({ accessoryId, quantityBase, movementType, reason }), statusCode: 200, result }], { session });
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

module.exports = {
  requestLabSample,
  decideLab,
  bulkReleaseLot,
  issueFabricToCutting,
  issueAccessory,
  receiveAccessory,
  createFabricInward,
  inspectFabricRoll,
  listFabricLots,
  listFabricRolls,
  listLabRequests,
  listAccessories,
  listFabricMovements,
  listAccessoryMovements,
  supplierFabricLedger,
  createAccessory,
};
