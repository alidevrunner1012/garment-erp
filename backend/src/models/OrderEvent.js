const mongoose = require('mongoose');

const orderEventSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  event: { type: String, required: true, trim: true },
  status: { type: String, trim: true },
  actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  timestamp: { type: Date, default: Date.now },
}, { timestamps: true });

orderEventSchema.index({ order_id: 1, timestamp: 1 });
module.exports = mongoose.model('OrderEvent', orderEventSchema);
