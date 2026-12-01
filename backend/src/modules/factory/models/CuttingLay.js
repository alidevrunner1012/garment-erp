const mongoose = require('mongoose');

const cuttingLaySchema = new mongoose.Schema({
  lay_no: { type: String, required: true, unique: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true },
  colour: { type: String, required: true },
  size: { type: String, required: true },
  marker_no: { type: String, trim: true, default: '' },
  roll_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricRoll' }],
  marker_length_cm: { type: Number, min: 0 },
  marker_width_cm: { type: Number, min: 0 },
  layers: { type: Number, required: true, min: 1 },
  ratio: { type: mongoose.Schema.Types.Mixed, default: {} },
  cut_quantity: { type: Number, required: true, min: 1 },
  rejected_quantity: { type: Number, default: 0, min: 0 },
  fabric_used_base: { type: Number, required: true, min: 0 },
  end_bits_base: { type: Number, default: 0, min: 0 },
  returned_base: { type: Number, default: 0, min: 0 },
  expected_fabric_base: { type: Number, default: null, min: 0 },
  net_fabric_used_base: { type: Number, default: null, min: 0 },
  wastage_flag: { type: Boolean, default: false },
  wastage_status: { type: String, enum: ['CHECKED', 'NOT_CONFIGURED'], default: 'NOT_CONFIGURED' },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_cutting_lays', timestamps: true, optimisticConcurrency: true });

cuttingLaySchema.index({ po_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacCuttingLay', cuttingLaySchema);
