const mongoose = require('mongoose');

const reconciliationScopeLockSchema = new mongoose.Schema({
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true, unique: true },
  reconciliation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reconciliation', required: true, index: true },
}, { timestamps: true });

module.exports = mongoose.model('ReconciliationScopeLock', reconciliationScopeLockSchema);
