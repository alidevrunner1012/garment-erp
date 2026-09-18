const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3, maxlength: 30 },
  password: { type: String, required: true, minlength: 4, select: false },
  role: { type: String, enum: ['admin', 'manager', 'salesman', 'picker'], required: true },
  name: { type: String, required: true, trim: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.matchPassword = async function (entered) {
  return bcrypt.compare(entered, this.password);
};

userSchema.index({ role: 1 });
module.exports = mongoose.model('User', userSchema);
