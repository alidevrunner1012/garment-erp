const mongoose = require('mongoose');

const stockLedgerSchema = new mongoose.Schema({
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true, index: true },
  type: { type: String, enum: ['OPENING_BALANCE', 'PICK_DEDUCT', 'MANUAL_ADJUST', 'RECON_ADJUST', 'INBOUND'], required: true, index: true },
  qty_change: { type: Number, required: true },
  stock_before: { type: Number, required: true },
  stock_after: { type: Number, required: true },
  revision: { type: Number, default: 0 },
  ref_type: { type: String, default: '' },
  ref_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  reason: { type: String, trim: true, default: '' },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  created_at: { type: Date, default: Date.now, index: true },
});

stockLedgerSchema.index({ variant_id: 1, created_at: -1 });
stockLedgerSchema.index({ variant_id: 1, revision: 1 }, { unique: true });
stockLedgerSchema.index({ ref_type: 1, ref_id: 1 });
module.exports = mongoose.model('StockLedger', stockLedgerSchema);
