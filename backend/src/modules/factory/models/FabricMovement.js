const mongoose = require('mongoose');

const fabricMovementSchema = new mongoose.Schema({
  lot_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricLot', required: true, index: true },
  roll_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricRoll', default: null, index: true },
  movement_type: { type: String, enum: ['INWARD', 'SAMPLE_TO_LAB', 'ISSUE', 'RETURN', 'REJECTION', 'REVERSAL'], required: true, index: true },
  quantity_base: { type: Number, required: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  lay_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  bundle_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  reason: { type: String, trim: true, default: '' },
  idempotency_key: { type: String, default: null, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_fabric_movements', timestamps: true, immutable: true });

fabricMovementSchema.index({ lot_id: 1, createdAt: -1 });
fabricMovementSchema.index({ roll_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacFabricMovement', fabricMovementSchema);
