const Customer = require('../models/Customer');
const Order = require('../models/Order');

// GET /api/customers
const getCustomers = async (req, res, next) => {
  try {
    const { search, page = 1, limit = 50 } = req.query;
    const query = {};

    if (search) {
      const safe = String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: safe, $options: 'i' } },
        { phone: { $regex: safe, $options: 'i' } },
        { gst: { $regex: safe, $options: 'i' } },
      ];
    }

    const total = await Customer.countDocuments(query);
    const customers = await Customer.find(query)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ success: true, total, customers });
  } catch (err) { next(err); }
};

// GET /api/customers/:id
const getCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found' });

    const orderCount = await Order.countDocuments({ customer_id: customer._id });
    res.json({ success: true, customer, orderCount });
  } catch (err) { next(err); }
};

// POST /api/customers
const createCustomer = async (req, res, next) => {
  try {
    const allowed = (({ name, phone, address, gst, active }) => ({ name, phone, address, gst, active }))(req.body);
    const customer = await Customer.create({ ...allowed, created_by: req.user._id });
    res.status(201).json({ success: true, customer });
  } catch (err) { next(err); }
};

// PATCH /api/customers/:id
const updateCustomer = async (req, res, next) => {
  try {
    const allowed = (({ name, phone, address, gst, active }) => ({ name, phone, address, gst, active }))(req.body);
    const customer = await Customer.findByIdAndUpdate(req.params.id, allowed, {
      new: true, runValidators: true,
    });
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found' });
    res.json({ success: true, customer });
  } catch (err) { next(err); }
};

// GET /api/customers/:id/orders
const getCustomerOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({ customer_id: req.params.id })
      .populate('salesman_id', 'name username')
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ success: true, orders });
  } catch (err) { next(err); }
};

module.exports = { getCustomers, getCustomer, createCustomer, updateCustomer, getCustomerOrders };
