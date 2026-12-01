const mongoose = require('mongoose');
const User = require('../../models/User');
const Product = require('../../models/Product');
const Variant = require('../../models/Variant');
const CpUser = require('../customer/models/Customer');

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
  const connected = mongoose.connection.readyState === 1;
  const flags = connected ? await FeatureFlag.find({
    portal: { $in: ['warehouse', 'factory', 'customer', 'office'] },
  }).lean() : [];
  const byPortal = new Map(flags.map((flag) => [flag.portal, flag]));
  const setup = connected ? await Promise.all([
    Promise.all([
      User.exists({ role: 'admin', active: true }),
      Product.exists({ active: true }),
      Variant.exists({ active: true }),
    ]).then(([admin, product, variant]) => ({
      warehouse: admin && product && variant ? null : 'warehouse_demo_data_required',
    })),
    User.exists({ role: 'factory', factory_roles: 'factory_admin', active: true })
      .then((user) => ({ factory: user ? null : 'factory_admin_required' })),
    CpUser.exists({ status: 'ACTIVE' }).then((user) => ({ customer: user ? null : 'active_customer_required' })),
    User.exists({ role: 'manager', portals: 'office', active: true })
      .then((user) => ({ office: user ? null : 'office_manager_grant_required' })),
  ]) : [];
  const setupReasons = Object.assign(
    { warehouse: 'database_not_ready', factory: 'database_not_ready', customer: 'database_not_ready', office: 'database_not_ready' },
    ...setup,
  );
  return Object.fromEntries(Object.entries(DEFAULT_FLAGS).map(([portal, fallback]) => {
    const flag = byPortal.get(portal);
    const enabled = flag ? flag.enabled : fallback.enabled;
    const maintenance = flag ? flag.maintenance : fallback.maintenance;
    const reason = setupReasons[portal];
    const status = maintenance
      ? 'maintenance'
      : !enabled
        ? 'not_enabled'
        : reason
          ? 'setup_required'
          : 'available';
    return [portal, { enabled, maintenance, status, reason: status === 'setup_required' ? reason : null }];
  }));
};

module.exports = { FeatureFlag, DEFAULT_FLAGS, getPublicPortals };
