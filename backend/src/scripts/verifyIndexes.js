require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  const collections = await mongoose.connection.db.listCollections().toArray();
  const report = [];
  for (const entry of collections) {
    const indexes = await mongoose.connection.db.collection(entry.name).indexes();
    report.push({ collection: entry.name, indexCount: indexes.length, indexes: indexes.map((index) => index.name) });
  }
  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
