const mongoose = require('mongoose');

const poLineSchema = new mongoose.Schema({
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true },
  description: { type: String, trim: true, default: '' },
  hsn: { type: String, trim: true, default: '' },
  rate_per_piece_paise: { type: Number, required: true, min: 0 },
  matrix: [{
    colour: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
  }],
  ordered_quantity: { type: Number, required: true, min: 0 },
  cut_quantity: { type: Number, default: 0, min: 0 },
  line_total_paise: { type: Number, required: true, min: 0 },
}, { _id: true });

const buyerPOSchema = new mongoose.Schema({
  po_number: { type: String, required: true, unique: true, trim: true, maxlength: 32 },
  buyer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyer', required: true, index: true },
  buyer_po_no: { type: String, required: true, trim: true },
  po_date: { type: String, required: true },
  delivery_date: { type: String, required: true },
  payment_terms: { type: String, trim: true, default: '' },
  dispatch_tolerance_percent: { type: Number, default: 3, min: 0 },
  buyer_instructions: { type: String, trim: true, default: '' },
  planned_milestones: { type: mongoose.Schema.Types.Mixed, default: null },
  lines: { type: [poLineSchema], required: true },
  total_quantity: { type: Number, required: true, min: 0 },
  total_value_paise: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'PARTIALLY_DISPATCHED', 'COMPLETED', 'CLOSED', 'ON_HOLD', 'CANCELLED'],
    default: 'DRAFT',
    index: true,
  },
  revisions: [{
    revision: { type: Number, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    reason: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    idempotency_key: { type: String, default: null },
    request_hash: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
  }],
  status_history: [{
    status: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  }],
  hold_status: { type: String, default: null },
  create_idempotency_key: { type: String, unique: true, sparse: true, maxlength: 128 },
  create_request_hash: { type: String, select: false, default: null },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_pos', timestamps: true, optimisticConcurrency: true });

buyerPOSchema.index({ buyer_id: 1, buyer_po_no: 1 }, { unique: true });
buyerPOSchema.index({ delivery_date: 1, status: 1 });
buyerPOSchema.index({ 'revisions.idempotency_key': 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('FacBuyerPO', buyerPOSchema);
