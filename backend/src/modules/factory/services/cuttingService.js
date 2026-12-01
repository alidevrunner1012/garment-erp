const crypto = require('crypto');
const mongoose = require('mongoose');
const CuttingLay = require('../models/CuttingLay');
const CuttingBundle = require('../models/CuttingBundle');
const StageBalance = require('../models/StageBalance');
const StageLedger = require('../models/StageLedger');
const BuyerPO = require('../models/BuyerPO');
const BOM = require('../models/BOM');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const FabricMovement = require('../models/FabricMovement');
const { reserveBlock } = require('../../shared/counters/allocate');
const { Idempotency, hashPayload } = require('../../shared/idempotency/idempotency');
const { recordAudit } = require('../../shared/audit/auditService');

const safePage = (value) => Math.max(1, Number.parseInt(value, 10) || 1);
const safeLimit = (value) => Math.min(100, Math.max(1, Number.parseInt(value, 10) || 20));
const escaped = (value) => String(value || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const formatMetres = (centimetres) => `${(centimetres / 100).toFixed(2)} m`;

const paginate = async (Model, filter, { page, limit, sort, populate } = {}) => {
  const currentPage = safePage(page);
  const pageSize = safeLimit(limit);
  let query = Model.find(filter).sort(sort || { createdAt: -1 })
    .skip((currentPage - 1) * pageSize).limit(pageSize).lean();
  if (populate) query = query.populate(populate);
  const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
  return { items, total, page: currentPage, limit: pageSize, pages: Math.ceil(total / pageSize) };
};

const listCuttingOrders = async ({ page, limit, search, status } = {}) => {
  const filter = { status: status ? status : { $in: ['CONFIRMED', 'IN_PRODUCTION'] } };
  const pattern = escaped(search);
  if (pattern) {
    filter.$or = [
      { po_number: { $regex: pattern, $options: 'i' } },
      { buyer_po_no: { $regex: pattern, $options: 'i' } },
    ];
  }
  const result = await paginate(BuyerPO, filter, {
    page,
    limit,
    populate: [
      { path: 'buyer_id', select: 'code name' },
      { path: 'lines.article_id', select: 'article_no description' },
    ],
  });
  result.items = await Promise.all(result.items.map(async (po) => ({
    ...po,
    stage_balances: await StageBalance.find({ po_id: po._id }).lean(),
  })));
  return result;
};

const listCuttingLays = ({ page, limit, search, po_id, po_item_id } = {}) => {
  const filter = {};
  const pattern = escaped(search);
  if (pattern) filter.lay_no = { $regex: pattern, $options: 'i' };
  if (po_id) filter.po_id = po_id;
  if (po_item_id) filter.po_item_id = po_item_id;
  return paginate(CuttingLay, filter, {
    page,
    limit,
    populate: [
      { path: 'po_id', select: 'po_number buyer_po_no status' },
      { path: 'article_id', select: 'article_no description' },
      { path: 'roll_ids', select: 'roll_id supplier_roll_no shade_band' },
    ],
  });
};

const listCuttingBundles = ({ page, limit, search, po_id, po_item_id, roll_id, status } = {}) => {
  const filter = {};
  const pattern = escaped(search);
  if (pattern) filter.bundle_number = { $regex: pattern, $options: 'i' };
  if (po_id) filter.po_id = po_id;
  if (po_item_id) filter.po_item_id = po_item_id;
  if (roll_id) filter.roll_ids = roll_id;
  if (status) filter.status = status;
  return paginate(CuttingBundle, filter, {
    page,
    limit,
    populate: [
      { path: 'po_id', select: 'po_number buyer_po_no status' },
      { path: 'article_id', select: 'article_no description' },
      { path: 'lay_id', select: 'lay_no marker_no roll_ids' },
      { path: 'roll_ids', select: 'roll_id supplier_roll_no shade_band' },
    ],
  });
};

const getCuttingLay = async (layId) => {
  const lay = await CuttingLay.findById(layId)
    .populate('po_id', 'po_number buyer_po_no status')
    .populate('article_id', 'article_no description')
    .populate('roll_ids', 'roll_id supplier_roll_no shade_band')
    .lean();
  if (!lay) throw Object.assign(new Error('Cutting lay not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const [bundles, movements] = await Promise.all([
    CuttingBundle.find({ lay_id: lay._id }).sort({ bundle_number: 1 }).lean(),
    FabricMovement.find({ lay_id: lay._id }).sort({ createdAt: 1 }).lean(),
  ]);
  return { lay, bundles, movements };
};

const getCuttingBundle = async (bundleId) => {
  const bundle = await CuttingBundle.findById(bundleId)
    .populate('po_id', 'po_number buyer_po_no status')
    .populate('article_id', 'article_no description')
    .populate('lay_id')
    .populate('roll_ids', 'roll_id supplier_roll_no shade_band')
    .lean();
  if (!bundle) throw Object.assign(new Error('Cutting bundle not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const history = await StageLedger.find({ bundle_id: bundle._id }).sort({ createdAt: 1 }).lean();
  return { bundle, history };
};

const getRollCuttingTrace = async (rollId) => {
  const roll = await FabricRoll.findById(rollId)
    .populate('lot_id', 'lot_no lab_status bulk_released')
    .lean();
  if (!roll) throw Object.assign(new Error('Fabric roll not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const [movements, bundles] = await Promise.all([
    FabricMovement.find({ roll_id: roll._id }).sort({ createdAt: 1 }).lean(),
    CuttingBundle.find({ roll_ids: roll._id })
      .populate('po_id', 'po_number buyer_po_no')
      .populate('article_id', 'article_no')
      .populate('lay_id', 'lay_no marker_no')
      .sort({ createdAt: 1 }).lean(),
  ]);
  return { roll, movements, bundles };
};

const cutAndBundle = async ({
  poId,
  poItemId,
  articleId,
  colour,
  size,
  quantity,
  rejectedQuantity = 0,
  layers,
  ratio = {},
  rollIds,
  markerNo = '',
  markerLengthCm,
  markerWidthCm,
  fabricUsedBase,
  endBitsBase = 0,
  returnedBase = 0,
  bundleSize = 20,
  actorId,
  idempotencyKey,
}) => {
  if (!idempotencyKey) throw Object.assign(new Error('Idempotency-Key is required for cutting.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  if (!Number.isSafeInteger(quantity) || quantity < 1 ||
      !Number.isSafeInteger(rejectedQuantity) || rejectedQuantity < 0 ||
      !Number.isSafeInteger(layers) || layers < 1 ||
      !Number.isSafeInteger(bundleSize) || bundleSize < 1 ||
      !Number.isSafeInteger(fabricUsedBase) || fabricUsedBase < 1 ||
      !Number.isSafeInteger(endBitsBase) || endBitsBase < 0 ||
      !Number.isSafeInteger(returnedBase) || returnedBase < 0 ||
      returnedBase + endBitsBase > fabricUsedBase ||
      !Array.isArray(rollIds) || rollIds.length !== 1 ||
      (markerLengthCm !== undefined && (!Number.isFinite(markerLengthCm) || markerLengthCm <= 0)) ||
      (markerWidthCm !== undefined && (!Number.isFinite(markerWidthCm) || markerWidthCm <= 0)) ||
      !ratio || typeof ratio !== 'object' || Array.isArray(ratio)) {
    throw Object.assign(new Error('Provide valid cutting quantities, one issued roll, marker dimensions, layers, and bundle size.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }

  const payload = {
    poId: String(poId),
    poItemId: String(poItemId),
    articleId: String(articleId),
    colour,
    size,
    quantity,
    rejectedQuantity,
    layers,
    ratio,
    rollIds: rollIds.map(String),
    markerNo,
    markerLengthCm,
    markerWidthCm,
    fabricUsedBase,
    endBitsBase,
    returnedBase,
    bundleSize,
  };
  const payloadHash = hashPayload(payload);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'factory.cutting.cut' }).session(session);
    if (existing) {
      if (existing.payload_hash !== payloadHash) throw Object.assign(new Error('Idempotency key was already used with a different cutting request.'), { statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
      await session.commitTransaction();
      return existing.result;
    }

    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('Buyer PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (!['CONFIRMED', 'IN_PRODUCTION'].includes(po.status)) {
      throw Object.assign(new Error('Cutting requires a confirmed Buyer PO.'), { statusCode: 409, code: 'PO_NOT_CONFIRMED' });
    }
    const line = po.lines.find((candidate) => candidate.matrix.some((item) => String(item._id) === String(poItemId)));
    const matrix = line?.matrix.find((item) => String(item._id) === String(poItemId));
    if (!line || !matrix || String(line.article_id) !== String(articleId) || matrix.colour !== colour || matrix.size !== size) {
      throw Object.assign(new Error('Selected article, colour, or size does not match the Buyer PO item.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    const balance = await StageBalance.findOne({ po_id: poId, po_item_id: poItemId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found for this Buyer PO item.'), { statusCode: 404, code: 'NOT_FOUND' });
    const roll = await FabricRoll.findOne({ _id: rollIds[0], is_deleted: false }).session(session);
    if (!roll) throw Object.assign(new Error('Fabric roll not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (roll.inspection_status !== 'APPROVED') {
      throw Object.assign(new Error('Fabric roll must pass Quality inspection before cutting.'), { statusCode: 409, code: 'ROLL_NOT_APPROVED' });
    }
    const lot = await FabricLot.findOne({ _id: roll.lot_id, is_deleted: false }).session(session);
    if (!lot || lot.lab_status !== 'APPROVED' || !lot.bulk_released) {
      throw Object.assign(new Error('Cutting requires lab-approved and bulk-released fabric.'), { statusCode: 409, code: 'LAB_NOT_APPROVED' });
    }

    const issueMovements = await FabricMovement.find({
      roll_id: roll._id,
      po_id: po._id,
      movement_type: 'ISSUE',
    }).session(session).lean();
    const issuedBase = issueMovements.reduce((sum, movement) => sum + Math.max(0, -movement.quantity_base), 0);
    const previousLays = await CuttingLay.find({ po_id: po._id, roll_ids: roll._id }).session(session).select('fabric_used_base returned_base').lean();
    const alreadyUsedBase = previousLays.reduce((sum, lay) => sum + lay.fabric_used_base - (lay.returned_base || 0), 0);
    if (alreadyUsedBase + fabricUsedBase > issuedBase) {
      const eligible = Math.max(0, issuedBase - alreadyUsedBase);
      throw Object.assign(new Error(`Only ${formatMetres(eligible)} eligible, requested ${formatMetres(fabricUsedBase)}.`), {
        statusCode: 409,
        code: 'QTY_EXCEEDS_ELIGIBLE',
        details: { eligible, requested: fabricUsedBase },
      });
    }

    const bom = await BOM.findOne({ article_id: articleId, is_deleted: false }).sort({ version: -1 }).session(session).lean();
    const fabricPlan = bom?.fabric_consumption?.find((item) => String(item.fabric_quality_id) === String(lot.fabric_quality_id));
    const sizePlan = fabricPlan?.consumption_by_size?.find((item) => item.size === size);
    const expectedFabricBase = sizePlan
      ? Math.ceil((quantity + rejectedQuantity) * sizePlan.quantity_base * (1 + (fabricPlan.wastage_percent || 0) / 100))
      : null;
    const netFabricUsedBase = fabricUsedBase - returnedBase;
    const wastageFlag = expectedFabricBase !== null && netFabricUsedBase > expectedFabricBase;
    const cutTotal = quantity + rejectedQuantity;
    const tolerance = Math.floor(balance.ordered * 3 / 100);
    const cutLimit = balance.ordered + tolerance;
    const alreadyCut = balance.cut_ok + (balance.cut_rej || 0);
    if (alreadyCut + cutTotal > cutLimit) {
      const eligible = Math.max(0, cutLimit - alreadyCut);
      throw Object.assign(new Error(`Only ${eligible} pcs eligible, requested ${cutTotal} pcs.`), {
        statusCode: 409,
        code: 'QTY_EXCEEDS_ELIGIBLE',
        details: { eligible, requested: cutTotal },
      });
    }

    const layNo = `LAY-${crypto.randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [lay] = await CuttingLay.create([{
      lay_no: layNo,
      po_id: po._id,
      po_item_id: poItemId,
      article_id: articleId,
      colour,
      size,
      marker_no: markerNo,
      roll_ids: [roll._id],
      marker_length_cm: markerLengthCm,
      marker_width_cm: markerWidthCm,
      layers,
      ratio,
      cut_quantity: quantity,
      rejected_quantity: rejectedQuantity,
      fabric_used_base: fabricUsedBase,
      end_bits_base: endBitsBase,
      returned_base: returnedBase,
      expected_fabric_base: expectedFabricBase,
      net_fabric_used_base: netFabricUsedBase,
      wastage_flag: wastageFlag,
      wastage_status: expectedFabricBase === null ? 'NOT_CONFIGURED' : 'CHECKED',
      created_by: actorId,
    }], { session });

    const block = await reserveBlock({ key: 'BUNDLE', count: Math.ceil(quantity / bundleSize), session });
    const bundles = [];
    let remaining = quantity;
    for (let index = block.start; remaining > 0; index += 1) {
      const bundleQuantity = Math.min(bundleSize, remaining);
      bundles.push({
        bundle_number: `BND-${String(index).padStart(8, '0')}`,
        po_id: po._id,
        po_item_id: poItemId,
        article_id: articleId,
        lay_id: lay._id,
        colour,
        size,
        quantity: bundleQuantity,
        roll_ids: [roll._id],
        created_by: actorId,
      });
      remaining -= bundleQuantity;
    }
    const createdBundles = await CuttingBundle.insertMany(bundles, { session, ordered: true });

    const updatedBalance = await StageBalance.findOneAndUpdate(
      {
        _id: balance._id,
        cut_ok: balance.cut_ok,
        $expr: {
          $and: [
            { $eq: ['$cut_ok', balance.cut_ok] },
            { $lte: [{ $add: [{ $ifNull: ['$cut_ok', 0] }, { $ifNull: ['$cut_rej', 0] }, cutTotal] }, cutLimit] },
          ],
        },
      },
      { $inc: { cut_ok: quantity, cut_rej: rejectedQuantity } },
      { new: true, session },
    );
    if (!updatedBalance) throw Object.assign(new Error('Cutting balance changed concurrently. Reload the latest order.'), { statusCode: 409, code: 'VERSION_CONFLICT' });

    await StageLedger.create([{
      po_item_id: poItemId,
      po_id: po._id,
      stage: 'CUT_OK',
      quantity,
      bundle_id: createdBundles[0]?._id || null,
      reason: `Cutting lay ${lay.lay_no}`,
      idempotency_key: idempotencyKey,
      created_by: actorId,
    }, ...(rejectedQuantity > 0 ? [{
      po_item_id: poItemId,
      po_id: po._id,
      stage: 'CUT_REJ',
      quantity: rejectedQuantity,
      bundle_id: createdBundles[0]?._id || null,
      reason: `Cutting rejection on lay ${lay.lay_no}`,
      idempotency_key: idempotencyKey,
      created_by: actorId,
    }] : [])], { session, ordered: true });
    if (returnedBase > 0) {
      const updatedRoll = await FabricRoll.findOneAndUpdate(
        { _id: roll._id, $expr: { $lte: [{ $add: ['$balance_base', returnedBase] }, '$quantity_base'] } },
        { $inc: { balance_base: returnedBase } },
        { new: true, session },
      );
      if (!updatedRoll) throw Object.assign(new Error('Returned fabric exceeds the issued roll balance.'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
      await FabricLot.updateOne({ _id: lot._id }, { $inc: { balance_base: returnedBase } }, { session });
      await FabricMovement.create([{
        lot_id: lot._id,
        roll_id: roll._id,
        movement_type: 'RETURN',
        quantity_base: returnedBase,
        po_id: po._id,
        lay_id: lay._id,
        reason: `Returned from cutting lay ${lay.lay_no}`,
        idempotency_key: idempotencyKey,
        created_by: actorId,
      }], { session });
      await recordAudit({ actor: actorId, module: 'factory', action: 'FABRIC_RETURN', entity: 'FacFabricRoll', entityId: roll._id, qtyDelta: returnedBase, reason: `Cutting lay ${lay.lay_no}`, session });
    }
    await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_CUT_OK', entity: 'FacStageBalance', entityId: balance._id, qtyDelta: quantity, reason: `Cutting lay ${lay.lay_no}`, session });
    if (rejectedQuantity > 0) {
      await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_CUT_REJ', entity: 'FacStageBalance', entityId: balance._id, qtyDelta: rejectedQuantity, reason: `Cutting lay ${lay.lay_no}`, session });
    }
    const result = { lay: lay.toObject(), bundles: createdBundles.map((bundle) => bundle.toObject()), balance: updatedBalance.toObject() };
    await Idempotency.create([{
      key: idempotencyKey,
      scope: 'factory.cutting.cut',
      payload_hash: payloadHash,
      statusCode: 201,
      result,
    }], { session });
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const rejectCuttingBundle = async ({ bundleId, quantity, reason, actorId, idempotencyKey }) => {
  if (!idempotencyKey || !Number.isSafeInteger(quantity) || quantity < 1 || !String(reason || '').trim()) {
    throw Object.assign(new Error('A rejection quantity, reason, and Idempotency-Key are required.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }
  const payload = { bundleId: String(bundleId), quantity, reason: String(reason).trim() };
  const payloadHash = hashPayload(payload);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const existing = await Idempotency.findOne({ key: idempotencyKey, scope: 'factory.cutting.reject' }).session(session);
    if (existing) {
      if (existing.payload_hash !== payloadHash) throw Object.assign(new Error('Idempotency key was already used with a different rejection.'), { statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
      await session.commitTransaction();
      return existing.result;
    }
    const bundle = await CuttingBundle.findById(bundleId).session(session);
    if (!bundle) throw Object.assign(new Error('Cutting bundle not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const available = bundle.quantity - bundle.rejected_quantity;
    if (quantity > available) throw Object.assign(new Error(`Only ${available} pcs in this bundle can be rejected, requested ${quantity} pcs.`), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE', details: { eligible: available, requested: quantity } });
    const balance = await StageBalance.findOne({ po_id: bundle.po_id, po_item_id: bundle.po_item_id }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found for this bundle.'), { statusCode: 404, code: 'NOT_FOUND' });
    const updatedBundle = await CuttingBundle.findOneAndUpdate(
      { _id: bundle._id, rejected_quantity: bundle.rejected_quantity },
      {
        $inc: { rejected_quantity: quantity },
        $set: { status: bundle.rejected_quantity + quantity === bundle.quantity ? 'REJECTED' : 'PARTIALLY_REJECTED' },
      },
      { new: true, session },
    );
    const updatedBalance = await StageBalance.findOneAndUpdate(
      {
        _id: balance._id,
        $expr: {
          $and: [
            { $gte: [{ $ifNull: ['$cut_ok', 0] }, quantity] },
            { $lte: [{ $ifNull: ['$stitch_issued', 0] }, balance.cut_ok - quantity] },
          ],
        },
      },
      { $inc: { cut_ok: -quantity, cut_rej: quantity } },
      { new: true, session },
    );
    if (!updatedBundle || !updatedBalance) {
      throw Object.assign(new Error('Cut quantity is no longer available for rejection. Reload the latest bundle.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    }
    await StageLedger.create([{
      po_item_id: bundle.po_item_id,
      po_id: bundle.po_id,
      stage: 'CUT_OK',
      quantity: -quantity,
      bundle_id: bundle._id,
      reason: `Reclassified as cutting rejection: ${reason.trim()}`,
      idempotency_key: idempotencyKey,
      created_by: actorId,
    }, {
      po_item_id: bundle.po_item_id,
      po_id: bundle.po_id,
      stage: 'CUT_REJ',
      quantity,
      bundle_id: bundle._id,
      reason: reason.trim(),
      idempotency_key: idempotencyKey,
      created_by: actorId,
    }], { session, ordered: true });
    await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_CUT_OK', entity: 'FacCuttingBundle', entityId: bundle._id, qtyDelta: -quantity, reason: `Reclassified as cutting rejection: ${reason.trim()}`, session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_CUT_REJ', entity: 'FacCuttingBundle', entityId: bundle._id, qtyDelta: quantity, reason: reason.trim(), session });
    const result = { bundle: updatedBundle.toObject(), balance: updatedBalance.toObject() };
    await Idempotency.create([{
      key: idempotencyKey,
      scope: 'factory.cutting.reject',
      payload_hash: payloadHash,
      statusCode: 200,
      result,
    }], { session });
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
  cutAndBundle,
  rejectCuttingBundle,
  listCuttingOrders,
  listCuttingLays,
  listCuttingBundles,
  getCuttingLay,
  getCuttingBundle,
  getRollCuttingTrace,
};
