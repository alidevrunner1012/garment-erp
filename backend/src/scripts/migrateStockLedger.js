require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');
const Variant = require('../models/Variant');
const StockLedger = require('../models/StockLedger');

const run = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/garment-erp';
  await mongoose.connect(uri);
  const existing = new Set((await StockLedger.distinct('variant_id', { type: 'OPENING_BALANCE' })).map(String));
  const cursor = Variant.find({}).select('_id stock').lean().cursor();
  let batch = [];
  let inserted = 0;
  for await (const variant of cursor) {
    if (existing.has(String(variant._id))) continue;
    batch.push({
      variant_id: variant._id,
      type: 'OPENING_BALANCE',
      qty_change: variant.stock,
      stock_before: 0,
      stock_after: variant.stock,
      revision: 0,
      ref_type: 'Migration',
      ref_id: variant._id,
      reason: 'Opening balance migrated from current variant stock',
      created_at: new Date(),
    });
    if (batch.length === 1000) {
      await StockLedger.insertMany(batch);
      inserted += batch.length;
      batch = [];
    }
  }
  if (batch.length) {
    await StockLedger.insertMany(batch);
    inserted += batch.length;
  }
  console.log(`Created ${inserted} opening-balance ledger entries.`);
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('Stock ledger migration failed:', err);
  await mongoose.disconnect();
  process.exitCode = 1;
});
