const mongoose = require('mongoose');
const GRN = require('../models/GRN');
const Variant = require('../../../models/Variant');
const { adjustStock } = require('../../../services/stockService');
const { allocateNumber } = require('../../shared/counters/allocate');
const { recordAudit } = require('../../shared/audit/auditService');
const { financialYear } = require('../../shared/dates');

const createGRN = async ({ challanNo, dispatchId, lines, actorId }) => {
  if (!String(challanNo || '').trim()) throw Object.assign(new Error('Challan number is required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  if (!Array.isArray(lines) || !lines.length) throw Object.assign(new Error('GRN lines are required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const grnNo = await allocateNumber({ key: `GRN/${financialYear(new Date())}`, prefix: `GRN/${financialYear(new Date())}/`, width: 4, session });
    const [grn] = await GRN.create([{ grn_no: grnNo, challan_no: challanNo, dispatch_id: dispatchId || null, status: 'DRAFT', lines, created_by: actorId }], { session });
    await recordAudit({ actor: actorId, module: 'warehouse', action: 'WH_GRN_CREATED', entity: 'WhGRN', entityId: grn._id, session });
    await session.commitTransaction();
    return grn;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const submitGRN = async ({ grnId, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const grn = await GRN.findById(grnId).session(session);
    if (!grn) throw Object.assign(new Error('GRN not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (grn.status !== 'DRAFT') throw Object.assign(new Error('Only draft GRNs can be submitted'), { statusCode: 409, code: 'CONFLICT' });
    grn.status = 'SUBMITTED';
    grn.submitted_at = new Date();
    grn.updated_by = actorId;
    await grn.save({ session });
    await recordAudit({ actor: actorId, module: 'warehouse', action: 'WH_GRN_SUBMITTED', entity: 'WhGRN', entityId: grn._id, session });
    await session.commitTransaction();
    return grn;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const postGRNToStock = async ({ grnId, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const grn = await GRN.findById(grnId).session(session);
    if (!grn) throw Object.assign(new Error('GRN not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (grn.status !== 'SUBMITTED') throw Object.assign(new Error('Only submitted GRNs can be posted'), { statusCode: 409, code: 'CONFLICT' });
    for (const line of grn.lines) {
      if (!line.variant_id) throw Object.assign(new Error('GRN line is not mapped to a Warehouse variant'), { statusCode: 409, code: 'WH_GRN_UNMAPPED_ITEM' });
      const acceptable = line.received_qty - line.damaged_qty;
      if (!Number.isSafeInteger(acceptable) || acceptable < 0) throw Object.assign(new Error('GRN received/damaged quantities are invalid'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      const variant = await Variant.findById(line.variant_id).session(session);
      if (!variant) throw Object.assign(new Error('Mapped variant not found'), { statusCode: 404, code: 'NOT_FOUND' });
      await adjustStock(line.variant_id, variant.stock + acceptable, `Warehouse GRN ${grn.grn_no}`, actorId, session);
    }
    grn.status = 'POSTED';
    grn.posted_at = new Date();
    grn.updated_by = actorId;
    await grn.save({ session });
    await recordAudit({ actor: actorId, module: 'warehouse', action: 'WH_GRN_POSTED', entity: 'WhGRN', entityId: grn._id, session });
    await session.commitTransaction();
    return grn;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

module.exports = { createGRN, submitGRN, postGRNToStock };
