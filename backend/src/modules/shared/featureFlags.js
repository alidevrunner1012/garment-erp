const mongoose = require('mongoose');

const flagSchema = new mongoose.Schema({
  portal: { type: String, enum: ['warehouse', 'factory', 'customer', 'office'], required: true, unique: true },
  enabled: { type: Boolean, default: false },
  maintenance: { type: Boolean, default: false },
}, { collection: 'shared_feature_flags', timestamps: true });

const FeatureFlag = mongoose.model('FeatureFlag', flagSchema);

const DEFAULT_FLAGS = Object.freeze({
  warehouse: { enabled: true, maintenance: false },
  factory: { enabled: true, maintenance: false },
  customer: { enabled: false, maintenance: false },
  office: { enabled: false, maintenance: false },
});

const getPublicPortals = async () => {
  const flags = await FeatureFlag.find({
    portal: { $in: ['warehouse', 'factory', 'customer', 'office'] },
  }).lean();
  const byPortal = new Map(flags.map((flag) => [flag.portal, flag]));
  return Object.fromEntries(Object.entries(DEFAULT_FLAGS).map(([portal, fallback]) => {
    const flag = byPortal.get(portal);
    return [portal, {
      enabled: flag ? flag.enabled : fallback.enabled,
      maintenance: flag ? flag.maintenance : fallback.maintenance,
    }];
  }));
};

module.exports = { FeatureFlag, DEFAULT_FLAGS, getPublicPortals };
