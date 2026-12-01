const mongoose = require('mongoose');

const productImageSchema = new mongoose.Schema({
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  storage_key: { type: String, required: true, unique: true },
  mime_type: { type: String, enum: ['image/webp'], required: true },
  size_bytes: { type: Number, required: true, min: 1 },
  width: { type: Number, required: true, min: 1 },
  height: { type: Number, required: true, min: 1 },
  alt_text: { type: String, trim: true, default: '' },
  is_primary: { type: Boolean, default: false },
  source_hash: { type: String, default: null },
  uploaded_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

productImageSchema.index({ product_id: 1, is_primary: -1, createdAt: 1 });
productImageSchema.index(
  { product_id: 1 },
  { unique: true, partialFilterExpression: { is_primary: true } },
);
productImageSchema.index(
  { product_id: 1, source_hash: 1 },
  { unique: true, partialFilterExpression: { source_hash: { $type: 'string' } } },
);

module.exports = mongoose.model('ProductImage', productImageSchema);
