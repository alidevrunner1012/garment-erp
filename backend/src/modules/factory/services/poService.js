const mongoose = require('mongoose');
const crypto = require('crypto');
const BuyerPO = require('../models/BuyerPO');
const Buyer = require('../models/Buyer');
const Article = require('../models/Article');
const StageBalance = require('../models/StageBalance');
const StageLedger = require('../models/StageLedger');
const AuditLog = require('../../shared/audit/auditLog');
const { allocateNumber } = require('../../shared/counters/allocate');
const { financialYear, toDateOnly } = require('../../shared/dates');
const { recordAudit } = require('../../shared/audit/auditService');
const { assertTransition } = require('../../shared/stateMachine');

const PO_TRANSITIONS = {
  FacBuyerPO: {
    DRAFT: ['CONFIRMED', 'ON_HOLD', 'CANCELLED'],
    CONFIRMED: ['IN_PRODUCTION', 'ON_HOLD', 'CANCELLED'],
    IN_PRODUCTION: ['PARTIALLY_DISPATCHED', 'COMPLETED', 'ON_HOLD', 'CANCELLED'],
    PARTIALLY_DISPATCHED: ['COMPLETED', 'CLOSED', 'ON_HOLD'],
    COMPLETED: ['CLOSED'],
    ON_HOLD: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'PARTIALLY_DISPATCHED', 'CANCELLED'],
  },
};

const requestHash = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const conflict = (message, code = 'CONFLICT') => Object.assign(new Error(message), { statusCode: 409, code });
const replayPO = (po, hash) => {
  if (po.create_request_hash !== hash) {
    throw conflict('Idempotency key was already used with a different PO request', 'IDEMPOTENCY_CONFLICT');
  }
  po.$locals.replayed = true;
  return po;
};

