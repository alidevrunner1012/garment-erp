const mongoose = require('mongoose');

const priceListSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  is_default: { type: Boolean, default: false, index: true },
  customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'CpUser', default: null, index: true },
  lines: [{
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
    price_paise: { type: Number, required: true, min: 0 },
  }],
  is_deleted: { type: Boolean, default: false },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'cp_price_lists', timestamps: true, optimisticConcurrency: true });

priceListSchema.index({ is_default: 1, customer_id: 1 });
module.exports = mongoose.model('CpPriceList', priceListSchema);
