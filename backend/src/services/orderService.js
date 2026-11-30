const mongoose = require('mongoose');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Product = require('../models/Product');
const PickLog = require('../models/PickLog');
const Shortage = require('../models/Shortage');
const OrderEvent = require('../models/OrderEvent');
const StockMovement = require('../models/StockMovement');
const Variant = require('../models/Variant');
const Reconciliation = require('../models/Reconciliation');
const ReconciliationItem = require('../models/ReconciliationItem');
const StockLedger = require('../models/StockLedger');
const User = require('../models/User');
const { reserveAvailableStock } = require('./stockService');

const getReservedQty = (item) => item.reserved_qty ?? Math.max(0, item.ordered_qty - (item.picked_qty || 0));
const serviceError = (message, statusCode, code, lines) => Object.assign(new Error(message), {
  statusCode,
  ...(code ? { code } : {}),
  ...(lines ? { lines } : {}),
});

const mergeOrderItems = (items) => {
  const merged = new Map();
  for (const item of items) {
    if (!item.variantId || !Number.isSafeInteger(item.qty) || item.qty < 1) {
      throw serviceError('Each order line needs a variant and an integer quantity of at least 1', 400, 'INVALID_ORDER_LINE');
    }
    const key = String(item.variantId);
    const current = merged.get(key);
    const qty = (current?.qty || 0) + item.qty;
    if (!Number.isSafeInteger(qty)) throw serviceError('Combined order quantity is too large', 400, 'INVALID_ORDER_LINE');
    merged.set(key, { variantId: item.variantId, qty });
  }
  return [...merged.values()];
};

const backordersEnabled = () => {
  const value = process.env.ALLOW_BACKORDER;
  return value === undefined || /^(true|1|yes)$/i.test(value);
};

const addEvent = async ({ orderId, event, status, actorId, details = {}, session }) => {
  await OrderEvent.create([{ order_id: orderId, event, status, actor_id: actorId, details, timestamp: new Date() }], { session });
};

const createOrder = async ({ customerId, salesmanId, items, notes, externalSession = null }) => {
  const session = externalSession || await mongoose.startSession();
  const ownsSession = !externalSession;
  if (ownsSession) session.startTransaction();
  try {
    const mergedItems = mergeOrderItems(items);
    const reservedLines = [];
    for (const item of mergedItems) {
      const reservation = await reserveAvailableStock(item.variantId, item.qty, session);
      reservedLines.push({ ...item, ...reservation, backorderQty: item.qty - reservation.reservedQty });
    }

    const insufficientLines = reservedLines.filter((item) => item.backorderQty > 0);
    if (insufficientLines.length && !backordersEnabled()) {
      const products = await Product.find({
        _id: { $in: insufficientLines.map((item) => item.variant.product_id) },
      }).select('style_code').session(session).lean();
      const productById = new Map(products.map((product) => [String(product._id), product]));
      throw serviceError(
        'Some requested quantities exceed available stock',
        409,
        'INSUFFICIENT_STOCK',
        insufficientLines.map((item) => ({
          variant_id: item.variant._id,
          style_code: productById.get(String(item.variant.product_id))?.style_code || '',
          color: item.variant.color,
          size: item.variant.size,
          requested: item.qty,
          available: item.available,
        })),
      );
    }

    const [order] = await Order.create([{
      customer_id: customerId,
      salesman_id: salesmanId,
      status: 'pending',
      total_items: mergedItems.length,
      total_qty: mergedItems.reduce((sum, item) => sum + item.qty, 0),
      notes,
    }], { session });
    const orderItems = [];
    for (const item of reservedLines) {
      orderItems.push({
        order_id: order._id,
        variant_id: item.variantId,
        ordered_qty: item.qty,
        reserved_qty: item.reservedQty,
        backorder_qty: item.backorderQty,
        picked_qty: 0,
        status: 'pending',
      });
    }
    await OrderItem.insertMany(orderItems, { session });
    await addEvent({
      orderId: order._id,
      event: 'Order Created',
      status: 'pending',
      actorId: salesmanId,
      details: { total_qty: order.total_qty, backorder_lines: insufficientLines.length },
      session,
    });
    if (ownsSession) await session.commitTransaction();
    return order;
  } catch (err) { if (ownsSession) await session.abortTransaction(); throw err; }
  finally { if (ownsSession) session.endSession(); }
};

