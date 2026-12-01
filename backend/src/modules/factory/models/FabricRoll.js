const mongoose = require('mongoose');

const fabricRollSchema = new mongoose.Schema({
  roll_id: { type: String, required: true, unique: true, trim: true },
  supplier_roll_no: { type: String, required: true, trim: true },
  lot_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricLot', required: true, index: true },
  supplier_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  quantity_base: { type: Number, required: true, min: 0 },
  balance_base: { type: Number, required: true, min: 0 },
  width_cm: { type: Number, required: true, min: 0 },
  gsm: { type: Number, required: true, min: 0 },
  shade_band: { type: String, trim: true, default: '' },
  inspection_status: { type: String, enum: ['APPROVED', 'REJECTED', 'HOLD'], default: 'HOLD', index: true },
  inspection_points: { type: [Number], default: [] },
  inspection_area_sqyd: { type: Number, default: null, min: 0 },
  inspection_points_per_100_sqyd: { type: Number, default: null, min: 0 },
  inspection_notes: { type: String, trim: true, default: '' },
  is_deleted: { type: Boolean, default: false },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_fabric_rolls', timestamps: true, optimisticConcurrency: true });

fabricRollSchema.index({ supplier_id: 1, supplier_roll_no: 1 }, { unique: true });
module.exports = mongoose.model('FacFabricRoll', fabricRollSchema);
