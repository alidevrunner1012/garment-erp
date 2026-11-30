const mongoose = require('mongoose');

const cartonSchema = new mongoose.Schema({
  carton_number: { type: String, required: true, unique: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  quantity: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN', index: true },
  qr_data: { type: String, default: '' },
  closed_at: { type: Date, default: null },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_cartons', timestamps: true, optimisticConcurrency: true });

cartonSchema.index({ po_id: 1, status: 1 });
module.exports = mongoose.model('FacCarton', cartonSchema);
