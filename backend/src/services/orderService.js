const mongoose = require('mongoose');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const PickLog = require('../models/PickLog');
const Shortage = require('../models/Shortage');
const OrderEvent = require('../models/OrderEvent');
const StockMovement = require('../models/StockMovement');
const Variant = require('../models/Variant');
const { reserveStock } = require('./stockService');

const addEvent = async ({ orderId, event, status, actorId, details = {}, session }) => {
  await OrderEvent.create([{ order_id: orderId, event, status, actor_id: actorId, details, timestamp: new Date() }], { session });
};

const createOrder = async ({ customerId, salesmanId, items, notes }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [order] = await Order.create([{ customer_id: customerId, salesman_id: salesmanId, status: 'pending', total_items: items.length, total_qty: items.reduce((s, i) => s + i.qty, 0), notes }], { session });
    const orderItems = [];
    for (const item of items) {
      await reserveStock(item.variantId, item.qty, session);
      orderItems.push({ order_id: order._id, variant_id: item.variantId, ordered_qty: item.qty, picked_qty: 0, status: 'pending' });
    }
    await OrderItem.insertMany(orderItems, { session });
    await addEvent({ orderId: order._id, event: 'Order Created', status: 'pending', actorId: salesmanId, details: { total_qty: order.total_qty }, session });
    await session.commitTransaction();
    return order;
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

const assignOrder = async ({ orderId, pickerId, actorId }) => {
  const session = await mongoose.startSession(); session.startTransaction();
  try {
    const order = await Order.findByIdAndUpdate(orderId, { assigned_picker: pickerId, status: 'picking' }, { new: true, session });
    if (!order) throw new Error('Order not found');
    await addEvent({ orderId, event: 'Assigned to Picker', status: 'picking', actorId, details: { picker_id: pickerId }, session });
    await session.commitTransaction(); return order;
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

const submitPick = async ({ orderId, pickerId, picks, shortageReason }) => {
  const session = await mongoose.startSession(); session.startTransaction();
  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new Error('Order not found');
    if (['verified', 'completed', 'cancelled'].includes(order.status)) throw new Error(`Order already ${order.status}`);
    const pickLogs = []; const shortages = [];
    for (const pick of picks) {
      const { orderItemId, variantId, pickedQty } = pick;
      const orderItem = await OrderItem.findOne({ _id: orderItemId, order_id: orderId }).session(session);
      if (!orderItem) throw new Error(`Order item ${orderItemId} not found`);
      if (orderItem.status === 'picked') continue;
      const finalPicked = Math.max(0, Math.min(Number(pickedQty) || 0, orderItem.ordered_qty));
      if (String(orderItem.variant_id) !== String(variantId)) throw new Error('Variant mismatch for order item');
      pickLogs.push({ order_id: orderId, order_item_id: orderItemId, variant_id: variantId, picked_qty: finalPicked, picker_id: pickerId, timestamp: new Date() });
      const itemStatus = finalPicked >= orderItem.ordered_qty ? 'picked' : 'short';
      await OrderItem.findByIdAndUpdate(orderItemId, { picked_qty: finalPicked, status: itemStatus }, { session });
      if (finalPicked < orderItem.ordered_qty) shortages.push({
        order_id: orderId,
        order_item_id: orderItemId,
        variant_id: variantId,
        ordered_qty: orderItem.ordered_qty,
        picked_qty: finalPicked,
        shortage_qty: orderItem.ordered_qty - finalPicked,
        reason: shortageReason,
      });
    }
    if (shortages.length && !String(shortageReason || '').trim()) {
      throw new Error('A shortage reason is required when the order is partially picked');
    }
    if (pickLogs.length) await PickLog.insertMany(pickLogs, { session });
    if (shortages.length) await Shortage.insertMany(shortages, { session });
    const remainingPending = await OrderItem.countDocuments({ order_id: orderId, status: 'pending' }).session(session);
    const hasShortage = await OrderItem.exists({ order_id: orderId, status: 'short' }).session(session);
    const orderStatus = remainingPending > 0 ? 'picking' : hasShortage ? 'partial' : 'verification';
    await Order.findByIdAndUpdate(orderId, { status: orderStatus, assigned_picker: pickerId }, { session });
    await addEvent({ orderId, event: 'Picking Completed', status: orderStatus, actorId: pickerId, details: { picked_qty: pickLogs.reduce((s, p) => s + p.picked_qty, 0), shortages: shortages.length }, session });
    await session.commitTransaction(); return { orderStatus, shortages: shortages.length };
  } catch (err) { await session.abortTransaction(); throw err; }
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
    for (const item of items) {
      const picked = item.picked_qty || 0;
      const before = await Variant.findById(item.variant_id).session(session);
      if (!before) throw new Error('Variant not found');
      const after = await Variant.findOneAndUpdate(
        { _id: item.variant_id, stock: { $gte: picked }, reserved_stock: { $gte: item.ordered_qty } },
        { $inc: { stock: -picked, reserved_stock: -item.ordered_qty } },
        { new: true, session },
      );
      if (!after) throw new Error(`Insufficient stock for barcode ${before.barcode}`);
      if (picked > 0) {
        await StockMovement.create([{
          barcode: before.barcode,
          variant_id: before._id,
          product_id: before.product_id,
          quantity: picked,
          previous_stock: before.stock,
          new_stock: after.stock,
          action: 'STOCK_OUT',
          performed_by: adminId,
          order_id: order._id,
          reference: order.order_number,
          timestamp: new Date(),
        }], { session });
      }
      await OrderItem.findByIdAndUpdate(item._id, { status: 'picked' }, { session });
    }
    await Order.findByIdAndUpdate(orderId, { status: 'completed' }, { session });
    await addEvent({ orderId, event: 'Verified by Admin', status: 'completed', actorId: adminId, details: { scanned_pieces: persistedScans.length || scans.length }, session });
    await addEvent({ orderId, event: 'Stock Deducted', status: 'completed', actorId: adminId, details: { items: items.length }, session });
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
    const items = await OrderItem.find({ order_id: orderId, status: { $in: ['pending', 'picking', 'picked', 'short'] } }).session(session);
    for (const item of items) await Variant.findByIdAndUpdate(item.variant_id, { $inc: { reserved_stock: -item.ordered_qty } }, { session });
    await Order.findByIdAndUpdate(orderId, { status: 'cancelled' }, { session });
    await addEvent({ orderId, event: 'Order Cancelled', status: 'cancelled', actorId, session });
    await session.commitTransaction();
  } catch (err) { await session.abortTransaction(); throw err; }
  finally { session.endSession(); }
};

module.exports = { createOrder, assignOrder, submitPick, processVerificationScan, verifyOrder, cancelOrder };
