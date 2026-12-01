const mongoose = require('mongoose');

const cuttingBundleSchema = new mongoose.Schema({
  bundle_number: { type: String, required: true, unique: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true },
  lay_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacCuttingLay', required: true, index: true },
  colour: { type: String, required: true },
  size: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  rejected_quantity: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['OPEN', 'PARTIALLY_REJECTED', 'REJECTED'], default: 'OPEN', index: true },
  shade_band: { type: String, default: '' },
  roll_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricRoll' }],
  is_deleted: { type: Boolean, default: false },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_cutting_bundles', timestamps: true, optimisticConcurrency: true });

cuttingBundleSchema.index({ po_id: 1, colour: 1, size: 1 });
module.exports = mongoose.model('FacCuttingBundle', cuttingBundleSchema);
