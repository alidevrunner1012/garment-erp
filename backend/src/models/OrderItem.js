const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
  ordered_qty: { type: Number, required: true, min: 1 },
  reserved_qty: { type: Number, min: 0 },
  backorder_qty: { type: Number, min: 0, default: 0 },
  picked_qty: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['pending', 'picking', 'picked', 'short'], default: 'pending' },
}, { timestamps: true });

orderItemSchema.index({ order_id: 1, variant_id: 1 });
module.exports = mongoose.model('OrderItem', orderItemSchema);
