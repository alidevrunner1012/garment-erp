const StockLedger = require('../models/StockLedger');

const listLedger = async (req, res, next) => {
  try {
    const { variant_id, type, user_id, from, to, page = 1, limit = 50 } = req.query;
    const query = {};
    if (variant_id) query.variant_id = variant_id;
    if (type) query.type = type;
    if (user_id) query.user_id = user_id;
    if (from || to) {
      query.created_at = {};
      if (from) query.created_at.$gte = new Date(from);
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        query.created_at.$lte = toDate;
      }
    }
    const safePage = Math.max(1, Number(page));
    const safeLimit = Math.min(200, Math.max(1, Number(limit)));
    const [total, entries] = await Promise.all([
      StockLedger.countDocuments(query),
      StockLedger.find(query).populate('variant_id', 'barcode color size')
        .populate('user_id', 'name username').sort({ created_at: -1 })
        .skip((safePage - 1) * safeLimit).limit(safeLimit).lean(),
    ]);
    res.json({ success: true, total, page: safePage, limit: safeLimit, entries });
  } catch (err) { next(err); }
};

module.exports = { listLedger };
