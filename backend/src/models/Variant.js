const mongoose = require('mongoose');

const variantSchema = new mongoose.Schema({
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  color: { type: String, required: true, trim: true },
  size: { type: String, required: true, trim: true },
  barcode: { type: String, required: true, unique: true, trim: true, index: true },
  stock: { type: Number, default: 0, min: 0 },
  stock_revision: { type: Number, default: 0, min: 0 },
  reserved_stock: { type: Number, default: 0, min: 0 },
  low_stock_threshold: { type: Number, default: 10 },
  rack_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Rack', default: null },
  active: { type: Boolean, default: true },
}, { timestamps: true });

variantSchema.virtual('available_stock').get(function () {
  return Math.max(0, this.stock - this.reserved_stock);
});
variantSchema.virtual('is_low_stock').get(function () {
  return this.available_stock <= this.low_stock_threshold;
});
variantSchema.set('toJSON', { virtuals: true });
variantSchema.set('toObject', { virtuals: true });
variantSchema.index({ product_id: 1, color: 1, size: 1 }, { unique: true });

module.exports = mongoose.model('Variant', variantSchema);