const recomputeLines = (lines) => {
  if (!Array.isArray(lines) || !lines.length) {
    throw Object.assign(new Error('PO needs at least one article line'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }
  let totalQuantity = 0;
  let totalValuePaise = 0;
  const recomputed = [];
  for (const line of lines) {
    if (!mongoose.isValidObjectId(line.article_id)) throw Object.assign(new Error('Invalid article id'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    if (!Number.isSafeInteger(line.rate_per_piece_paise) || line.rate_per_piece_paise < 0) {
      throw Object.assign(new Error('Rate must be integer paise'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!Array.isArray(line.matrix) || !line.matrix.length) {
      throw Object.assign(new Error('Article line needs a colour x size matrix'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    let orderedQuantity = 0;
    const matrix = line.matrix.map((entry) => {
      if (!entry.colour || !entry.size || !Number.isSafeInteger(entry.quantity) || entry.quantity < 0) {
        throw Object.assign(new Error('Invalid matrix row'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      }
      orderedQuantity += entry.quantity;
      return { colour: String(entry.colour).trim(), size: String(entry.size).trim(), quantity: entry.quantity };
    });
    const lineTotal = orderedQuantity * line.rate_per_piece_paise;
    if (!Number.isSafeInteger(lineTotal)) throw Object.assign(new Error('PO line total exceeds safe range'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    totalQuantity += orderedQuantity;
    totalValuePaise += lineTotal;
    recomputed.push({
      article_id: line.article_id,
      description: line.description || '',
      hsn: line.hsn || '',
      rate_per_piece_paise: line.rate_per_piece_paise,
      matrix,
      ordered_quantity: orderedQuantity,
      cut_quantity: line.cut_quantity || 0,
      line_total_paise: lineTotal,
    });
  }
  if (!Number.isSafeInteger(totalValuePaise)) throw Object.assign(new Error('PO total exceeds safe range'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  return { lines: recomputed, totalQuantity, totalValuePaise };
};

/**
 * Creates a Buyer PO in a transaction and initializes stage balances.
 */
const createBuyerPO = async ({ buyerId, buyerPoNo, poDate, deliveryDate, paymentTerms, tolerancePercent, instructions, lines, actorId, idempotencyKey }) => {
  const hash = requestHash({ buyerId: String(buyerId), buyerPoNo, poDate, deliveryDate, paymentTerms, tolerancePercent, instructions, lines });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const existing = await BuyerPO.findOne({ create_idempotency_key: idempotencyKey })
        .select('+create_request_hash')
        .session(session);
      if (existing) {
        await session.abortTransaction();
        return replayPO(existing, hash);
      }
    }
    const buyer = await Buyer.findOne({ _id: buyerId, is_deleted: false }).session(session);
    if (!buyer) throw Object.assign(new Error('Buyer not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (!buyerPoNo) throw Object.assign(new Error('Buyer PO number is required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const duplicate = await BuyerPO.findOne({ buyer_id: buyerId, buyer_po_no: buyerPoNo }).session(session);
    if (duplicate) throw Object.assign(new Error('Duplicate Buyer PO number'), { statusCode: 409, code: 'CONFLICT' });
    const recomputed = recomputeLines(lines);
    const articleIds = recomputed.lines.map((line) => line.article_id);
    const articles = await Article.find({ _id: { $in: articleIds }, is_deleted: false }).select('_id').session(session);
    if (articles.length !== new Set(articleIds.map(String)).size) throw Object.assign(new Error('One or more articles are missing'), { statusCode: 404, code: 'NOT_FOUND' });

    const poNumber = await allocateNumber({
      key: `PO/${financialYear(new Date(poDate))}`,
      prefix: `PO/${financialYear(new Date(poDate))}/`,
      width: 4,
      session,
    });
    const [po] = await BuyerPO.create([{
      po_number: poNumber,
      buyer_id: buyerId,
      buyer_po_no: String(buyerPoNo).trim(),
      po_date: toDateOnly(poDate),
      delivery_date: toDateOnly(deliveryDate),
      payment_terms: paymentTerms || '',
      dispatch_tolerance_percent: Number.isFinite(tolerancePercent) ? tolerancePercent : 3,
      buyer_instructions: instructions || '',
      lines: recomputed.lines,
      total_quantity: recomputed.totalQuantity,
      total_value_paise: recomputed.totalValuePaise,
      status: 'DRAFT',
      status_history: [{ status: 'DRAFT', actor_id: actorId }],
      create_idempotency_key: idempotencyKey,
      create_request_hash: hash,
      created_by: actorId,
      updated_by: actorId,
    }], { session });

    for (const line of po.lines) {
      for (const matrix of line.matrix) {
        await StageBalance.create([{
          po_item_id: matrix._id,
          po_id: po._id,
          article_id: line.article_id,
          colour: matrix.colour,
          size: matrix.size,
          ordered: matrix.quantity,
          balance_po: matrix.quantity,
        }], { session });
        if (matrix.quantity > 0) {
          await StageLedger.create([{
            po_item_id: matrix._id,
            po_id: po._id,
            stage: 'PO_ORDERED',
            quantity: matrix.quantity,
            reason: 'Buyer PO created',
            created_by: actorId,
          }], { session });
        }
      }
    }
    await recordAudit({ actor: actorId, module: 'factory', action: 'PO_CREATED', entity: 'FacBuyerPO', entityId: po._id, before: null, after: po.toObject(), session });
    await session.commitTransaction();
    return po;
  } catch (error) {
    await session.abortTransaction();
    if (error.code === 11000 && idempotencyKey) {
      const existing = await BuyerPO.findOne({ create_idempotency_key: idempotencyKey }).select('+create_request_hash');
      if (existing) return replayPO(existing, hash);
    }
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Confirms a Buyer PO through an immutable Management-approved transition.
 */
const confirmBuyerPO = async ({ poId, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    assertTransition('FacBuyerPO', po.status, 'CONFIRMED', actorId, PO_TRANSITIONS);
    const before = po.toObject();
    po.status = 'CONFIRMED';
    po.updated_by = actorId;
    po.status_history.push({ status: 'CONFIRMED', actor_id: actorId });
    await po.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'PO_CONFIRMED', entity: 'FacBuyerPO', entityId: po._id, before, after: po.toObject(), session });
    await session.commitTransaction();
    return po;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Creates an immutable PO revision and refuses quantity below already cut quantity.
 */
const amendBuyerPO = async ({ poId, lines, reason, actorId, idempotencyKey, expectedVersion, draftOnly = false }) => {
  if (!String(reason || '').trim()) throw Object.assign(new Error('Amendment reason is required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const hash = requestHash({ poId: String(poId), lines, reason: String(reason).trim() });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (idempotencyKey) {
      const prior = await BuyerPO.findOne({ 'revisions.idempotency_key': idempotencyKey }).session(session);
      if (prior) {
        const revision = prior.revisions.find((entry) => entry.idempotency_key === idempotencyKey);
        if (String(prior._id) !== String(poId) || revision?.request_hash !== hash) {
          throw conflict('Idempotency key was already used with a different PO amendment', 'IDEMPOTENCY_CONFLICT');
        }
        await session.abortTransaction();
        prior.$locals.replayed = true;
        return prior;
      }
    }
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (draftOnly && po.status !== 'DRAFT') {
      throw Object.assign(new Error('Only draft POs can be edited by merchandising.'), { statusCode: 409, code: 'CONFLICT' });
    }
    if (expectedVersion !== undefined && po.__v !== Number(expectedVersion)) {
      throw Object.assign(new Error('This PO changed in another session. Reload the latest version before amending.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    }
    if (['CANCELLED', 'COMPLETED', 'CLOSED'].includes(po.status)) throw Object.assign(new Error(`Cannot amend ${po.status} PO`), { statusCode: 409, code: 'CONFLICT' });
    const recomputed = recomputeLines(lines);
    await syncStageBalancesForAmendment({ po, lines: recomputed.lines, actorId, session });
    const before = po.toObject();
    po.revisions.push({
      revision: po.revisions.length + 1,
      snapshot: before,
      reason: reason.trim(),
      actor_id: actorId,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey, request_hash: hash } : {}),
    });
    po.lines = recomputed.lines;
    po.total_quantity = recomputed.totalQuantity;
    po.total_value_paise = recomputed.totalValuePaise;
    po.updated_by = actorId;
    await po.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'PO_AMENDED', entity: 'FacBuyerPO', entityId: po._id, before, after: po.toObject(), reason, session });
    await session.commitTransaction();
    return po;
  } catch (error) {
    await session.abortTransaction();
    if (error.code === 11000 && idempotencyKey) {
      const prior = await BuyerPO.findOne({ 'revisions.idempotency_key': idempotencyKey });
      if (prior) {
        const revision = prior.revisions.find((entry) => entry.idempotency_key === idempotencyKey);
        if (String(prior._id) !== String(poId) || revision?.request_hash !== hash) {
          throw conflict('Idempotency key was already used with a different PO amendment', 'IDEMPOTENCY_CONFLICT');
        }
        prior.$locals.replayed = true;
        return prior;
      }
    }
    throw error;
  } finally {
    session.endSession();
  }
};

const listBuyerPOs = async ({ page = 1, limit = 20, search = '', status = '', buyer_id = '' } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const filter = {};
  if (status) filter.status = status;
  if (buyer_id && mongoose.isValidObjectId(buyer_id)) filter.buyer_id = buyer_id;
  if (String(search).trim()) {
    const pattern = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const buyers = await Buyer.find({ is_deleted: false, $or: [{ code: pattern }, { name: pattern }] }).select('_id').lean();
    filter.$or = [
      { po_number: pattern },
      { buyer_po_no: pattern },
      { buyer_id: { $in: buyers.map((buyer) => buyer._id) } },
    ];
  }
  const [items, total] = await Promise.all([
    BuyerPO.find(filter)
      .populate('buyer_id', 'code name')
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    BuyerPO.countDocuments(filter),
  ]);
  return { items, total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) };
};

const syncStageBalancesForAmendment = async ({ po, lines, actorId, session }) => {
  const keyOf = (articleId, colour, size) => `${articleId}:${colour}:${size}`;
  const oldByKey = new Map();
  for (const line of po.lines) {
    for (const matrix of line.matrix) {
      const key = keyOf(line.article_id, matrix.colour, matrix.size);
      oldByKey.set(key, [...(oldByKey.get(key) || []), { articleId: line.article_id, matrix }]);
    }
  }
  const balances = await StageBalance.find({ po_id: po._id }).session(session).lean();
  const balanceByItem = new Map(balances.map((balance) => [String(balance.po_item_id), balance]));
  const matched = new Set();
  const ledgerRows = [];
  const updateBalance = async ({ balance, itemId, articleId, colour, size, quantity, previousQuantity }) => {
    const delta = quantity - previousQuantity;
    if (balance && quantity < balance.cut_ok) {
      throw Object.assign(new Error(`At least ${balance.cut_ok} pcs have already been cut; requested ${quantity}.`), {
        statusCode: 409,
        code: 'CONFLICT',
        eligible: balance.cut_ok,
        requested: quantity,
      });
    }
    if (balance) {
      const updated = await StageBalance.findOneAndUpdate(
        {
          _id: balance._id,
          ordered: balance.ordered,
          cut_ok: { $lte: quantity },
          $expr: { $gte: [{ $add: ['$balance_po', delta] }, 0] },
        },
        { $set: { ordered: quantity }, $inc: { balance_po: delta } },
        { new: true, session },
      );
      if (!updated) throw Object.assign(new Error('PO stage balance changed concurrently. Reload the latest version.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    } else {
      await StageBalance.create([{
        po_item_id: itemId,
        po_id: po._id,
        article_id: articleId,
        colour,
        size,
        ordered: quantity,
        balance_po: quantity,
      }], { session });
    }
    if (delta !== 0) {
      ledgerRows.push({
        po_item_id: itemId,
        po_id: po._id,
        stage: 'PO_AMENDMENT',
        quantity: delta,
        reason: 'Buyer PO quantity revised',
        created_by: actorId,
      });
    }
  };

  for (const line of lines) {
    for (const matrix of line.matrix) {
      const key = keyOf(line.article_id, matrix.colour, matrix.size);
      const previous = oldByKey.get(key)?.shift();
      if (previous) {
        matrix._id = previous.matrix._id;
        const itemId = String(previous.matrix._id);
        const balance = balanceByItem.get(itemId);
        matched.add(itemId);
        await updateBalance({
          balance,
          itemId: previous.matrix._id,
          articleId: line.article_id,
          colour: matrix.colour,
          size: matrix.size,
          quantity: matrix.quantity,
          previousQuantity: balance?.ordered ?? previous.matrix.quantity,
        });
      } else {
        const itemId = new mongoose.Types.ObjectId();
        matrix._id = itemId;
        await updateBalance({
          balance: null,
          itemId,
          articleId: line.article_id,
          colour: matrix.colour,
          size: matrix.size,
          quantity: matrix.quantity,
          previousQuantity: 0,
        });
      }
    }
  }

  for (const [itemId, balance] of balanceByItem) {
    if (matched.has(itemId)) continue;
    const counters = ['cut_ok', 'stitch_issued', 'stitch_ok', 'stitch_rej', 'stitch_pending', 'finish_received', 'finish_pass', 'finish_rej', 'finish_pending', 'qc_pass', 'qc_rej', 'qc_rework', 'qc_pending', 'packed', 'dispatched'];
    const activity = counters.find((counter) => balance[counter] > 0);
    if (activity) {
      throw Object.assign(new Error(`Cannot remove a PO matrix line after ${activity} activity; ${balance.cut_ok} pcs have already been cut.`), {
        statusCode: 409,
        code: 'CONFLICT',
        eligible: balance.cut_ok,
        requested: 0,
      });
    }
    const updated = await StageBalance.findOneAndUpdate(
      { _id: balance._id, ordered: balance.ordered, balance_po: balance.balance_po },
      { $set: { ordered: 0, balance_po: 0 } },
      { session },
    );
    if (!updated) throw Object.assign(new Error('PO stage balance changed concurrently. Reload the latest version.'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    if (balance.ordered > 0) {
      ledgerRows.push({
        po_item_id: balance.po_item_id,
        po_id: po._id,
        stage: 'PO_AMENDMENT',
        quantity: -balance.ordered,
        reason: 'Buyer PO matrix line removed',
        created_by: actorId,
      });
    }
  }
  if (ledgerRows.length) await StageLedger.create(ledgerRows, { session });
};

const transitionBuyerPO = async ({ poId, status, actorId, reason, overrideReason = '', canOverride = false }) => {
  const normalizedReason = String(reason || '').trim();
  if (!normalizedReason) throw Object.assign(new Error('A reason is required for this PO status change'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const targetStatus = status === 'RESUME' ? (po.hold_status || 'DRAFT') : status;
    if (targetStatus === 'CANCELLED') {
      const cutStage = await StageBalance.findOne({ po_id: po._id, cut_ok: { $gt: 0 } }).session(session).lean();
      if (cutStage) {
        const totalCut = await StageBalance.aggregate([
          { $match: { po_id: po._id } },
          { $group: { _id: null, quantity: { $sum: '$cut_ok' } } },
        ]).session(session);
        const cutQuantity = totalCut[0]?.quantity || 0;
        if (!canOverride) {
          throw Object.assign(new Error('Management permission is required to cancel a PO after cutting.'), { statusCode: 403, code: 'FORBIDDEN' });
        }
        if (!String(overrideReason || '').trim()) {
          throw Object.assign(
            new Error(`PO has ${cutQuantity} pcs already cut; cancellation requires a management override reason.`),
            { statusCode: 409, code: 'CANCEL_AFTER_CUTTING_REQUIRES_OVERRIDE', details: { cut_quantity: cutQuantity } },
          );
        }
      }
    }
    assertTransition('FacBuyerPO', po.status, targetStatus, actorId, PO_TRANSITIONS);
    const before = po.toObject();
    if (targetStatus === 'ON_HOLD') po.hold_status = po.status;
    if (status === 'RESUME' || targetStatus !== 'ON_HOLD') po.hold_status = null;
    po.status = targetStatus;
    po.updated_by = actorId;
    po.status_history.push({ status: targetStatus, actor_id: actorId, reason: normalizedReason });
    await po.save({ session });
    const action = targetStatus === 'CANCELLED' ? 'PO_CANCELLED' : targetStatus === 'ON_HOLD' ? 'PO_HELD' : status === 'RESUME' ? 'PO_RESUMED' : 'PO_STATUS_UPDATED';
    const auditReason = targetStatus === 'CANCELLED' && overrideReason
      ? `${normalizedReason} | Override: ${String(overrideReason).trim()}`
      : normalizedReason;
    await recordAudit({
      actor: actorId,
      module: 'factory',
      action,
      entity: 'FacBuyerPO',
      entityId: po._id,
      before,
      after: po.toObject(),
      reason: auditReason,
      session,
    });
    await session.commitTransaction();
    return po;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
};

const getPOTracking = async (poId) => {
  const po = await BuyerPO.findById(poId).populate('buyer_id', 'code name gstin').populate('lines.article_id', 'article_no description hsn category unit').lean();
  if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const [stages, history, ledger] = await Promise.all([
    StageBalance.find({ po_id: poId }).sort({ article_id: 1, colour: 1, size: 1 }).lean(),
    AuditLog.find({ module: 'factory', entity: 'FacBuyerPO', entityId: poId }).sort({ createdAt: -1 }).limit(100).lean(),
    StageLedger.find({ po_id: poId }).sort({ createdAt: 1 }).lean(),
  ]);
  const actuals = {};
  for (const entry of ledger) {
    const milestone = ({
      CUT_OK: 'cutting',
      STITCH_OK: 'stitching',
      FINISH_RECEIVED: 'finishing',
      QC_PASS: 'quality',
      PACKED: 'packing',
      DISPATCHED: 'dispatch',
    })[entry.stage];
    if (milestone && !actuals[milestone]) actuals[milestone] = entry.createdAt;
  }
  return { po, stages, history, actuals };
};

module.exports = {
  recomputeLines,
  createBuyerPO,
  confirmBuyerPO,
  amendBuyerPO,
  getPOTracking,
  listBuyerPOs,
  transitionBuyerPO,
};
