const mongoose = require('mongoose');

const reconciliationScanSchema = new mongoose.Schema({
  reconciliation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reconciliation', required: true, index: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', default: null, index: true },
  barcode: { type: String, required: true, trim: true },
  qty: { type: Number, required: true, min: 0 },
  stock_revision: { type: Number, default: 0 },
  count_before: { type: Number, default: null },
  count_after: { type: Number, default: null },
  round: { type: Number, required: true },
  rack_code_context: { type: String, default: '' },
  scan_id: { type: String, required: true, unique: true },
  source: { type: String, enum: ['scanner', 'manual', 'camera'], default: 'scanner' },
  scanned_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  scanned_at: { type: Date, default: Date.now, index: true },
  voided: { type: Boolean, default: false },
  voided_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  voided_at: { type: Date, default: null },
});

reconciliationScanSchema.index({ reconciliation_id: 1, scanned_at: -1 });
module.exports = mongoose.model('ReconciliationScan', reconciliationScanSchema);
