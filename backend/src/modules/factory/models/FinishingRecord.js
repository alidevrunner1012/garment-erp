const mongoose = require('mongoose');

const finishingRecordSchema = new mongoose.Schema({
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  received_quantity: { type: Number, default: 0, min: 0 },
  passed_quantity: { type: Number, default: 0, min: 0 },
  rejected_quantity: { type: Number, default: 0, min: 0 },
  pending_quantity: { type: Number, default: 0, min: 0 },
  checkpoints: { type: mongoose.Schema.Types.Mixed, default: {} },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_finishing_records', timestamps: true, optimisticConcurrency: true });

module.exports = mongoose.model('FacFinishingRecord', finishingRecordSchema);
