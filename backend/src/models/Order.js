const mongoose = require('mongoose');
require('./Sequence');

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
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type)?.value;
    const yy = get('year').slice(-2);
    const mm = get('month');
    const dd = get('day');
    const key = `ORD-${yy}${mm}${dd}`;
    const sequence = await mongoose.model('Sequence').findOneAndUpdate(
      { _id: key },
      { $inc: { value: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    this.order_number = `ORD-${yy}${mm}${dd}-${String(sequence.value).padStart(5, '0')}`;
  }
  next();
});

orderSchema.index({ createdAt: -1 });
module.exports = mongoose.model('Order', orderSchema);
