const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const OrderEvent = require('../models/OrderEvent');
const { createOrder, cancelOrder, assignOrder } = require('../services/orderService');
const { attachVariantProductImages } = require('../services/productImageService');

const getOrders = async (req, res, next) => {
  try {
    const { status, salesman_id, customer_id, page = 1, limit = 30, search } = req.query;
    const query = {};
    if (status) query.status = status;
    if (salesman_id) query.salesman_id = salesman_id;
    if (customer_id) query.customer_id = customer_id;
    if (req.user.role === 'salesman') query.salesman_id = req.user._id;
    if (search) query.order_number = { $regex: String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const total = await Order.countDocuments(query);
    const orders = await Order.find(query).populate('customer_id', 'name phone').populate('salesman_id', 'name username').populate('assigned_picker', 'name username').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit));
    res.json({ success: true, total, page: Number(page), orders });
  } catch (err) { next(err); }
};

const getOrder = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id).populate('customer_id', 'name phone address gst').populate('salesman_id', 'name username').populate('assigned_picker', 'name username');
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    const salesmanId = order.salesman_id?._id || order.salesman_id;
    const assignedPickerId = order.assigned_picker?._id || order.assigned_picker;
    if (req.user.role === 'salesman' && String(salesmanId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this order' });
    }
    if (req.user.role === 'picker' && assignedPickerId && String(assignedPickerId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'This order is assigned to another picker' });
    }
    const orderItems = await OrderItem.find({ order_id: order._id }).populate({ path: 'variant_id', populate: [{ path: 'product_id', select: 'style_code style_name brand mrp category image size' }, { path: 'rack_id', select: 'rack_code location_desc' }] });
    const variantsWithImages = await attachVariantProductImages(orderItems.map((item) => item.variant_id).filter(Boolean));
    const variantById = new Map(variantsWithImages.map((variant) => [String(variant._id), variant]));
    const items = orderItems.map((item) => {
      const data = item.toObject();
      data.variant_id = variantById.get(String(data.variant_id?._id || data.variant_id)) || data.variant_id;
      return data;
    });
    const timeline = await OrderEvent.find({ order_id: order._id }).populate('actor_id', 'name username role').sort({ timestamp: 1 });
    res.json({ success: true, order, items, timeline });
  } catch (err) { next(err); }
};

const placeOrder = async (req, res, next) => {
  try {
    const { customerId, items, notes } = req.body;
    if (!customerId) return res.status(400).json({ success: false, message: 'Customer required' });
    if (!items || items.length === 0) return res.status(400).json({ success: false, message: 'Order items required' });
    for (const item of items) if (!item.variantId || !item.qty || item.qty < 1) return res.status(400).json({ success: false, message: 'Each item needs variantId and qty >= 1' });
    const order = await createOrder({ customerId, salesmanId: req.user._id, items, notes });
    res.status(201).json({ success: true, order });
  } catch (err) { next(err); }
};

const cancelOrderHandler = async (req, res, next) => { try { await cancelOrder(req.params.id, req.user._id); res.json({ success: true, message: 'Order cancelled and stock released' }); } catch (err) { next(err); } };
const assignPicker = async (req, res, next) => { try { const order = await assignOrder({ orderId: req.params.id, pickerId: req.body.picker_id, actorId: req.user._id }); res.json({ success: true, order }); } catch (err) { next(err); } };
const getPickerQueue = async (req, res, next) => { try { const orders = await Order.find({ status: { $in: ['pending', 'picking'] } }).populate('customer_id', 'name phone').populate('salesman_id', 'name').populate('assigned_picker', 'name').sort({ createdAt: 1 }).limit(100); res.json({ success: true, orders }); } catch (err) { next(err); } };
const getVerificationQueue = async (req, res, next) => { try { const orders = await Order.find({ status: { $in: ['verification', 'partial'] } }).populate('customer_id', 'name phone').populate('salesman_id', 'name').populate('assigned_picker', 'name username').sort({ updatedAt: 1 }).limit(100); res.json({ success: true, orders }); } catch (err) { next(err); } };

module.exports = { getOrders, getOrder, placeOrder, cancelOrderHandler, assignPicker, getPickerQueue, getVerificationQueue };
