const mongoose = require('mongoose');

const bomSchema = new mongoose.Schema({
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true, index: true },
  version: { type: Number, required: true, min: 1 },
  fabric_consumption: [{
    fabric_quality_id: { type: mongoose.Schema.Types.ObjectId, required: true },
    consumption_by_size: [{ size: { type: String, required: true }, quantity_base: { type: Number, required: true, min: 0 } }],
    wastage_percent: { type: Number, default: 0, min: 0 },
  }],
  accessories: [{
    accessory_item_id: { type: mongoose.Schema.Types.ObjectId, required: true },
    quantity_per_piece_base: { type: Number, required: true, min: 0 },
  }],
  idempotency_key: { type: String, unique: true, sparse: true, maxlength: 128 },
  request_hash: { type: String, select: false, default: null },
  is_deleted: { type: Boolean, default: false },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_boms', timestamps: true, optimisticConcurrency: true });

bomSchema.index({ article_id: 1, version: 1 }, { unique: true });
module.exports = mongoose.model('FacBOM', bomSchema);
