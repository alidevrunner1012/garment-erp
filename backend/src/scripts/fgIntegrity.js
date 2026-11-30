require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');
const StageBalance = require('../modules/factory/models/StageBalance');
const Carton = require('../modules/factory/models/Carton');

const apply = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;

(async () => {
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  const drifts = [];
  const balances = await StageBalance.find().lean();
  for (const balance of balances) {
    const closed = await Carton.aggregate([
      { $match: { po_item_id: balance.po_item_id, status: 'CLOSED' } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]);
    const recomputed = closed[0]?.quantity || 0;
    if (recomputed !== (balance.packed || 0)) drifts.push({ po_item_id: balance.po_item_id, stored: balance.packed || 0, recomputed });
  }
  if (apply) {
    for (const drift of drifts) await StageBalance.findOneAndUpdate({ po_item_id: drift.po_item_id }, { $set: { packed: drift.recomputed } });
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', driftCount: drifts.length, drifts }, null, 2));
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
