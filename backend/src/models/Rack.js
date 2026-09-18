const mongoose = require('mongoose');

const rackSchema = new mongoose.Schema({
  rack_code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  location_desc: { type: String, required: true },
  zone: { type: String, trim: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

rackSchema.index({ rack_code: 1 });
module.exports = mongoose.model('Rack', rackSchema);
