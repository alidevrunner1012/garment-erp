const { getStockIntegrityReport } = require('../services/stockIntegrityService');

const getStockIntegrity = async (req, res, next) => {
  try {
    const report = await getStockIntegrityReport();
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...report });
  } catch (err) {
    next(err);
  }
};

module.exports = { getStockIntegrity };
