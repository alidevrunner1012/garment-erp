const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  order_number: { type: String, unique: true },
  customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
  salesman_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['pending', 'picking', 'picked', 'verification', 'partial', 'verified', 'completed', 'cancelled'], default: 'pending', index: true },
  total_items: { type: Number, default: 0 },
  total_qty: { type: Number, default: 0 },
  notes: { type: String, trim: true },
  assigned_picker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verification_scans: [{
    barcode: { type: String, trim: true },
    scanned_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    scanned_at: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

orderSchema.pre('save', async function (next) {
  if (!this.order_number) {
    const count = await mongoose.model('Order').countDocuments();
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    this.order_number = `ORD-${yy}${mm}${dd}-${String(count + 1).padStart(5, '0')}`;
  }
  next();
});

orderSchema.index({ createdAt: -1 });
module.exports = mongoose.model('Order', orderSchema);
