const mongoose = require('mongoose');

const cuttingLaySchema = new mongoose.Schema({
  lay_no: { type: String, required: true, unique: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  roll_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricRoll' }],
  marker_length_cm: { type: Number, min: 0 },
  marker_width_cm: { type: Number, min: 0 },
  layers: { type: Number, required: true, min: 1 },
  ratio: { type: mongoose.Schema.Types.Mixed, default: {} },
  fabric_used_base: { type: Number, required: true, min: 0 },
  end_bits_base: { type: Number, default: 0, min: 0 },
  returned_base: { type: Number, default: 0, min: 0 },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_cutting_lays', timestamps: true, optimisticConcurrency: true });

cuttingLaySchema.index({ po_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacCuttingLay', cuttingLaySchema);
