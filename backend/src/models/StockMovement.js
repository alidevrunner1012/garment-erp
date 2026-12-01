const mongoose = require('mongoose');

const stockMovementSchema = new mongoose.Schema({
  barcode: { type: String, required: true, index: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true, index: true },
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, required: true, min: 1 },
  previous_stock: { type: Number, required: true, min: 0 },
  new_stock: { type: Number, required: true, min: 0 },
  revision: { type: Number, default: 0 },
  action: { type: String, enum: ['STOCK_IN', 'STOCK_OUT'], required: true, index: true },
  performed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  reference: { type: String, trim: true, default: '' },
  batch_id: { type: String, trim: true },
  timestamp: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

stockMovementSchema.index(
  { batch_id: 1, variant_id: 1 },
  { unique: true, partialFilterExpression: { batch_id: { $type: 'string' } } },
);
stockMovementSchema.index({ action: 1, timestamp: -1 });

module.exports = mongoose.model('StockMovement', stockMovementSchema);
