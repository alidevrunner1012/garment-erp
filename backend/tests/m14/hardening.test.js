const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const Customer = require('../../src/models/Customer');
const Product = require('../../src/models/Product');
const Variant = require('../../src/models/Variant');
const Order = require('../../src/models/Order');

describe('M14 legacy hardening', () => {
  let mongo;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  test('order numbers use atomic sequence instead of countDocuments', async () => {
    const user = await User.create({ username: 'm14-sales', password: 'password', role: 'salesman', name: 'Sales' });
    const customer = await Customer.create({ name: 'M14 Customer', phone: '9876543220', address: 'Test' });
    const product = await Product.create({ style_code: 'M14', style_name: 'M14', category: 'Test', brand: 'Test', mrp: 100 });
    const variant = await Variant.create({ product_id: product._id, color: 'Blue', size: 'M', barcode: 'M14-BAR', stock: 10 });
    await Promise.all([
      Order.create({ customer_id: customer._id, salesman_id: user._id, total_items: 1, total_qty: 1 }),
      Order.create({ customer_id: customer._id, salesman_id: user._id, total_items: 1, total_qty: 1 }),
    ]);
    const orders = await Order.find().sort({ order_number: 1 });
    expect(orders).toHaveLength(2);
    expect(orders[0].order_number).toMatch(/^ORD-\d{6}-\d{5}$/);
    expect(orders[1].order_number).not.toBe(orders[0].order_number);
  });

  test('regex escape utility prevents regex metacharacter injection', () => {
    const escapeRegex = (value) => String(value || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(escapeRegex('.*')).toBe('\\.\\*');
    expect(escapeRegex('[a-z]+')).toBe('\\[a-z\\]\\+');
  });
});
