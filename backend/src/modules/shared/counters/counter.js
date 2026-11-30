const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  sequence: { type: Number, required: true, default: 0, min: 0 },
}, { collection: 'atomic_counters', timestamps: false });

module.exports = mongoose.model('AtomicCounter', counterSchema);
