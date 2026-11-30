require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');

if (process.env.NODE_ENV === 'production') {
  console.error('Load seed is refused when NODE_ENV=production');
  process.exit(1);
}

const uri = process.env.MONGODB_URI;

(async () => {
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const bundles = [];
  const ledger = [];
  for (let po = 1; po <= 200; po++) {
    const poId = new mongoose.Types.ObjectId();
    for (let bundle = 1; bundle <= 250; bundle++) {
      const bundleId = new mongoose.Types.ObjectId();
      bundles.push({
        bundle_number: `LOAD-B-${String(po).padStart(3, '0')}-${String(bundle).padStart(6, '0')}`,
        po_id: poId,
        po_item_id: new mongoose.Types.ObjectId(),
        article_id: new mongoose.Types.ObjectId(),
        colour: 'Load',
        size: 'M',
        quantity: 200,
      });
      for (let row = 0; row < 10; row++) {
        ledger.push({
          po_item_id: new mongoose.Types.ObjectId(),
          po_id: poId,
          stage: ['CUT_OK', 'STITCH_OK', 'QC_PASS', 'PACKED'][row % 4],
          quantity: 20,
          created_by: new mongoose.Types.ObjectId(),
          createdAt: new Date(),
        });
      }
    }
  }
  await db.collection('fac_cutting_bundles').insertMany(bundles, { ordered: false });
  for (let offset = 0; offset < ledger.length; offset += 5000) {
    await db.collection('fac_stage_ledger').insertMany(ledger.slice(offset, offset + 5000), { ordered: false });
  }
  console.log(JSON.stringify({ poCount: 200, bundleCount: bundles.length, ledgerCount: ledger.length }));
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
