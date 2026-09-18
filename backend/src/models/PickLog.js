const mongoose = require('mongoose');

const pickLogSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  order_item_id: { type: mongoose.Schema.Types.ObjectId, ref: 'OrderItem', required: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
  picked_qty: { type: Number, required: true, min: 0 },
  picker_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  timestamp: { type: Date, default: Date.now },
  notes: { type: String },
}, { timestamps: true });

pickLogSchema.index({ picker_id: 1, timestamp: -1 });
pickLogSchema.index({ order_id: 1, timestamp: -1 });
module.exports = mongoose.model('PickLog', pickLogSchema);
