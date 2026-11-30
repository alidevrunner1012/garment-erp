const PickLog = require('../models/PickLog');
const OrderItem = require('../models/OrderItem');
const Order = require('../models/Order');
const { submitPick } = require('../services/orderService');

// POST /api/pick/:orderId
const submitPickHandler = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { picks, shortageReason } = req.body;

    if (!picks || picks.length === 0) {
      return res.status(400).json({ success: false, message: 'No picks provided' });
    }

    const result = await submitPick({
      orderId,
      pickerId: req.user._id,
      actorRole: req.user.role,
      picks,
      shortageReason: String(shortageReason || '').trim() || undefined,
    });

    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// GET /api/pick/history (picker's own logs)
const getPickHistory = async (req, res, next) => {
  try {
    const { page = 1, limit = 50, date } = req.query;
    const query = { picker_id: req.user._id };

    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      query.timestamp = { $gte: start, $lte: end };
    }

    const logs = await PickLog.find(query)
      .populate('order_id', 'order_number status')
      .populate({
        path: 'variant_id',
        select: 'color size barcode',
        populate: { path: 'product_id', select: 'style_code style_name' },
      })
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ success: true, logs });
  } catch (err) { next(err); }
};

// GET /api/pick/order/:orderId/logs
const getOrderPickLogs = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.orderId).select('salesman_id assigned_picker');
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (req.user.role === 'salesman' && String(order.salesman_id) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view these pick logs' });
    }
    if (req.user.role === 'picker' && order.assigned_picker && String(order.assigned_picker) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'This order is assigned to another picker' });
    }
    const logs = await PickLog.find({ order_id: req.params.orderId })
      .populate('picker_id', 'name username')
      .populate({
        path: 'variant_id',
        select: 'color size barcode',
        populate: { path: 'product_id', select: 'style_code style_name' },
      })
      .sort({ timestamp: -1 });

    res.json({ success: true, logs });
  } catch (err) { next(err); }
};

// GET /api/pick/performance (manager/admin)
const getPickerPerformance = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const matchStage = {};

    if (from || to) {
      matchStage.timestamp = {};
      if (from) matchStage.timestamp.$gte = new Date(from);
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        matchStage.timestamp.$lte = toDate;
      }
    }

    const performance = await PickLog.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$picker_id',
          total_picks: { $sum: 1 },
          total_qty_picked: { $sum: '$picked_qty' },
          orders_worked: { $addToSet: '$order_id' },
          last_pick: { $max: '$timestamp' },
        },
      },
      {
        $addFields: { orders_count: { $size: '$orders_worked' } },
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'picker',
        },
      },
      { $unwind: '$picker' },
      {
        $project: {
          picker_name: '$picker.name',
          picker_username: '$picker.username',
          total_picks: 1,
          total_qty_picked: 1,
          orders_count: 1,
          last_pick: 1,
        },
      },
      { $sort: { total_qty_picked: -1 } },
    ]);

    res.json({ success: true, performance });
  } catch (err) { next(err); }
};

module.exports = { submitPickHandler, getPickHistory, getOrderPickLogs, getPickerPerformance };
