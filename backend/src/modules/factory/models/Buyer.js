const mongoose = require('mongoose');

const buyerSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true },
  gstin: { type: String, trim: true, uppercase: true, default: '' },
  credit_days: { type: Number, default: 0, min: 0 },
  default_packing_template_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacPackingTemplate', default: null },
  is_internal: { type: Boolean, default: false },
  is_deleted: { type: Boolean, default: false, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_buyers', timestamps: true, optimisticConcurrency: true });

buyerSchema.index({ name: 1, is_deleted: 1 });
module.exports = mongoose.model('FacBuyer', buyerSchema);
