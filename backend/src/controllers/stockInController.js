const { processStockInScan, confirmStockIn, getStockInHistory } = require('../services/stockInService');

const scanStockIn = async (req, res, next) => {
  try {
    const result = await processStockInScan(req.body.barcode);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const confirmStockInHandler = async (req, res, next) => {
  try {
    const result = await confirmStockIn({
      items: req.body.items,
      adminId: req.user._id,
      batchId: req.body.batchId,
      reference: req.body.reference,
    });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const stockInHistory = async (req, res, next) => {
  try {
    const movements = await getStockInHistory(req.query);
    res.json({ success: true, movements });
  } catch (err) { next(err); }
};

module.exports = { scanStockIn, confirmStockInHandler, stockInHistory };
