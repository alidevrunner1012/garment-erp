const mongoose = require('mongoose');

const shortageSchema = new mongoose.Schema({
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  order_item_id: { type: mongoose.Schema.Types.ObjectId, ref: 'OrderItem', required: true },
  variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true, index: true },
  ordered_qty: { type: Number, required: true },
  picked_qty: { type: Number, required: true },
  shortage_qty: { type: Number, required: true },
  reason: { type: String, trim: true, maxlength: 500 },
  resolved: { type: Boolean, default: false },
  resolved_at: { type: Date },
  created_at: { type: Date, default: Date.now },
}, { timestamps: true });

shortageSchema.index({ variant_id: 1, resolved: 1 });
shortageSchema.index({ created_at: -1 });
module.exports = mongoose.model('Shortage', shortageSchema);
