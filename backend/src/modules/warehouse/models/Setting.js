const mongoose = require('mongoose');

const warehouseSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { collection: 'wh_settings', timestamps: true });

module.exports = mongoose.model('WhSetting', warehouseSettingSchema);
