const mongoose = require('mongoose');
const CpOrderRequest = require('../models/OrderRequest');
const CpUser = require('../models/Customer');
const WarehouseCustomer = require('../../../models/Customer');
const Variant = require('../../../models/Variant');
const WhSetting = require('../../warehouse/models/Setting');
const { allocateNumber } = require('../../shared/counters/allocate');
const { financialYear } = require('../../shared/dates');
const { createOrder } = require('../../../services/orderService');
const { recordAudit } = require('../../shared/audit/auditService');

const submitRequest = async ({ customerId, lines, idempotencyKey, ip }) => {
  if (!Array.isArray(lines) || !lines.length || lines.length > 100) throw Object.assign(new Error('Customer request needs 1-100 lines'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const maxSetting = await WhSetting.findOne({ key: 'max_line_qty' }).lean();
  const maxLine = maxSetting?.value || 1000;
  const seen = new Set();
  for (const line of lines) {
    if (!mongoose.isValidObjectId(line.variant_id) || !Number.isSafeInteger(line.requested_qty) || line.requested_qty < 1 || line.requested_qty > maxLine) throw Object.assign(new Error('Invalid customer order line'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    if (seen.has(String(line.variant_id))) throw Object.assign(new Error('Duplicate variant in customer request'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    seen.add(String(line.variant_id));
  }
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const existingKey = idempotencyKey
      ? await CpOrderRequest.findOne({ 'status_history.idempotency_key': idempotencyKey }).session(session)
      : null;
    if (existingKey) {
      await session.commitTransaction();
      return existingKey;
    }
    const requestNo = await allocateNumber({ key: `CO/${financialYear(new Date())}`, prefix: `CO/${financialYear(new Date())}/`, width: 4, session });
    const [request] = await CpOrderRequest.create([{
      request_no: requestNo,
      customer_id: customerId,
      lines: lines.map((line) => ({ variant_id: line.variant_id, requested_qty: line.requested_qty, confirmed_qty: 0 })),
      status: 'SUBMITTED',
      status_history: [{ status: 'SUBMITTED', reason: 'Customer submitted request', idempotency_key: idempotencyKey || null }],
    }], { session });
    await recordAudit({ actor: customerId, module: 'customer', action: 'CP_REQUEST_SUBMITTED', entity: 'CpOrderRequest', entityId: request._id, session });
    await session.commitTransaction();
    return request;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const cancelRequest = async ({ requestId, customerId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const request = await CpOrderRequest.findOne({ _id: requestId, customer_id: customerId }).session(session);
    if (!request) throw Object.assign(new Error('Order request not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(request.status)) throw Object.assign(new Error('Customer can no longer cancel this request'), { statusCode: 409, code: 'CONFLICT' });
    request.status = 'CANCELLED';
    request.status_history.push({ status: 'CANCELLED', actor_id: customerId, reason: 'Cancelled by customer' });
    await request.save({ session });
    await recordAudit({ actor: customerId, module: 'customer', action: 'CP_REQUEST_CANCELLED', entity: 'CpOrderRequest', entityId: request._id, session });
    await session.commitTransaction();
    return request;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

const confirmRequest = async ({ requestId, confirmedLines, actor, reason = '' }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const request = await CpOrderRequest.findById(requestId).session(session);
    if (!request) throw Object.assign(new Error('Order request not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const customer = await CpUser.findById(request.customer_id).session(session);
    if (!customer) throw Object.assign(new Error('Customer not found'), { statusCode: 404, code: 'NOT_FOUND' });
    if (actor.role !== 'admin' && String(customer.account_owner_salesman_id) !== String(actor._id)) throw Object.assign(new Error('Not the account owner'), { statusCode: 403, code: 'FORBIDDEN' });

    const confirmed = [];
    for (const line of confirmedLines || []) {
      const original = request.lines.find((entry) => String(entry.variant_id) === String(line.variant_id));
      if (!original) throw Object.assign(new Error('Confirmed line is not in customer request'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      if (!Number.isSafeInteger(line.confirmed_qty) || line.confirmed_qty < 0 || line.confirmed_qty > original.requested_qty) throw Object.assign(new Error('Confirmed quantity is invalid'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      const variant = await Variant.findById(original.variant_id).session(session);
      if (!variant) throw Object.assign(new Error('Variant not found'), { statusCode: 404, code: 'NOT_FOUND' });
      const available = Math.max(0, variant.stock - variant.reserved_stock);
      if (line.confirmed_qty > available) throw Object.assign(new Error('Confirmed quantity exceeds available stock'), { statusCode: 409, code: 'CONFIRMED_QTY_EXCEEDS_AVAILABLE' });
      original.confirmed_qty = line.confirmed_qty;
      if (line.confirmed_qty) confirmed.push({ variantId: original.variant_id, qty: line.confirmed_qty });
    }
    if (!confirmed.length) {
      request.status = 'CANCELLED';
      request.rejection_reason = reason || 'No quantity confirmed';
      request.status_history.push({ status: 'CANCELLED', actor_id: actor._id, reason: request.rejection_reason });
      await request.save({ session });
    } else {
      let warehouseCustomer = customer.warehouse_customer_id
        ? await WarehouseCustomer.findById(customer.warehouse_customer_id).session(session)
        : null;
      if (!warehouseCustomer) {
        [warehouseCustomer] = await WarehouseCustomer.create([{ name: customer.company_name, phone: customer.mobile, address: customer.billing_address, gst: customer.gst || undefined, created_by: actor._id }], { session });
        customer.warehouse_customer_id = warehouseCustomer._id;
        await customer.save({ session });
      }
      const warehouseOrder = await createOrder({
        customerId: warehouseCustomer._id,
        salesmanId: customer.account_owner_salesman_id || actor._id,
        items: confirmed,
        notes: `Customer request ${request.request_no}`,
        externalSession: session,
      });
      request.linked_warehouse_order_id = warehouseOrder._id;
      const requestedQty = request.lines.reduce((sum, line) => sum + line.requested_qty, 0);
      const confirmedQty = request.lines.reduce((sum, line) => sum + line.confirmed_qty, 0);
      request.status = confirmedQty >= requestedQty ? 'CONFIRMED' : 'PARTIALLY_DISPATCHED';
      request.status_history.push({ status: request.status, actor_id: actor._id, reason });
      await request.save({ session });
    }
    await recordAudit({ actor: actor._id, module: 'customer', action: 'CP_REQUEST_CONFIRMED', entity: 'CpOrderRequest', entityId: request._id, session });
    await session.commitTransaction();
    return request;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally { session.endSession(); }
};

module.exports = { submitRequest, cancelRequest, confirmRequest };
