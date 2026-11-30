const mongoose = require('mongoose');

const grnSchema = new mongoose.Schema({
  grn_no: { type: String, required: true, unique: true, maxlength: 32 },
  challan_no: { type: String, required: true, trim: true, maxlength: 16 },
  dispatch_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  status: { type: String, enum: ['DRAFT', 'SUBMITTED', 'POSTED', 'CANCELLED'], default: 'DRAFT', index: true },
  submitted_at: { type: Date, default: null },
  posted_at: { type: Date, default: null },
  lines: [{
    article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', default: null },
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', default: null },
    article: { type: String, trim: true, default: '' },
    colour: { type: String, trim: true, default: '' },
    size: { type: String, trim: true, default: '' },
    received_qty: { type: Number, required: true, min: 0 },
    damaged_qty: { type: Number, required: true, min: 0 },
    remarks: { type: String, trim: true, default: '' },
  }],
  amendments: [{
    reason: { type: String, required: true, maxlength: 2000 },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  }],
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { collection: 'wh_grns', timestamps: true, optimisticConcurrency: true });

grnSchema.index({ challan_no: 1, status: 1 });
module.exports = mongoose.model('WhGRN', grnSchema);
