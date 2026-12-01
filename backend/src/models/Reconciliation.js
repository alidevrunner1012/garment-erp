const mongoose = require('mongoose');

const reconciliationSchema = new mongoose.Schema({
  audit_number: { type: String, required: true, unique: true, index: true },
  type: { type: String, enum: ['full', 'rack', 'zone', 'category', 'brand', 'custom'], required: true },
  scope: {
    rack_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Rack', default: null },
    zone: { type: String, default: '' },
    category: { type: String, default: '' },
    brand: { type: String, default: '' },
    variant_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Variant' }],
  },
  status: { type: String, enum: ['draft', 'in_progress', 'paused', 'under_review', 'completed', 'cancelled'], default: 'in_progress', index: true },
  blind_count: { type: Boolean, default: false },
  freeze_picking: { type: Boolean, default: false },
  started_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  started_at: { type: Date, default: Date.now },
  submitted_at: { type: Date, default: null },
  approved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  completed_at: { type: Date, default: null },
  notes: { type: String, trim: true, default: '' },
  summary: {
    sku_count: { type: Number, default: 0 },
    counted_skus: { type: Number, default: 0 },
    expected_units: { type: Number, default: 0 },
    counted_units: { type: Number, default: 0 },
    matched_skus: { type: Number, default: 0 },
    short_skus: { type: Number, default: 0 },
    excess_skus: { type: Number, default: 0 },
    not_counted: { type: Number, default: 0 },
    unknown_barcodes: { type: Number, default: 0 },
    variance_units: { type: Number, default: 0 },
    variance_value: { type: Number, default: 0 },
    loss_value: { type: Number, default: 0 },
    critical_variances: { type: Number, default: 0 },
    accuracy: { type: Number, default: 0 },
  },
}, { timestamps: true });

reconciliationSchema.index({ status: 1, started_at: -1 });
module.exports = mongoose.model('Reconciliation', reconciliationSchema);
