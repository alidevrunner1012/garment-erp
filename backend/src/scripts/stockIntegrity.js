require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { getStockIntegrityReport } = require('../services/stockIntegrityService');

(async () => {
  try {
    await connectDB();
    const report = await getStockIntegrityReport({ apply: process.argv.includes('--apply') });
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error(`Stock integrity check failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
