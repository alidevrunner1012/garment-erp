const mongoose = require('mongoose');

const orderRequestSchema = new mongoose.Schema({
  request_no: { type: String, required: true, unique: true, maxlength: 32 },
  customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'CpUser', required: true, index: true },
  lines: [{
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
    requested_qty: { type: Number, required: true, min: 1 },
    confirmed_qty: { type: Number, required: true, min: 0, default: 0 },
  }],
  status: { type: String, enum: ['SUBMITTED', 'UNDER_REVIEW', 'CONFIRMED', 'PROCESSING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'DELIVERED', 'CANCELLED'], default: 'SUBMITTED', index: true },
  linked_warehouse_order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  rejection_reason: { type: String, trim: true, maxlength: 2000, default: '' },
  status_history: [{
    status: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' },
    idempotency_key: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
  }],
}, { collection: 'cp_order_requests', timestamps: true, optimisticConcurrency: true });

orderRequestSchema.index({ customer_id: 1, status: 1 });
module.exports = mongoose.model('CpOrderRequest', orderRequestSchema);
