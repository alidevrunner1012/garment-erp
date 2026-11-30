const mongoose = require('mongoose');
const StageBalance = require('../models/StageBalance');
const BuyerPO = require('../models/BuyerPO');

const getPoPipeline = async () => {
  const stages = await StageBalance.aggregate([
    { $group: {
      _id: null,
      ordered: { $sum: '$ordered' },
      cut: { $sum: '$cut_ok' },
      stitched: { $sum: '$stitch_ok' },
      finished: { $sum: '$finish_pass' },
      qc: { $sum: '$qc_pass' },
      packed: { $sum: '$packed' },
      dispatched: { $sum: '$dispatched' },
    } },
  ]);
  return stages[0] || { ordered: 0, cut: 0, stitched: 0, finished: 0, qc: 0, packed: 0, dispatched: 0 };
};

const getDelayedPOs = async (today = new Date().toISOString().slice(0, 10)) => BuyerPO.countDocuments({
  delivery_date: { $lt: today },
  status: { $nin: ['CANCELLED', 'CLOSED', 'COMPLETED'] },
});

module.exports = { getPoPipeline, getDelayedPOs };
