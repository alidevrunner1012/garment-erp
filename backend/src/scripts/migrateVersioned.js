require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');

const apply = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;

(async () => {
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const migrations = db.collection('schema_migrations');
  const version = '20261201-m14-additive';
  const exists = await migrations.findOne({ version });
  if (!exists && apply) await migrations.updateOne({ version }, { $set: { version, appliedAt: new Date() } }, { upsert: true });
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', version, alreadyApplied: Boolean(exists), reminder: 'Back up the database before --apply.' }));
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
