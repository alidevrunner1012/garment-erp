const mongoose = require('mongoose');

const getFactoryDashboard = async (req, res, next) => {
  try {
    const db = mongoose.connection.db;
    const [buyerPos, labPending, lowAccessories] = await Promise.all([
      db.collection('fac_purchase_orders').countDocuments({ status: { $nin: ['CANCELLED', 'CLOSED'] } }),
      db.collection('fac_lab_requests').countDocuments({ status: { $nin: ['APPROVED', 'REJECTED'] } }),
      db.collection('fac_accessories').countDocuments({ is_deleted: { $ne: true }, balance_qty: { $lte: 0 } }),
    ]);
    res.json({
      success: true,
      dashboard: {
        poPipeline: {
          ordered: buyerPos,
          cut: 0,
          stitched: 0,
          finished: 0,
          qc: 0,
          packed: 0,
          dispatched: 0,
        },
        delayedPos: 0,
        labPending,
        lowAccessories,
        todayOutput: {},
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getFactoryDashboard };
