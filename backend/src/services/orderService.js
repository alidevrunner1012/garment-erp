const mongoose = require('mongoose');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const PickLog = require('../models/PickLog');
const Shortage = require('../models/Shortage');
const { reserveStock, deductStock } = require('./stockService');

const createOrder = async ({ customerId, salesmanId, items, notes }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [order] = await Order.create([{
      customer_id: customerId, salesman_id: salesmanId, status: 'pending',
      total_items: items.length, total_qty: items.reduce((s, i) => s + i.qty, 0), notes,
    }], { session });

    const orderItems = [];
    for (const item of items) {
      await reserveStock(item.variantId, item.qty, session);
      orderItems.push({ order_id: order._id, variant_id: item.variantId, ordered_qty: item.qty, picked_qty: 0, status: 'pending' });
    }
    await OrderItem.insertMany(orderItems, { session });
    await session.commitTransaction();
    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

const submitPick = async ({ orderId, pickerId, picks }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const pickLogs = [];
    const shortages = [];
    let hasShortage = false;

    for (const pick of picks) {
      const { orderItemId, variantId, pickedQty } = pick;
      const orderItem = await OrderItem.findOne({ _id: orderItemId, order_id: orderId }).session(session);
      if (!orderItem) throw new Error(`Order item ${orderItemId} not found`);
      if (orderItem.status === 'picked') continue;

      const finalPicked = Math.min(pickedQty, orderItem.ordered_qty);
      pickLogs.push({ order_id: orderId, order_item_id: orderItemId, variant_id: variantId, picked_qty: finalPicked, picker_id: pickerId, timestamp: new Date() });
      await deductStock(variantId, finalPicked, orderItem.ordered_qty, session);
      const itemStatus = finalPicked >= orderItem.ordered_qty ? 'picked' : 'short';
      await OrderItem.findByIdAndUpdate(orderItemId, { picked_qty: finalPicked, status: itemStatus }, { session });

      if (finalPicked < orderItem.ordered_qty) {
        hasShortage = true;
        shortages.push({ order_id: orderId, order_item_id: orderItemId, variant_id: variantId, ordered_qty: orderItem.ordered_qty, picked_qty: finalPicked, shortage_qty: orderItem.ordered_qty - finalPicked });
      }
    }

    await PickLog.insertMany(pickLogs, { session });
    if (shortages.length > 0) await Shortage.insertMany(shortages, { session });

    const remainingPending = await OrderItem.countDocuments({ order_id: orderId, status: 'pending' }).session(session);
    const orderStatus = remainingPending > 0 ? 'picking' : hasShortage ? 'partial' : 'completed';
    await Order.findByIdAndUpdate(orderId, { status: orderStatus, assigned_picker: pickerId }, { session });

    await session.commitTransaction();
    return { orderStatus, shortages: shortages.length };
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

const cancelOrder = async (orderId) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new Error('Order not found');
    if (['completed', 'cancelled'].includes(order.status)) throw new Error(`Cannot cancel a ${order.status} order`);

    const Variant = require('../models/Variant');
    const items = await OrderItem.find({ order_id: orderId, status: { $in: ['pending', 'picking'] } }).session(session);
    for (const item of items) {
      await Variant.findByIdAndUpdate(item.variant_id, { $inc: { reserved_stock: -item.ordered_qty } }, { session });
      await OrderItem.findByIdAndUpdate(item._id, { status: 'short' }, { session });
    }
    await Order.findByIdAndUpdate(orderId, { status: 'cancelled' }, { session });
    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

module.exports = { createOrder, submitPick, cancelOrder };
