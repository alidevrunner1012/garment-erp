const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  style_code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  style_name: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  brand: { type: String, required: true, trim: true },
  mrp: { type: Number, required: true, min: 0 },
  cost_price: { type: Number, min: 0, default: null },
  size: { type: String, trim: true, default: '' },
  image: { type: String, default: '' },
  active: { type: Boolean, default: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

productSchema.index({ style_name: 'text', brand: 'text', category: 'text' });
module.exports = mongoose.model('Product', productSchema);
