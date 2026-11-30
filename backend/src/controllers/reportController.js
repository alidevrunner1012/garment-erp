const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const PickLog = require('../models/PickLog');
const Shortage = require('../models/Shortage');
const Variant = require('../models/Variant');
const User = require('../models/User');
const { businessDayBoundsUtc } = require('../modules/shared/dates');

// GET /api/reports/day-end?date=YYYY-MM-DD
const getDayEndReport = async (req, res, next) => {
  try {
    const istDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).replace(/\//g, '-');
    const dateStr = req.query.date || istDate;
    const { start, end } = businessDayBoundsUtc(dateStr);
    const range = { $gte: start, $lt: end };

    const [orders, pickLogs, shortages] = await Promise.all([
      Order.find({ createdAt: range })
        .populate('customer_id', 'name')
        .populate('salesman_id', 'name')
        .sort({ createdAt: 1 }),
      PickLog.find({ timestamp: range }),
      Shortage.find({ created_at: range }),
    ]);

    const orderStats = {
      total: orders.length,
      pending: orders.filter(o => o.status === 'pending').length,
      picking: orders.filter(o => o.status === 'picking').length,
      partial: orders.filter(o => o.status === 'partial').length,
      completed: orders.filter(o => o.status === 'completed').length,
      cancelled: orders.filter(o => o.status === 'cancelled').length,
      total_qty: orders.reduce((s, o) => s + (o.total_qty || 0), 0),
    };

    const pickStats = {
      total_picks: pickLogs.length,
      total_qty_picked: pickLogs.reduce((s, p) => s + p.picked_qty, 0),
    };

    const shortageStats = {
      total_shortages: shortages.length,
      total_shortage_qty: shortages.reduce((s, sh) => s + sh.shortage_qty, 0),
    };

    // Salesman performance
    const salesmanMap = {};
    for (const o of orders) {
      const key = o.salesman_id?._id?.toString();
      if (!key) continue;
      if (!salesmanMap[key]) salesmanMap[key] = { name: o.salesman_id.name, orders: 0, qty: 0 };
      salesmanMap[key].orders++;
      salesmanMap[key].qty += o.total_qty || 0;
    }

    res.json({
      success: true,
      date: dateStr,
      orderStats,
      pickStats,
      shortageStats,
      salesmanPerformance: Object.values(salesmanMap),
      orders,
    });
  } catch (err) { next(err); }
};

// GET /api/reports/dashboard - main dashboard stats
const getDashboardStats = async (req, res, next) => {
  try {
    const istDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).replace(/\//g, '-');
    const { start: today, end: tomorrow } = businessDayBoundsUtc(istDate);

    const [
      totalOrders,
      todayOrders,
      pendingOrders,
      totalVariants,
      lowStockCount,
      unresolvedShortages,
      totalShortageQty,
    ] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ createdAt: { $gte: today, $lt: tomorrow } }),
      Order.countDocuments({ status: { $in: ['pending', 'picking'] } }),
      Variant.countDocuments({ active: true }),
      Variant.aggregate([
        { $match: { active: true } },
        { $addFields: { avail: { $max: [0, { $subtract: ['$stock', '$reserved_stock'] }] } } },
        { $match: { $expr: { $lte: ['$avail', '$low_stock_threshold'] } } },
        { $count: 'count' },
      ]).then(r => r[0]?.count || 0),
      Shortage.countDocuments({ resolved: false }),
      Shortage.aggregate([
        { $match: { resolved: false } },
        { $group: { _id: null, total: { $sum: '$shortage_qty' } } },
      ]).then(r => r[0]?.total || 0),
    ]);

    // Order status distribution
    const orderStatusDist = await Order.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    // Last 7 days orders
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const weeklyOrders = await Order.aggregate([
      { $match: { createdAt: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
          qty: { $sum: '$total_qty' },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      stats: {
        totalOrders,
        todayOrders,
        pendingOrders,
        totalVariants,
        lowStockCount,
        unresolvedShortages,
        totalShortageQty,
      },
      orderStatusDist,
      weeklyOrders,
    });
  } catch (err) { next(err); }
};

// GET /api/reports/salesman-performance
const getSalesmanPerformance = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const match = {};
    if (from || to) {
      match.createdAt = {};
      if (from) match.createdAt.$gte = new Date(from);
      if (to) { const d = new Date(to); d.setHours(23,59,59,999); match.createdAt.$lte = d; }
    }

    const perf = await Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$salesman_id',
          total_orders: { $sum: 1 },
          total_qty: { $sum: '$total_qty' },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          partial: { $sum: { $cond: [{ $eq: ['$status', 'partial'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      { $project: { name: '$user.name', username: '$user.username', total_orders: 1, total_qty: 1, completed: 1, partial: 1, cancelled: 1 } },
      { $sort: { total_orders: -1 } },
    ]);

    res.json({ success: true, performance: perf });
  } catch (err) { next(err); }
};

// GET /api/reports/inventory-snapshot
const getInventorySnapshot = async (req, res, next) => {
  try {
    const snapshot = await Variant.aggregate([
      { $match: { active: true } },
      { $addFields: { available: { $max: [0, { $subtract: ['$stock', '$reserved_stock'] }] } } },
      {
        $group: {
          _id: '$product_id',
          total_stock: { $sum: '$stock' },
          total_reserved: { $sum: '$reserved_stock' },
          total_available: { $sum: '$available' },
          variant_count: { $sum: 1 },
        },
      },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' },
      { $project: { style_code: '$product.style_code', style_name: '$product.style_name', brand: '$product.brand', total_stock: 1, total_reserved: 1, total_available: 1, variant_count: 1 } },
      { $sort: { total_available: 1 } },
    ]);

    const totals = snapshot.reduce((acc, s) => ({
      stock: acc.stock + s.total_stock,
      reserved: acc.reserved + s.total_reserved,
      available: acc.available + s.total_available,
    }), { stock: 0, reserved: 0, available: 0 });

    res.json({ success: true, snapshot, totals });
  } catch (err) { next(err); }
};

module.exports = { getDayEndReport, getDashboardStats, getSalesmanPerformance, getInventorySnapshot };
