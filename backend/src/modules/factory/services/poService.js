const mongoose = require('mongoose');
const BuyerPO = require('../models/BuyerPO');
const Buyer = require('../models/Buyer');
const Article = require('../models/Article');
const StageBalance = require('../models/StageBalance');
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
const createBuyerPO = async ({ buyerId, buyerPoNo, poDate, deliveryDate, paymentTerms, tolerancePercent, instructions, lines, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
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
      }
    }
    await recordAudit({ actor: actorId, module: 'factory', action: 'PO_CREATED', entity: 'FacBuyerPO', entityId: po._id, before: null, after: po.toObject(), session });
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
const amendBuyerPO = async ({ poId, lines, reason, actorId }) => {
  if (!String(reason || '').trim()) throw Object.assign(new Error('Amendment reason is required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (['CANCELLED', 'COMPLETED', 'CLOSED'].includes(po.status)) throw Object.assign(new Error(`Cannot amend ${po.status} PO`), { statusCode: 409, code: 'CONFLICT' });
    const recomputed = recomputeLines(lines);
    for (const line of recomputed.lines) {
      const current = po.lines.find((entry) => String(entry.article_id) === String(line.article_id));
      if (!current) continue;
      for (const matrix of line.matrix) {
        const currentMatrix = current.matrix.find((entry) => entry.colour === matrix.colour && entry.size === matrix.size);
        if (currentMatrix) {
          const balance = await StageBalance.findOne({ po_item_id: currentMatrix._id, po_id: po._id }).session(session);
          if (balance && matrix.quantity < balance.cut_ok) {
            throw Object.assign(new Error('Amendment cannot reduce quantity below quantity already cut'), { statusCode: 409, code: 'CONFLICT' });
          }
        }
      }
    }
    const before = po.toObject();
    po.revisions.push({
      revision: po.revisions.length + 1,
      snapshot: before,
      reason: reason.trim(),
      actor_id: actorId,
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
    throw error;
  } finally {
    session.endSession();
  }
};

const getPOTracking = async (poId) => {
  const po = await BuyerPO.findById(poId).lean();
  if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const stages = await StageBalance.find({ po_id: poId }).lean();
  return { po, stages };
};

module.exports = { recomputeLines, createBuyerPO, confirmBuyerPO, amendBuyerPO, getPOTracking };
