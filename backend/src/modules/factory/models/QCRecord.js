const mongoose = require('mongoose');

const qcRecordSchema = new mongoose.Schema({
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  decision: { type: String, enum: ['PASS', 'REJECT', 'REWORK'], required: true },
  quantity: { type: Number, required: true, min: 0 },
  defects: [{ code: { type: String }, severity: { type: String }, quantity: { type: Number, min: 0 } }],
  rework_quantity: { type: Number, default: 0, min: 0 },
  inspector_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  inspection_date: { type: String, required: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_qc_records', timestamps: true, immutable: true });

qcRecordSchema.index({ po_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacQCRecord', qcRecordSchema);
