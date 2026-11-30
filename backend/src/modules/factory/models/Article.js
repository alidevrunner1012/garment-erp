const mongoose = require('mongoose');

const articleSchema = new mongoose.Schema({
  article_no: { type: String, required: true, unique: true, trim: true, uppercase: true },
  description: { type: String, required: true, trim: true },
  hsn: { type: String, trim: true, default: '' },
  category: { type: String, required: true, trim: true },
  unit: { type: String, required: true, trim: true },
  warehouse_product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  is_deleted: { type: Boolean, default: false, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_articles', timestamps: true, optimisticConcurrency: true });

articleSchema.index({ category: 1, is_deleted: 1 });
module.exports = mongoose.model('FacArticle', articleSchema);
