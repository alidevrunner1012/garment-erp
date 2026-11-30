const mongoose = require('mongoose');

const accessorySchema = new mongoose.Schema({
  item_code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true },
  unit_scale: { type: Number, required: true, min: 1 },
  unit_name: { type: String, required: true, trim: true },
  reorder_level_base: { type: Number, default: 0, min: 0 },
  balance_base: { type: Number, default: 0, min: 0 },
  is_deleted: { type: Boolean, default: false },
}, { collection: 'fac_accessories', timestamps: true, optimisticConcurrency: true });

accessorySchema.index({ balance_base: 1, reorder_level_base: 1 });
module.exports = mongoose.model('FacAccessory', accessorySchema);
