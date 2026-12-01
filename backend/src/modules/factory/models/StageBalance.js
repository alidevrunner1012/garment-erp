const mongoose = require('mongoose');

const stageBalanceSchema = new mongoose.Schema({
  po_item_id: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true, index: true },
  colour: { type: String, required: true },
  size: { type: String, required: true },
  ordered: { type: Number, default: 0 },
  cut_ok: { type: Number, default: 0 },
  cut_rej: { type: Number, default: 0 },
  stitch_issued: { type: Number, default: 0 },
  stitch_ok: { type: Number, default: 0 },
  stitch_rej: { type: Number, default: 0 },
  stitch_pending: { type: Number, default: 0 },
  finish_received: { type: Number, default: 0 },
  finish_pass: { type: Number, default: 0 },
  finish_rej: { type: Number, default: 0 },
  finish_pending: { type: Number, default: 0 },
  qc_pass: { type: Number, default: 0 },
  qc_rej: { type: Number, default: 0 },
  qc_rework: { type: Number, default: 0 },
  qc_pending: { type: Number, default: 0 },
  packed: { type: Number, default: 0 },
  dispatched: { type: Number, default: 0 },
  balance_po: { type: Number, default: 0 },
}, { collection: 'fac_stage_balances', timestamps: true, optimisticConcurrency: true });

stageBalanceSchema.index({ po_id: 1, article_id: 1, colour: 1, size: 1 });
module.exports = mongoose.model('FacStageBalance', stageBalanceSchema);
