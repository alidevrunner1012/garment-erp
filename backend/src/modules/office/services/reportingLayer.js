const mongoose = require('mongoose');

const cache = new Map();

const timeout = (promise, ms = 5000) => Promise.race([
  promise,
  new Promise((resolve) => setTimeout(() => resolve({ __timeout: true }), ms)),
]);

const adapters = {
  warehouse: async () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('Warehouse unavailable');
    const [variants, orders, shipments] = await Promise.all([
      db.collection('variants').countDocuments({ active: true }),
      db.collection('orders').countDocuments({}),
      db.collection('wh_shipments').countDocuments({}),
    ]);
    return { totalStockSkus: variants, orders, shipments };
  },
  factory: async () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('Factory unavailable');
    const [pos, qc, dispatches] = await Promise.all([
      db.collection('fac_pos').countDocuments({ status: { $nin: ['CANCELLED', 'CLOSED'] } }),
      db.collection('fac_stage_balances').aggregate([{ $group: { _id: null, qc: { $sum: '$qc_pass' } } }]).toArray(),
      db.collection('fac_dispatches').countDocuments({ status: 'DISPATCHED' }),
    ]);
    return { activePos: pos, qcApprovedQty: qc[0]?.qc || 0, dispatches };
  },
  customer: async () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('Customer unavailable');
    const [customers, requests] = await Promise.all([
      db.collection('cp_users').countDocuments({}),
      db.collection('cp_order_requests').countDocuments({}),
    ]);
    return { customers, requests };
  },
};

const getSource = async (source) => {
  const cached = cache.get(source);
  if (cached && Date.now() - cached.at < 60000) return cached.value;
  let value;
  let status = 'live';
  try {
    value = await timeout(adapters[source]());
    if (value?.__timeout) {
      value = null;
      status = 'unavailable';
    }
  } catch (_error) {
    value = null;
    status = 'unavailable';
  }
  const envelope = {
    source,
    as_of: new Date().toISOString(),
    status,
    data: value,
  };
  cache.set(source, { at: Date.now(), value: envelope });
  return envelope;
};

const getDashboard = async () => {
  const entries = await Promise.allSettled(['warehouse', 'factory', 'customer'].map(getSource));
  return entries.map((entry) => entry.status === 'fulfilled'
    ? entry.value
    : { source: 'unknown', as_of: new Date().toISOString(), status: 'unavailable', data: null });
};

module.exports = { getDashboard, getSource, adapters };