const assignOrder = async ({ orderId, pickerId, actorId }) => {
  const session = await mongoose.startSession(); session.startTransaction();
  try {
    const picker = await User.findOne({ _id: pickerId, role: 'picker', active: true }).session(session);
    if (!picker) {
      const error = new Error('An active picker account is required for assignment');
      error.statusCode = 400;
      throw error;
    }
    const order = await Order.findOneAndUpdate(
      { _id: orderId, status: { $in: ['pending', 'picking'] } },
      { assigned_picker: pickerId, status: 'picking' },
      { new: true, session },
    );
    if (!order) throw new Error('Order not found');
    await addEvent({ orderId, event: 'Assigned to Picker', status: 'picking', actorId, details: { picker_id: pickerId }, session });
    await session.commitTransaction(); return order;
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

const submitPick = async ({ orderId, pickerId, actorRole, picks, shortageReason }) => {
  const session = await mongoose.startSession(); session.startTransaction();
  const conflictLines = [];
  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw serviceError('Order not found', 404, 'ORDER_NOT_FOUND');
    if (!['pending', 'picking'].includes(order.status)) {
      throw serviceError(`Order already ${order.status}`, 409, 'LINE_ALREADY_PROCESSED');
    }
    if (actorRole === 'picker' && order.assigned_picker && String(order.assigned_picker) !== String(pickerId)) {
      const error = new Error('This order is assigned to another picker');
      error.statusCode = 403;
      throw error;
    }
    if (!Array.isArray(picks) || !picks.length) {
      throw serviceError('No picks provided', 400, 'INVALID_PICK_SUBMISSION');
    }
    const itemIds = picks.map((pick) => String(pick.orderItemId));
    if (new Set(itemIds).size !== itemIds.length) {
      throw serviceError('Each order line can only appear once', 400, 'INVALID_PICK_SUBMISSION');
    }
    const orderItems = await OrderItem.find({ order_id: orderId, _id: { $in: picks.map((pick) => pick.orderItemId) } }).session(session);
    if (orderItems.length !== picks.length) {
      throw serviceError('One or more order lines were not found', 404, 'ORDER_ITEM_NOT_FOUND');
    }
    const pendingItems = await OrderItem.find({ order_id: orderId, status: 'pending' }).select('_id').session(session);
    const submittedItemIds = new Set(itemIds);
    if (pendingItems.length !== picks.length || pendingItems.some((item) => !submittedItemIds.has(String(item._id)))) {
      throw serviceError('Submit every pending line for this order in one pick request', 400, 'INCOMPLETE_PICK_SUBMISSION');
    }
    const itemById = new Map(orderItems.map((item) => [String(item._id), item]));
    const pickedVariantIds = orderItems.map((item) => item.variant_id);
    const frozenAudits = await Reconciliation.find({
      status: { $in: ['in_progress', 'paused', 'under_review'] },
      freeze_picking: true,
    }).select('audit_number').session(session);
    if (frozenAudits.length) {
      const frozenItem = await ReconciliationItem.findOne({
        reconciliation_id: { $in: frozenAudits.map((audit) => audit._id) },
        variant_id: { $in: pickedVariantIds },
      }).select('_id reconciliation_id').session(session);
      if (frozenItem) {
        const matchingAudit = await Reconciliation.findOne({ _id: { $in: frozenAudits.map((audit) => audit._id) }, _id: frozenItem.reconciliation_id }).select('audit_number').session(session);
        const error = new Error(`Picking is frozen for an SKU in audit ${matchingAudit?.audit_number || 'an active reconciliation'}. Ask an administrator to complete or cancel the audit.`);
        error.statusCode = 423;
        throw error;
      }
    }

    const pickedLines = [];
    const variantsById = new Map();
    for (const pick of picks) {
      const item = itemById.get(String(pick.orderItemId));
      if (item.status !== 'pending') {
        throw serviceError('This order line has already been processed', 409, 'LINE_ALREADY_PROCESSED', [
          { order_item_id: item._id, requested: pick.pickedQty, max_pickable: 0 },
        ]);
      }
      if (!Number.isSafeInteger(pick.pickedQty) || pick.pickedQty < 0) {
        throw serviceError('Picked quantity must be a non-negative integer', 400, 'INVALID_PICK_SUBMISSION');
      }
      let variant = variantsById.get(String(item.variant_id));
      if (!variant) {
        variant = await Variant.findById(item.variant_id).session(session);
        if (!variant) throw serviceError('Variant not found', 404, 'VARIANT_NOT_FOUND');
        variantsById.set(String(item.variant_id), variant);
      }
      const reservedQty = getReservedQty(item);
      const remainingQty = Math.max(0, item.ordered_qty - (item.picked_qty || 0));
      const maxPickable = Math.max(0, Math.min(remainingQty, reservedQty, variant.stock));
      conflictLines.push({
        order_item_id: item._id,
        requested: pick.pickedQty,
        max_pickable: maxPickable,
      });
      if (pick.pickedQty > maxPickable) continue;
      pickedLines.push({ item, variant, requestedQty: pick.pickedQty, reservedQty });
    }
    if (conflictLines.some((line) => line.requested > line.max_pickable)) {
      throw serviceError('One or more picked quantities exceed the available reserved stock', 409, 'PICK_EXCEEDS_STOCK', conflictLines.filter((line) => line.requested > line.max_pickable));
    }

    const reason = String(shortageReason || '').trim();
    const shortageLines = pickedLines.filter(({ item, requestedQty }) => (item.picked_qty || 0) + requestedQty < item.ordered_qty);
    if (shortageLines.length && !reason) {
      throw serviceError('A shortage reason is required when the order is partially picked', 400, 'SHORTAGE_REASON_REQUIRED');
    }

    const pickLogs = [];
    const shortages = [];
    for (const { item, variant, requestedQty, reservedQty } of pickedLines) {
      const updatedVariant = await Variant.findOneAndUpdate(
        {
          _id: variant._id,
          stock: { $gte: requestedQty },
          reserved_stock: { $gte: reservedQty },
          $expr: {
            $gte: [
              { $subtract: ['$stock', requestedQty] },
              { $subtract: ['$reserved_stock', reservedQty] },
            ],
          },
        },
        { $inc: { stock: -requestedQty, reserved_stock: -reservedQty, stock_revision: requestedQty > 0 ? 1 : 0 } },
        { new: true, session },
      );
      if (!updatedVariant) {
        throw serviceError('Stock changed before this pick could be recorded', 409, 'PICK_EXCEEDS_STOCK', [
          { order_item_id: item._id, requested: requestedQty, max_pickable: 0 },
        ]);
      }

      const pickedTotal = (item.picked_qty || 0) + requestedQty;
      const shortageQty = Math.max(0, item.ordered_qty - pickedTotal);
      const itemStatus = shortageQty ? 'short' : 'picked';
      const updatedItem = await OrderItem.findOneAndUpdate(
        { _id: item._id, status: 'pending' },
        { $set: { picked_qty: pickedTotal, status: itemStatus } },
        { new: true, session },
      );
      if (!updatedItem) {
        throw serviceError('This order line has already been processed', 409, 'LINE_ALREADY_PROCESSED', [
          { order_item_id: item._id, requested: requestedQty, max_pickable: 0 },
        ]);
      }

      if (requestedQty > 0) {
        pickLogs.push({
          order_id: orderId,
          order_item_id: item._id,
          variant_id: item.variant_id,
          picked_qty: requestedQty,
          picker_id: pickerId,
          timestamp: new Date(),
        });
        await StockMovement.create([{
          barcode: variant.barcode,
          variant_id: variant._id,
          product_id: variant.product_id,
          quantity: requestedQty,
          previous_stock: variant.stock,
          new_stock: updatedVariant.stock,
          revision: updatedVariant.stock_revision,
          action: 'STOCK_OUT',
          performed_by: pickerId,
          order_id: order._id,
          reference: order.order_number,
          timestamp: new Date(),
        }], { session });
        await StockLedger.create([{
          variant_id: variant._id,
          type: 'PICK_DEDUCT',
          qty_change: -requestedQty,
          stock_before: variant.stock,
          stock_after: updatedVariant.stock,
          revision: updatedVariant.stock_revision,
          ref_type: 'Order',
          ref_id: order._id,
          reason: `Pick submission ${order.order_number}`,
          user_id: pickerId,
        }], { session });
      }

      if (shortageQty) shortages.push({
        order_id: orderId,
        order_item_id: item._id,
        variant_id: item.variant_id,
        ordered_qty: item.ordered_qty,
        picked_qty: pickedTotal,
        shortage_qty: shortageQty,
        reason,
      });
    }
    if (pickLogs.length) await PickLog.insertMany(pickLogs, { session });
    if (shortages.length) await Shortage.insertMany(shortages, { session });
    const hasShortage = await OrderItem.exists({ order_id: orderId, status: 'short' }).session(session);
    const orderStatus = hasShortage ? 'partial' : 'verification';
    await Order.findByIdAndUpdate(orderId, { status: orderStatus, assigned_picker: pickerId }, { session });
    await addEvent({ orderId, event: 'Picking Completed', status: orderStatus, actorId: pickerId, details: { picked_qty: pickLogs.reduce((sum, pick) => sum + pick.picked_qty, 0), shortages: shortages.length }, session });
    if (pickLogs.length) {
      await addEvent({ orderId, event: 'Stock Deducted', status: orderStatus, actorId: pickerId, details: { items: pickLogs.length }, session });
    }
    await session.commitTransaction(); return { orderStatus, shortages: shortages.length };
  } catch (err) {
    await session.abortTransaction();
    if (err.code === 112 || err.code === 251 || err.hasErrorLabel?.('TransientTransactionError')) {
      throw serviceError('Stock or order lines changed during picking. Reload and retry.', 409, 'PICK_EXCEEDS_STOCK', conflictLines);
    }
    throw err;
  }
  finally { session.endSession(); }
};

const getVerificationItems = async (orderId) => {
  const items = await OrderItem.find({ order_id: orderId }).populate({
    path: 'variant_id',
    select: 'barcode color size product_id',
    populate: { path: 'product_id', select: 'style_code style_name image' },
  });
  return items;
};

const processVerificationScan = async ({ orderId, barcode, adminId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
  const order = await Order.findById(orderId).session(session);
  if (!order) throw new Error('Order not found');
  if (!['verification', 'partial'].includes(order.status)) {
    throw new Error(`Order is not ready for gate verification (status: ${order.status})`);
  }
  const normalized = String(barcode || '').trim();
  const variant = await Variant.findOne({ barcode: normalized }).session(session);
  if (!variant) {
    const error = new Error('Barcode not found in this order.');
    error.statusCode = 404;
    throw error;
  }
  const items = await OrderItem.find({ order_id: orderId }).populate({
    path: 'variant_id',
    select: 'barcode',
  }).session(session);
  const item = items.find((entry) => String(entry.variant_id?._id) === String(variant._id));
  if (!item) {
    const error = new Error('Barcode not found in this order.');
    error.statusCode = 400;
    throw error;
  }
  const required = item.picked_qty || 0;
  const alreadyScanned = (order.verification_scans || [])
    .filter((scan) => scan.barcode === normalized).length;
  if (alreadyScanned >= required) {
    const error = new Error('Scan limit reached for this SKU.');
    error.statusCode = 400;
    throw error;
  }
  order.verification_scans.push({ barcode: normalized, scanned_by: adminId, scanned_at: new Date() });
  await order.save({ session });
  await session.commitTransaction();
  return {
    barcode: normalized,
    variant_id: variant._id,
    scanned_qty: alreadyScanned + 1,
    required_qty: required,
    remaining_qty: required - alreadyScanned - 1,
    scans: order.verification_scans.map((scan) => ({ barcode: scan.barcode })),
  };
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

const verifyOrder = async ({ orderId, adminId, scans }) => {
  const session = await mongoose.startSession(); session.startTransaction();
  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new Error('Order not found');
    if (!['verification', 'partial'].includes(order.status)) throw new Error(`Order is not ready for gate verification (status: ${order.status})`);
    const items = await OrderItem.find({ order_id: orderId }).session(session);
    const persistedScans = (order.verification_scans || []).map((scan) => ({ barcode: scan.barcode }));
    const scanMap = new Map();
    for (const s of persistedScans.length ? persistedScans : (scans || [])) {
      if (!s.barcode) continue;
      const variant = await Variant.findOne({ barcode: String(s.barcode).trim() }).session(session);
      if (!variant) throw new Error(`Barcode not found: ${s.barcode}`);
      const item = items.find(i => String(i.variant_id) === String(variant._id));
      if (!item) throw new Error(`Barcode ${s.barcode} is not part of this order`);
      scanMap.set(String(variant._id), (scanMap.get(String(variant._id)) || 0) + 1);
    }
    const mismatches = [];
    for (const item of items) {
      const expected = item.picked_qty || 0;
      const scanned = scanMap.get(String(item.variant_id)) || 0;
      if (expected !== scanned) mismatches.push({ variant_id: item.variant_id, expected, scanned });
    }
    if (mismatches.length) {
      await addEvent({ orderId, event: 'Gate Verification Failed', status: 'verification', actorId: adminId, details: { mismatches }, session });
      await session.commitTransaction();
      return { verified: false, mismatches };
    }
    await Order.findByIdAndUpdate(orderId, { status: 'completed' }, { session });
    await addEvent({ orderId, event: 'Verified by Admin', status: 'completed', actorId: adminId, details: { scanned_pieces: persistedScans.length || scans.length }, session });
    await session.commitTransaction(); return { verified: true, status: 'completed', scanned: persistedScans.length || scans.length };
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

const cancelOrder = async (orderId, actorId) => {
  const session = await mongoose.startSession(); session.startTransaction();
  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new Error('Order not found');
    if (['verified', 'completed', 'cancelled'].includes(order.status)) throw new Error(`Cannot cancel a ${order.status} order`);
    const items = await OrderItem.find({ order_id: orderId, status: { $in: ['pending', 'picking'] } }).session(session);
    for (const item of items) {
      const reservedQty = getReservedQty(item);
      if (!reservedQty) continue;
      const variant = await Variant.findOneAndUpdate(
        { _id: item.variant_id, reserved_stock: { $gte: reservedQty } },
        { $inc: { reserved_stock: -reservedQty } },
        { new: true, session },
      );
      if (!variant) {
        throw serviceError('Could not release the order reservation safely', 409, 'STOCK_INTEGRITY_VIOLATION', [
          { order_item_id: item._id, reserved_qty: reservedQty },
        ]);
      }
    }
    await Order.findByIdAndUpdate(orderId, { status: 'cancelled' }, { session });
    await addEvent({ orderId, event: 'Order Cancelled', status: 'cancelled', actorId, session });
    await session.commitTransaction();
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

module.exports = { createOrder, assignOrder, submitPick, processVerificationScan, verifyOrder, cancelOrder };
