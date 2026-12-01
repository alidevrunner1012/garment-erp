const mongoose = require('mongoose');

const reconciliationItemSchema = new mongoose.Schema({
  reconciliation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reconciliation', required: true, index: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  rack_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Rack', default: null, index: true },
  snapshot_stock: { type: Number, required: true },
  snapshot_revision: { type: Number, default: 0 },
  snapshot_reserved: { type: Number, required: true },
  expected_qty: { type: Number, default: 0 },
  counted_qty: { type: Number, default: 0 },
  scanned: { type: Boolean, default: false },
  round: { type: Number, default: 1 },
  variance_qty: { type: Number, default: 0 },
  variance_value: { type: Number, default: 0 },
  status: { type: String, enum: ['not_counted', 'matched', 'short', 'excess'], default: 'not_counted', index: true },
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'low', index: true },
  flags: [{ type: String }],
  reason_code: { type: String, default: '' },
  remarks: { type: String, default: '' },
  adjusted: { type: Boolean, default: false },
  adjusted_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  adjusted_at: { type: Date, default: null },
  adjustment_decision: { type: String, enum: ['adjust', 'ignore', ''], default: '' },
}, { timestamps: true });

reconciliationItemSchema.index({ reconciliation_id:  1, variant_id: 1 }, { unique: true });
reconciliationItemSchema.index({ reconciliation_id: 1, status: 1, severity: 1 });
module.exports = mongoose.model('ReconciliationItem', reconciliationItemSchema);
