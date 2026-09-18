const Shortage = require('../models/Shortage');
const mongoose = require('mongoose');

// GET /api/shortages
const getShortages = async (req, res, next) => {
  try {
    const { resolved, page = 1, limit = 50 } = req.query;
    const query = {};
    if (resolved !== undefined) query.resolved = resolved === 'true';

    const total = await Shortage.countDocuments(query);
    const shortages = await Shortage.find(query)
      .populate('order_id', 'order_number status createdAt')
      .populate({
        path: 'variant_id',
        select: 'color size barcode stock reserved_stock',
        populate: { path: 'product_id', select: 'style_code style_name brand' },
      })
      .sort({ created_at: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ success: true, total, shortages });
  } catch (err) { next(err); }
};

// GET /api/shortages/summary - SKU-wise shortage summary
const getShortageSummary = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const matchStage = { resolved: false };

    if (from || to) {
      matchStage.created_at = {};
      if (from) matchStage.created_at.$gte = new Date(from);
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        matchStage.created_at.$lte = toDate;
      }
    }

    const summary = await Shortage.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$variant_id',
          total_shortage: { $sum: '$shortage_qty' },
          affected_orders: { $addToSet: '$order_id' },
          occurrences: { $sum: 1 },
          latest: { $max: '$created_at' },
        },
      },
      {
        $addFields: { affected_order_count: { $size: '$affected_orders' } },
      },
      {
        $lookup: {
          from: 'variants',
          localField: '_id',
          foreignField: '_id',
          as: 'variant',
        },
      },
      { $unwind: '$variant' },
      {
        $lookup: {
          from: 'products',
          localField: 'variant.product_id',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      {
        $lookup: {
          from: 'racks',
          localField: 'variant.rack_id',
          foreignField: '_id',
          as: 'rack',
        },
      },
      { $unwind: { path: '$rack', preserveNullAndEmpty: true } },
      {
        $project: {
          variant_id: '$_id',
          total_shortage: 1,
          affected_order_count: 1,
          occurrences: 1,
          latest: 1,
          style_code: '$product.style_code',
          style_name: '$product.style_name',
          brand: '$product.brand',
          color: '$variant.color',
          size: '$variant.size',
          barcode: '$variant.barcode',
          current_stock: '$variant.stock',
          reserved_stock: '$variant.reserved_stock',
          rack_code: '$rack.rack_code',
        },
      },
      { $sort: { total_shortage: -1 } },
    ]);

    const totalShortageQty = summary.reduce((sum, s) => sum + s.total_shortage, 0);
    res.json({ success: true, summary, totalShortageQty, uniqueSKUs: summary.length });
  } catch (err) { next(err); }
};

// PATCH /api/shortages/:id/resolve
const resolveShortage = async (req, res, next) => {
  try {
    const shortage = await Shortage.findByIdAndUpdate(
      req.params.id,
      { resolved: true, resolved_at: new Date() },
      { new: true }
    );
    if (!shortage) return res.status(404).json({ success: false, message: 'Shortage not found' });
    res.json({ success: true, shortage });
  } catch (err) { next(err); }
};

// GET /api/shortages/stats
const getShortageStats = async (req, res, next) => {
  try {
    const [stats] = await Shortage.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          total_qty: { $sum: '$shortage_qty' },
          resolved: { $sum: { $cond: ['$resolved', 1, 0] } },
          unresolved: { $sum: { $cond: ['$resolved', 0, 1] } },
        },
      },
    ]);

    res.json({ success: true, stats: stats || { total: 0, total_qty: 0, resolved: 0, unresolved: 0 } });
  } catch (err) { next(err); }
};

module.exports = { getShortages, getShortageSummary, resolveShortage, getShortageStats };
