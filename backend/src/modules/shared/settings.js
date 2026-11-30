const mongoose = require('mongoose');
const settingsCache = new Map();

const settingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { collection: 'shared_settings', timestamps: true });

const Setting = mongoose.model('Setting', settingsSchema);

const getSetting = async (key, fallback = null) => {
  if (settingsCache.has(key)) return settingsCache.get(key);
  const setting = await Setting.findOne({ key }).lean();
  const value = setting ? setting.value : fallback;
  settingsCache.set(key, value);
  return value;
};

const setSetting = async (key, value, updatedBy) => {
  const setting = await Setting.findOneAndUpdate(
    { key },
    { $set: { value, updatedBy } },
    { new: true, upsert: true, runValidators: true },
  );
  settingsCache.set(key, setting.value);
  return setting;
};

const clearSettingsCache = () => settingsCache.clear();

module.exports = { Setting, getSetting, setSetting, clearSettingsCache };
