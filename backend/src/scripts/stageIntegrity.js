require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');
const StageBalance = require('../modules/factory/models/StageBalance');
const StageLedger = require('../modules/factory/models/StageLedger');

const apply = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;

const stageField = {
  CUT_OK: 'cut_ok',
  CUT_REJ: 'cut_rej',
  STITCH_ISSUE: 'stitch_issued',
  STITCH_OK: 'stitch_ok',
  STITCH_REJ: 'stitch_rej',
  FINISH_RECEIVED: 'finish_received',
  FINISH_PASS: 'finish_pass',
  QC_PASS: 'qc_pass',
  PACKED: 'packed',
  DISPATCHED: 'dispatched',
};

(async () => {
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  const drifts = [];
  const balances = await StageBalance.find().lean();
  for (const balance of balances) {
    const recomputed = {};
    for (const [stage, field] of Object.entries(stageField)) {
      const rows = await StageLedger.aggregate([
        { $match: { po_item_id: balance.po_item_id, stage } },
        { $group: { _id: null, quantity: { $sum: '$quantity' } } },
      ]);
      recomputed[field] = rows[0]?.quantity || 0;
      if (recomputed[field] !== (balance[field] || 0)) drifts.push({ po_item_id: balance.po_item_id, field, stored: balance[field] || 0, recomputed: recomputed[field] });
    }
  }
  if (apply) {
    for (const drift of drifts) {
      await StageBalance.findOneAndUpdate(
        { po_item_id: drift.po_item_id },
        { $set: { [drift.field]: drift.recomputed } },
      );
    }
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', driftCount: drifts.length, drifts }, null, 2));
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
