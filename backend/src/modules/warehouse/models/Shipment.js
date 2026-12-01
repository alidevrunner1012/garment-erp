const mongoose = require('mongoose');

const shipmentSchema = new mongoose.Schema({
  shipment_no: { type: String, required: true, unique: true },
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  lr_no: { type: String, required: true, trim: true },
  transporter: { type: String, required: true, trim: true },
  tracking_url: { type: String, trim: true, default: '' },
  cartons: [{ type: String, trim: true }],
  dispatched_date: { type: String, default: null },
  delivered_date: { type: String, default: null },
  status: { type: String, enum: ['PROCESSING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'DELIVERED'], default: 'PROCESSING', index: true },
  create_idempotency_key: { type: String, unique: true, sparse: true, maxlength: 128 },
  create_request_hash: { type: String, select: false, default: null },
  status_history: [{
    status: { type: String, enum: ['PROCESSING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'DELIVERED'], required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    idempotency_key: { type: String, required: true, maxlength: 128 },
    createdAt: { type: Date, default: Date.now },
  }],
  lines: [{
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
    qty: { type: Number, required: true, min: 1 },
  }],
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { collection: 'wh_shipments', timestamps: true, optimisticConcurrency: true });

shipmentSchema.index({ order_id: 1, status: 1 });
module.exports = mongoose.model('WhShipment', shipmentSchema);
