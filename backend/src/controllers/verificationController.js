const Order = require('../models/Order');
const { processVerificationScan, verifyOrder } = require('../services/orderService');

const verifyOrderHandler = async (req, res, next) => {
  try {
    if (req.body.barcode) {
      const result = await processVerificationScan({
        orderId: req.params.orderId,
        barcode: req.body.barcode,
        adminId: req.user._id,
      });
      return res.json({ success: true, ...result });
    }
    const { scans = [] } = req.body;
    if (!Array.isArray(scans)) return res.status(400).json({ success: false, message: 'scans must be an array' });
    const result = await verifyOrder({ orderId: req.params.orderId, adminId: req.user._id, scans });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};
module.exports = { verifyOrderHandler };
