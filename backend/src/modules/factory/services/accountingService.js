const mongoose = require('mongoose');
const { SupplierBill, Invoice, CreditDebitNote, PaymentReceipt, CostSnapshot } = require('../models/Accounting');
const { allocateNumber } = require('../../shared/counters/allocate');
const { addPaise } = require('../../shared/money');
const { recordAudit } = require('../../shared/audit/auditService');
const { financialYear } = require('../../shared/dates');

const postSupplierBill = async ({ billNo, supplierId, poId, inwardId, receivedQuantityBase, billedQuantityBase, ratePerUnitPaise, taxPaise, dueDate, actorId, retryCount = 0 }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (![receivedQuantityBase, billedQuantityBase, ratePerUnitPaise, taxPaise].every(Number.isSafeInteger)) throw Object.assign(new Error('Accounting values must be integer paise/base units'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const subtotal = billedQuantityBase * ratePerUnitPaise;
    const total = addPaise(subtotal, taxPaise);
    const bill = await SupplierBill.create([{
      bill_no: billNo,
      supplier_id: supplierId,
      po_id: poId || null,
      inward_id: inwardId || null,
      received_quantity_base: receivedQuantityBase,
      billed_quantity_base: billedQuantityBase,
      rate_per_unit_paise: ratePerUnitPaise,
      subtotal_paise: subtotal,
      tax_paise: taxPaise,
      total_paise: total,
      paid_paise: 0,
      outstanding_paise: total,
      due_date: dueDate,
      status: 'POSTED',
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'SUPPLIER_BILL_POSTED', entity: 'FacSupplierBill', entityId: bill[0]._id, session });
    await session.commitTransaction();
    return bill[0];
  } catch (error) {
    await session.abortTransaction();
    if (retryCount < 20 && (error.code === 24 || error.code === 112 || /lock|catalog/i.test(error.message || ''))) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return postSupplierBill({ billNo, supplierId, poId, inwardId, receivedQuantityBase, billedQuantityBase, ratePerUnitPaise, taxPaise, dueDate, actorId, retryCount: retryCount + 1 });
    }
    throw error;
  } finally { session.endSession(); }
};

const postBuyerInvoice = async ({ dispatchId, poId, buyerId, placeOfSupply, hsnSplits, dueDate, actorId, retryCount = 0 }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!Array.isArray(hsnSplits) || !hsnSplits.length) throw Object.assign(new Error('HSN splits are required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    let subtotal = 0;
    let gst = 0;
    const normalized = hsnSplits.map((split) => {
      if (!Number.isSafeInteger(split.quantity) || !Number.isSafeInteger(split.rate_per_piece_paise) || !Number.isSafeInteger(split.gst_paise)) throw Object.assign(new Error('Invoice quantities and paise must be integers'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      const taxable = split.quantity * split.rate_per_piece_paise;
      subtotal = addPaise(subtotal, taxable);
      gst = addPaise(gst, split.gst_paise);
      return { hsn: split.hsn, quantity: split.quantity, rate_per_piece_paise: split.rate_per_piece_paise, taxable_paise: taxable, gst_paise: split.gst_paise };
    });
    const total = addPaise(subtotal, gst);
    const invoiceNo = await allocateNumber({ key: `INV/${financialYear(new Date())}`, prefix: `INV/${financialYear(new Date())}/`, width: 4, session });
    if (invoiceNo.length > 16) throw Object.assign(new Error('Invoice number exceeds 16 characters'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const [invoice] = await Invoice.create([{
      invoice_no: invoiceNo,
      dispatch_id: dispatchId,
      po_id: poId,
      buyer_id: buyerId,
      place_of_supply: placeOfSupply,
      hsn_splits: normalized,
      subtotal_paise: subtotal,
      gst_paise: gst,
      total_paise: total,
      paid_paise: 0,
      outstanding_paise: total,
      due_date: dueDate,
      status: 'POSTED',
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'BUYER_INVOICE_POSTED', entity: 'FacInvoice', entityId: invoice._id, session });
    await session.commitTransaction();
    return invoice;
  } catch (error) {
    await session.abortTransaction();
    if (retryCount < 20 && (error.code === 24 || error.code === 112 || /lock|catalog/i.test(error.message || ''))) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return postBuyerInvoice({ dispatchId, poId, buyerId, placeOfSupply, hsnSplits, dueDate, actorId, retryCount: retryCount + 1 });
    }
    throw error;
  } finally { session.endSession(); }
};

const postPaymentOrReceipt = async ({ type, partyId, mode, reference, date, amountPaise, allocations, actorId, retryCount = 0 }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 1) throw Object.assign(new Error('Amount must be positive integer paise'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    if (!Array.isArray(allocations) || !allocations.length) throw Object.assign(new Error('Allocations are required'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    let allocated = 0;
    for (const allocation of allocations) {
      if (!Number.isSafeInteger(allocation.amount_paise) || allocation.amount_paise < 1) throw Object.assign(new Error('Allocation must be positive integer paise'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      allocated += allocation.amount_paise;
      const Model = allocation.document_type === 'SUPPLIER_BILL' ? SupplierBill : Invoice;
      const document = await Model.findById(allocation.document_id).session(session);
      if (!document) throw Object.assign(new Error('Allocated document not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (allocation.amount_paise > document.outstanding_paise) throw Object.assign(new Error('Payment allocation exceeds outstanding'), { statusCode: 409, code: 'PAYMENT_EXCEEDS_OUTSTANDING' });
      document.paid_paise += allocation.amount_paise;
      document.outstanding_paise -= allocation.amount_paise;
      document.status = document.outstanding_paise === 0 ? 'PAID' : 'PARTIALLY_PAID';
      await document.save({ session });
    }
    if (allocated !== amountPaise) throw Object.assign(new Error('Payment amount must equal allocations'), { statusCode: 400, code: 'PAYMENT_ALLOCATION_MISMATCH' });
    const [entry] = await PaymentReceipt.create([{ type, party_id: partyId, mode, reference, date, amount_paise: amountPaise, allocations, posted: true, created_by: actorId }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: type === 'PAYMENT' ? 'SUPPLIER_PAYMENT_POSTED' : 'BUYER_RECEIPT_POSTED', entity: 'FacPaymentReceipt', entityId: entry._id, qtyDelta: amountPaise, session });
    await session.commitTransaction();
    return entry;
  } catch (error) {
    await session.abortTransaction();
    if (retryCount < 20 && (error.code === 24 || error.code === 112 || /lock|catalog/i.test(error.message || ''))) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return postPaymentOrReceipt({ type, partyId, mode, reference, date, amountPaise, allocations, actorId, retryCount: retryCount + 1 });
    }
    throw error;
  } finally { session.endSession(); }
};

const createCostSnapshot = async ({ poId, articleId, fabricPaise, accessoriesPaise, stitchingPaise, overheadPaise, poRatePaise, bomVariancePaise, actorId, retryCount = 0 }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const values = [fabricPaise, accessoriesPaise, stitchingPaise, overheadPaise, poRatePaise];
    if (!values.every(Number.isSafeInteger)) throw Object.assign(new Error('Cost values must be integer paise'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    const total = addPaise(...values.slice(0, 4));
    const margin = poRatePaise - total;
    const [snapshot] = await CostSnapshot.create([{ po_id: poId, article_id: articleId, components: { fabric_paise: fabricPaise, accessories_paise: accessoriesPaise, stitching_paise: stitchingPaise, overhead_paise: overheadPaise }, total_cost_paise: total, po_rate_paise: poRatePaise, margin_paise: margin, bom_variance_paise: bomVariancePaise, frozen: true, created_by: actorId }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'COST_SNAPSHOT_FROZEN', entity: 'FacCostSnapshot', entityId: snapshot._id, qtyDelta: total, session });
    await session.commitTransaction();
    return snapshot;
  } catch (error) {
    await session.abortTransaction();
    if (retryCount < 20 && (error.code === 24 || error.code === 112 || /lock|catalog/i.test(error.message || ''))) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return createCostSnapshot({ poId, articleId, fabricPaise, accessoriesPaise, stitchingPaise, overheadPaise, poRatePaise, bomVariancePaise, actorId, retryCount: retryCount + 1 });
    }
    throw error;
  } finally { session.endSession(); }
};

module.exports = { postSupplierBill, postBuyerInvoice, postPaymentOrReceipt, createCostSnapshot };
