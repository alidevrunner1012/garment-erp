const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');

process.env.JWT_SECRET = 'characterization-test-secret';
process.env.JWT_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';

const User = require('../../src/models/User');
const Customer = require('../../src/models/Customer');
const Product = require('../../src/models/Product');
const Variant = require('../../src/models/Variant');
const Order = require('../../src/models/Order');
const OrderItem = require('../../src/models/OrderItem');
const Shortage = require('../../src/models/Shortage');
const StockLedger = require('../../src/models/StockLedger');
const { createOrder, submitPick } = require('../../src/services/orderService');
const { adjustStock } = require('../../src/services/stockService');

describe('Warehouse legacy characterization suite', () => {
  let mongo;
  let app;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(mongo.getUri());

    app = express();
    app.use(express.json());
    app.use('/api/auth', require('../../src/routes/authRoutes'));
    app.use('/api/reports', require('../../src/routes/reportRoutes'));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
  });

  test.each(['admin', 'manager', 'salesman', 'picker'])(
    'legacy login returns a token and user for %s',
    async (role) => {
      await User.create({
        username: `${role}-user`,
        password: 'password',
        role,
        name: `${role} user`,
      });

      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: `${role}-user`, password: 'password' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.token).toEqual(expect.any(String));
      expect(response.body.user.role).toBe(role);
      expect(response.body.user.password).toBeUndefined();

      const payload = jwt.verify(response.body.token, process.env.JWT_SECRET);
      expect(payload.id).toBe(String(response.body.user._id));
      expect(payload.aud).toBe('warehouse');
    },
  );

  test('login rejects missing credentials and invalid passwords with legacy responses', async () => {
    const missing = await request(app).post('/api/auth/login').send({});
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({
      success: false,
      message: 'Username and password required',
    });

    const invalid = await request(app)
      .post('/api/auth/login')
      .send({ username: 'nobody', password: 'wrong' });
    expect(invalid.status).toBe(401);
    expect(invalid.body).toEqual({
      success: false,
      message: 'Invalid credentials',
    });
  });

  test('order creation reserves available stock atomically', async () => {
    const salesman = await User.create({
      username: 'sales',
      password: 'password',
      role: 'salesman',
      name: 'Sales User',
    });
    const customer = await Customer.create({
      name: 'Test Customer',
      phone: '9876543210',
      address: 'Test Address',
    });
    const product = await Product.create({
      style_code: 'CHAR-1',
      style_name: 'Characterization Shirt',
      category: 'Shirts',
      brand: 'Test',
      mrp: 100,
    });
    const variant = await Variant.create({
      product_id: product._id,
      color: 'Blue',
      size: 'M',
      barcode: 'CHAR-BARCODE',
      stock: 10,
      reserved_stock: 0,
    });

    const order = await createOrder({
      customerId: customer._id,
      salesmanId: salesman._id,
      items: [{ variantId: variant._id, qty: 7 }],
      notes: 'characterization',
    });
    const updatedVariant = await Variant.findById(variant._id);
    const item = await OrderItem.findOne({ order_id: order._id });

    expect(order.status).toBe('pending');
    expect(updatedVariant.reserved_stock).toBe(7);
    expect(updatedVariant.stock).toBe(10);
    expect(item.ordered_qty).toBe(7);
    expect(item.reserved_qty).toBe(7);
    expect(item.backorder_qty).toBe(0);
  });

  test('pick deducts stock and creates a shortage for a partial pick', async () => {
    const picker = await User.create({
      username: 'picker',
      password: 'password',
      role: 'picker',
      name: 'Picker User',
    });
    const salesman = await User.create({
      username: 'salesman',
      password: 'password',
      role: 'salesman',
      name: 'Salesman User',
    });
    const customer = await Customer.create({
      name: 'Partial Customer',
      phone: '9876543211',
      address: 'Test Address',
    });
    const product = await Product.create({
      style_code: 'CHAR-2',
      style_name: 'Partial Shirt',
      category: 'Shirts',
      brand: 'Test',
      mrp: 100,
    });
    const variant = await Variant.create({
      product_id: product._id,
      color: 'Red',
      size: 'L',
      barcode: 'CHAR-PARTIAL',
      stock: 10,
      reserved_stock: 5,
    });
    const order = await Order.create({
      customer_id: customer._id,
      salesman_id: salesman._id,
      status: 'pending',
      total_items: 1,
      total_qty: 5,
    });
    const item = await OrderItem.create({
      order_id: order._id,
      variant_id: variant._id,
      ordered_qty: 5,
      reserved_qty: 5,
      picked_qty: 0,
      status: 'pending',
    });

    const result = await submitPick({
      orderId: order._id,
      pickerId: picker._id,
      actorRole: 'picker',
      picks: [{ orderItemId: item._id, pickedQty: 3 }],
      shortageReason: 'Insufficient warehouse quantity',
    });

    const updatedVariant = await Variant.findById(variant._id);
    const updatedItem = await OrderItem.findById(item._id);
    const updatedOrder = await Order.findById(order._id);
    const shortage = await Shortage.findOne({ order_id: order._id });

    expect(result.orderStatus).toBe('partial');
    expect(updatedVariant.stock).toBe(7);
    expect(updatedVariant.reserved_stock).toBe(0);
    expect(updatedItem.picked_qty).toBe(3);
    expect(updatedItem.status).toBe('short');
    expect(updatedOrder.status).toBe('partial');
    expect(shortage.shortage_qty).toBe(2);
  });

  test('manual stock adjustment records before and after stock in the ledger', async () => {
    const admin = await User.create({
      username: 'adjust-admin',
      password: 'password',
      role: 'admin',
      name: 'Adjustment Admin',
    });
    const product = await Product.create({
      style_code: 'CHAR-3',
      style_name: 'Adjustment Shirt',
      category: 'Shirts',
      brand: 'Test',
      mrp: 100,
    });
    const variant = await Variant.create({
      product_id: product._id,
      color: 'Green',
      size: 'S',
      barcode: 'CHAR-ADJUST',
      stock: 10,
      reserved_stock: 0,
    });

    await adjustStock(variant._id, 8, 'Characterization adjustment', admin._id);

    const updated = await Variant.findById(variant._id);
    const ledger = await StockLedger.findOne({ variant_id: variant._id });
    expect(updated.stock).toBe(8);
    expect(updated.stock_revision).toBe(1);
    expect(ledger.type).toBe('MANUAL_ADJUST');
    expect(ledger.qty_change).toBe(-2);
    expect(ledger.stock_before).toBe(10);
    expect(ledger.stock_after).toBe(8);
  });

  test('dashboard report remains accessible to admin and manager only', async () => {
    const users = {};
    for (const [role, username] of [
      ['admin', 'report-admin'],
      ['manager', 'report-manager'],
      ['salesman', 'report-salesman'],
    ]) {
      users[role] = await User.create({
        username,
        password: 'password',
        role,
        name: role,
      });
    }

    for (const role of ['admin', 'manager']) {
      const token = jwt.sign({ id: users[role]._id }, process.env.JWT_SECRET);
      const response = await request(app)
        .get('/api/reports/dashboard')
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.stats).toEqual(expect.objectContaining({
        totalOrders: 0,
        todayOrders: 0,
        pendingOrders: 0,
        totalVariants: 0,
      }));
    }

    const salesmanToken = jwt.sign(
      { id: users.salesman._id },
      process.env.JWT_SECRET,
    );
    const forbidden = await request(app)
      .get('/api/reports/dashboard')
      .set('Authorization', `Bearer ${salesmanToken}`);
    expect(forbidden.status).toBe(403);
  });
});
