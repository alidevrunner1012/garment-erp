const mongoose = require('mongoose');

const jobWorkSchema = new mongoose.Schema({
  challan_no: { type: String, required: true, unique: true },
  contractor_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  bundle_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FacCuttingBundle' }],
  issued_quantity: { type: Number, required: true, min: 0 },
  ok_quantity: { type: Number, default: 0, min: 0 },
  rejected_quantity: { type: Number, default: 0, min: 0 },
  approved_short_quantity: { type: Number, default: 0, min: 0 },
  pending_quantity: { type: Number, required: true, min: 0 },
  rate_per_piece_paise: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['ISSUE', 'PARTIAL_RECEIPT', 'COMPLETED', 'CANCELLED'], default: 'ISSUE' },
  expected_return_date: { type: String, default: null },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_job_challans', timestamps: true, optimisticConcurrency: true });

jobWorkSchema.index({ contractor_id: 1, status: 1 });
module.exports = mongoose.model('FacJobChallan', jobWorkSchema);
