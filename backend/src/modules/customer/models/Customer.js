const mongoose = require('mongoose');

const customerUserSchema = new mongoose.Schema({
  company_name: { type: String, required: true, trim: true },
  contact_person: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, unique: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  billing_address: { type: String, required: true, trim: true },
  shipping_address: { type: String, required: true, trim: true },
  gst: { type: String, trim: true, uppercase: true, default: '' },
  password: { type: String, required: true, select: false },
  status: { type: String, enum: ['PENDING', 'ACTIVE', 'REJECTED'], default: 'PENDING', index: true },
  token_version: { type: Number, default: 0, min: 0 },
  warehouse_customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  account_owner_salesman_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  can_view_prices: { type: Boolean, default: false },
  reset_token_hash: { type: String, default: null, select: false },
  reset_token_expires: { type: Date, default: null, select: false },
}, { collection: 'cp_users', timestamps: true });

customerUserSchema.pre('save', async function (next) {
  if (this.isModified('password') && !/^\$2[aby]\$/.test(this.password)) {
    const bcrypt = require('bcryptjs');
    this.password = await bcrypt.hash(this.password, 12);
  }
  next();
});

module.exports = mongoose.model('CpUser', customerUserSchema);
