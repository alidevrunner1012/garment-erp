const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const { createOrder, cancelOrder } = require('../services/orderService');

// GET /api/orders
const getOrders = async (req, res, next) => {
  try {
    const { status, salesman_id, customer_id, page = 1, limit = 30, search } = req.query;
    const query = {};

    if (status) query.status = status;
    if (salesman_id) query.salesman_id = salesman_id;
    if (customer_id) query.customer_id = customer_id;

    // Salesman sees only their own orders
    if (req.user.role === 'salesman') query.salesman_id = req.user._id;

    if (search) query.order_number = { $regex: search, $options: 'i' };

    const total = await Order.countDocuments(query);
    const orders = await Order.find(query)
      .populate('customer_id', 'name phone')
      .populate('salesman_id', 'name username')
      .populate('assigned_picker', 'name username')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ success: true, total, page: Number(page), orders });
  } catch (err) { next(err); }
};

// GET /api/orders/:id
const getOrder = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customer_id', 'name phone address gst')
      .populate('salesman_id', 'name username')
      .populate('assigned_picker', 'name username');

    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    const items = await OrderItem.find({ order_id: order._id })
      .populate({
        path: 'variant_id',
        select: 'color size barcode stock reserved_stock',
        populate: { path: 'product_id', select: 'style_code style_name brand mrp' },
      })
      .populate({
        path: 'variant_id',
        populate: { path: 'rack_id', select: 'rack_code location_desc' },
      });

    // Rebuild items with rack info properly
    const enrichedItems = await OrderItem.find({ order_id: order._id }).populate({
      path: 'variant_id',
      populate: [
        { path: 'product_id', select: 'style_code style_name brand mrp category' },
        { path: 'rack_id', select: 'rack_code location_desc' },
      ],
    });

    res.json({ success: true, order, items: enrichedItems });
  } catch (err) { next(err); }
};

// POST /api/orders
const placeOrder = async (req, res, next) => {
  try {
    const { customerId, items, notes } = req.body;

    if (!customerId) return res.status(400).json({ success: false, message: 'Customer required' });
    if (!items || items.length === 0) return res.status(400).json({ success: false, message: 'Order items required' });

    // Validate items format
    for (const item of items) {
      if (!item.variantId || !item.qty || item.qty < 1) {
        return res.status(400).json({ success: false, message: 'Each item needs variantId and qty >= 1' });
      }
    }

    const order = await createOrder({
      customerId,
      salesmanId: req.user._id,
      items,
      notes,
    });

    res.status(201).json({ success: true, order });
  } catch (err) { next(err); }
};

// PATCH /api/orders/:id/cancel
const cancelOrderHandler = async (req, res, next) => {
  try {
    await cancelOrder(req.params.id);
    res.json({ success: true, message: 'Order cancelled and stock released' });
  } catch (err) { next(err); }
};

// PATCH /api/orders/:id/assign-picker
const assignPicker = async (req, res, next) => {
  try {
    const { picker_id } = req.body;
    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { assigned_picker: picker_id, status: 'picking' },
      { new: true }
    ).populate('assigned_picker', 'name username');

    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    res.json({ success: true, order });
  } catch (err) { next(err); }
};

// GET /api/orders/picker-queue (for pickers)
const getPickerQueue = async (req, res, next) => {
  try {
    const query = {
      status: { $in: ['pending', 'picking'] },
    };

    // Picker sees all pending or their assigned orders
    const orders = await Order.find(query)
      .populate('customer_id', 'name phone')
      .populate('salesman_id', 'name')
      .populate('assigned_picker', 'name')
      .sort({ createdAt: 1 }) // oldest first
      .limit(100);

    res.json({ success: true, orders });
  } catch (err) { next(err); }
};

module.exports = { getOrders, getOrder, placeOrder, cancelOrderHandler, assignPicker, getPickerQueue };
