const mongoose = require('mongoose');

const accessoryMovementSchema = new mongoose.Schema({
  accessory_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacAccessory', required: true, index: true },
  movement_type: { type: String, enum: ['INWARD', 'ISSUE', 'RETURN', 'REJECTION', 'REVERSAL'], required: true },
  quantity_base: { type: Number, required: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  department: { type: String, default: '' },
  reason: { type: String, trim: true, default: '' },
  idempotency_key: { type: String, default: null, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_accessory_movements', timestamps: true, immutable: true });

accessoryMovementSchema.index({ accessory_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacAccessoryMovement', accessoryMovementSchema);
