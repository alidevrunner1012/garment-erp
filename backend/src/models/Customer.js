const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, unique: true, match: [/^\d{10}$/, 'Phone must be 10 digits'] },
  address: { type: String, required: true },
  gst: { type: String, default: null },
  active: { type: Boolean, default: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

customerSchema.index({ name: 'text', phone: 1 });
module.exports = mongoose.model('Customer', customerSchema);
