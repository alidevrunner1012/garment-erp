const mongoose = require('mongoose');
const JobWork = require('../models/JobWork');
const FinishingRecord = require('../models/FinishingRecord');
const QCRecord = require('../models/QCRecord');
const Carton = require('../models/Carton');
const Dispatch = require('../models/Dispatch');
const StageBalance = require('../models/StageBalance');
const StageLedger = require('../models/StageLedger');
const BuyerPO = require('../models/BuyerPO');
const Buyer = require('../models/Buyer');
const { allocateNumber } = require('../../shared/counters/allocate');
const { financialYear } = require('../../shared/dates');
const { recordAudit } = require('../../shared/audit/auditService');

const issueJobWork = async ({ challanNo, contractorId, poId, bundleIds, issuedQuantity, ratePaise, expectedReturnDate, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!Number.isSafeInteger(issuedQuantity) || issuedQuantity < 1) throw Object.assign(new Error('Issued quantity must be positive'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const [challan] = await JobWork.create([{
      challan_no: challanNo,
      contractor_id: contractorId,
      po_id: poId,
      bundle_ids: bundleIds || [],
      issued_quantity: issuedQuantity,
      pending_quantity: issuedQuantity,
      rate_per_piece_paise: ratePaise || 0,
      expected_return_date: expectedReturnDate || null,
      created_by: actorId,
    }], { session });
    await session.commitTransaction();
    return challan;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const receiveJobWork = async ({ challanId, poItemId, okQuantity, rejectedQuantity, approvedShortQuantity = 0, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const challan = await JobWork.findById(challanId).session(session);
    if (!challan) throw Object.assign(new Error('Job challan not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (![okQuantity, rejectedQuantity, approvedShortQuantity].every(Number.isSafeInteger)) throw Object.assign(new Error('Job quantities must be integers'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const received = okQuantity + rejectedQuantity + approvedShortQuantity;
    if (received > challan.pending_quantity) throw Object.assign(new Error('Receipt exceeds issued pending quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    challan.ok_quantity += okQuantity;
    challan.rejected_quantity += rejectedQuantity;
    challan.approved_short_quantity += approvedShortQuantity;
    challan.pending_quantity = challan.issued_quantity - challan.ok_quantity - challan.rejected_quantity - challan.approved_short_quantity;
    challan.status = challan.pending_quantity ? 'PARTIAL_RECEIPT' : 'COMPLETED';
    await challan.save({ session });

    if (okQuantity) {
      const balance = await StageBalance.findOne({ po_item_id: poItemId, po_id: challan.po_id }).session(session);
      if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (balance.stitch_ok + okQuantity > balance.stitch_issued) throw Object.assign(new Error('Stitch output exceeds issued quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
      balance.stitch_ok += okQuantity;
      await balance.save({ session });
      await StageLedger.create([{ po_item_id: poItemId, po_id: challan.po_id, stage: 'STITCH_OK', quantity: okQuantity, challan_id: challan._id, created_by: actorId }], { session });
    }
    await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_STITCH_OK', entity: 'FacJobChallan', entityId: challan._id, qtyDelta: okQuantity, session });
    await session.commitTransaction();
    return challan;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const receiveFinishing = async ({ poId, poItemId, receivedQuantity, passedQuantity = 0, rejectedQuantity = 0, checkpoints = {}, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const balance = await StageBalance.findOne({ po_item_id: poItemId, po_id: poId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (balance.finish_received + receivedQuantity > balance.stitch_ok) throw Object.assign(new Error('Finishing exceeds stitched OK quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    balance.finish_received += receivedQuantity;
    balance.finish_pass += passedQuantity;
    balance.finish_rej += rejectedQuantity;
    balance.finish_pending = Math.max(0, balance.finish_received - balance.finish_pass - balance.finish_rej);
    await balance.save({ session });
    const [record] = await FinishingRecord.create([{ po_id: poId, po_item_id: poItemId, received_quantity: receivedQuantity, passed_quantity: passedQuantity, rejected_quantity: rejectedQuantity, pending_quantity: balance.finish_pending, checkpoints, created_by: actorId }], { session });
    await StageLedger.create([{ po_item_id: poItemId, po_id: poId, stage: 'FINISH_RECEIVED', quantity: receivedQuantity, created_by: actorId }], { session });
    await session.commitTransaction();
    return record;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const recordQC = async ({ poId, poItemId, decision, quantity, defects = [], reworkQuantity = 0, inspectionDate, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const balance = await StageBalance.findOne({ po_item_id: poItemId, po_id: poId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (decision === 'PASS') {
      if (balance.qc_pass + quantity > balance.finish_pass) throw Object.assign(new Error('QC pass exceeds finishing pass quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
      balance.qc_pass += quantity;
      await StageLedger.create([{ po_item_id: poItemId, po_id: poId, stage: 'QC_PASS', quantity, created_by: actorId }], { session });
    } else if (decision === 'REWORK') {
      if (reworkQuantity > quantity) throw Object.assign(new Error('Rework quantity exceeds inspected quantity'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      balance.qc_rework += reworkQuantity;
    } else {
      balance.qc_rej += quantity;
    }
    await balance.save({ session });
    const [record] = await QCRecord.create([{ po_id: poId, po_item_id: poItemId, decision, quantity, defects, rework_quantity: reworkQuantity, inspector_id: actorId, inspection_date: inspectionDate || new Date().toISOString().slice(0, 10), created_by: actorId }], { session });
    await session.commitTransaction();
    return record;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const packCarton = async ({ poId, poItemId, quantity, cartonNumber, actorId, idempotencyKey }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const balance = await StageBalance.findOne({ po_item_id: poItemId, po_id: poId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (balance.packed + quantity > balance.qc_pass) throw Object.assign(new Error('Packing without QC approval'), { statusCode: 409, code: 'PACKING_WITHOUT_QC' });
    balance.packed += quantity;
    await balance.save({ session });
    const [carton] = await Carton.create([{ carton_number: cartonNumber, po_id: poId, po_item_id: poItemId, quantity, status: 'CLOSED', qr_data: cartonNumber, closed_at: new Date(), created_by: actorId }], { session });
    await StageLedger.create([{ po_item_id: poItemId, po_id: poId, stage: 'PACKED', quantity, carton_id: carton._id, idempotency_key: idempotencyKey || null, created_by: actorId }], { session });
    await session.commitTransaction();
    return carton;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const createDispatch = async ({ poId, dispatchType, dispatchDate, cartonIds, invoiceNo = '', ewayBillNo = '', transporter = '', lrNo = '', vehicleNo = '', actorId, idempotencyKey }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (!Array.isArray(cartonIds) || !cartonIds.length) throw Object.assign(new Error('At least one closed carton is required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const cartons = await Carton.find({ _id: { $in: cartonIds }, po_id: poId, status: 'CLOSED' }).session(session);
    if (cartons.length !== cartonIds.length) throw Object.assign(new Error('Dispatch requires only closed cartons'), { statusCode: 409, code: 'DISPATCH_LOOSE_CARTON' });
    const totalQuantity = cartons.reduce((sum, carton) => sum + carton.quantity, 0);
    let dispatchTypeResolved = dispatchType;
    if (!dispatchTypeResolved) {
      const buyer = await Buyer.findById(po.buyer_id).session(session);
      dispatchTypeResolved = buyer?.is_internal ? 'WAREHOUSE_TRANSFER' : 'BUYER';
    }
    for (const carton of cartons) {
      const balance = await StageBalance.findOne({ po_item_id: carton.po_item_id, po_id: poId }).session(session);
      if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (balance.dispatched + carton.quantity > balance.packed) throw Object.assign(new Error('Dispatch exceeds packed quantity'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
      balance.dispatched += carton.quantity;
      balance.balance_po = balance.ordered - balance.dispatched;
      await balance.save({ session });
      await StageLedger.create([{ po_item_id: carton.po_item_id, po_id: poId, stage: 'DISPATCHED', quantity: carton.quantity, carton_id: carton._id, created_by: actorId }], { session });
    }
    const fy = financialYear(new Date(dispatchDate));
    const series = dispatchTypeResolved === 'WAREHOUSE_TRANSFER'
      ? await allocateNumber({ key: `CH/${fy}`, prefix: `CH/${fy}/`, width: 4, session })
      : await allocateNumber({ key: `DP/${fy}`, prefix: `DP/${fy}/`, width: 4, session });
    const challanNo = dispatchTypeResolved === 'WAREHOUSE_TRANSFER' ? series.slice(0, 16) : null;
    const [dispatch] = await Dispatch.create([{
      dispatch_no: dispatchTypeResolved === 'WAREHOUSE_TRANSFER' ? challanNo : series,
      challan_no: challanNo,
      dispatch_type: dispatchTypeResolved,
      buyer_id: po.buyer_id,
      po_id: poId,
      dispatch_date: dispatchDate,
      invoice_no: dispatchTypeResolved === 'WAREHOUSE_TRANSFER' ? '' : invoiceNo,
      eway_bill_no: ewayBillNo,
      transporter,
      lr_no: lrNo,
      vehicle_no: vehicleNo,
      carton_ids: cartonIds,
      total_quantity: totalQuantity,
      created_by: actorId,
    }], { session });
    const dispatchedTotal = await StageBalance.aggregate([{ $match: { po_id: po._id } }, { $group: { _id: null, dispatched: { $sum: '$dispatched' } } }]).session(session);
    po.status = (dispatchedTotal[0]?.dispatched || 0) >= po.total_quantity ? 'COMPLETED' : 'PARTIALLY_DISPATCHED';
    po.updated_by = actorId;
    await po.save({ session });
    await session.commitTransaction();
    return dispatch;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

module.exports = { issueJobWork, receiveJobWork, receiveFinishing, recordQC, packCarton, createDispatch };
