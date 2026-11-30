const mongoose = require('mongoose');

const stageLedgerSchema = new mongoose.Schema({
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  stage: { type: String, required: true, index: true },
  quantity: { type: Number, required: true },
  bundle_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  carton_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  challan_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  reason: { type: String, trim: true, default: '' },
  idempotency_key: { type: String, default: null, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_stage_ledger', timestamps: true, immutable: true });

stageLedgerSchema.index({ po_item_id: 1, createdAt: -1 });
stageLedgerSchema.index({ stage: 1, createdAt: -1 });
module.exports = mongoose.model('FacStageLedger', stageLedgerSchema);
