const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const Product = require('../../src/models/Product');
const Variant = require('../../src/models/Variant');
const Customer = require('../../src/models/Customer');
const Order = require('../../src/models/Order');
const OrderItem = require('../../src/models/OrderItem');
const Shipment = require('../../src/modules/warehouse/models/Shipment');
const AuditLog = require('../../src/modules/shared/audit/auditLog');
const shipmentRoutes = require('../../src/modules/warehouse/routes/shipmentRoutes');
const { errorHandler } = require('../../src/middleware/errorHandler');

const app = express();
app.use(express.json());
app.use('/api/v1/warehouse/shipments', shipmentRoutes);
app.use(errorHandler);

const makeToken = (user) => jwt.sign({
  id: user._id,
  aud: 'warehouse',
  token_version: user.token_version || 0,
}, process.env.JWT_SECRET);

describe('Warehouse customer shipments', () => {
  let mongo;
  let admin;
  let manager;
  let salesman;
  let order;
  let variant;
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    MONGODB_URI: process.env.MONGODB_URI,
    JWT_SECRET: process.env.JWT_SECRET,
  };

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongo.getUri('gie_inv');
    process.env.JWT_SECRET = 'customer-shipment-test-secret-at-least-32-chars';
    await Promise.all([
      User.init(),
      Product.init(),
      Variant.init(),
      Customer.init(),
      Order.init(),
      OrderItem.init(),
      Shipment.init(),
      AuditLog.init(),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
    [admin, manager, salesman] = await Promise.all([
      User.create({ username: 'shipment-admin', password: 'password', role: 'admin', name: 'Admin', portals: ['warehouse'] }),
      User.create({ username: 'shipment-manager', password: 'password', role: 'manager', name: 'Manager', portals: ['warehouse'] }),
      User.create({ username: 'shipment-salesman', password: 'password', role: 'salesman', name: 'Salesman', portals: ['warehouse'] }),
    ]);
    const customer = await Customer.create({ name: 'Shipment Buyer', phone: '9876543210', address: 'Buyer address' });
    const product = await Product.create({ style_code: 'SHIP-1', style_name: 'Shipment Tee', category: 'T-Shirt', brand: 'Brand', mrp: 100 });
    variant = await Variant.create({ product_id: product._id, color: 'Blue', size: 'M', barcode: 'SHIP-BLUE-M', stock: 5, reserved_stock: 0 });
    order = await Order.create({
      order_number: 'ORD-SHIP-1',
      customer_id: customer._id,
      salesman_id: salesman._id,
      status: 'partial',
    });
    await OrderItem.create({
      order_id: order._id,
      variant_id: variant._id,
      ordered_qty: 5,
      reserved_qty: 5,
      picked_qty: 4,
      status: 'short',
    });
  });

  const headers = (user, key) => ({
    Authorization: `Bearer ${makeToken(user)}`,
    'Idempotency-Key': key,
  });

  const payload = (qty = 3) => ({
    shipment_no: 'SHIPMENT-TEST-1',
    order_id: String(order._id),
    lr_no: 'LR-TEST-1',
    transporter: 'Local Transport',
    tracking_url: 'https://tracking.example.test/LR-TEST-1',
    cartons: ['CARTON-1'],
    lines: [{ variant_id: String(variant._id), qty }],
  });

  test('manager shipment creation is idempotent and cannot exceed picked quantities', async () => {
    const createKey = '00000000-0000-4000-8000-000000000001';
    const created = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(manager, createKey))
      .send(payload());
    expect(created.status).toBe(201);
    expect(created.body.shipment.status).toBe('PROCESSING');
    expect(created.body.shipment.create_request_hash).toBeUndefined();

    const replay = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(manager, createKey))
      .send(payload());
    expect(replay.status).toBe(200);
    expect(replay.body.shipment._id).toBe(created.body.shipment._id);

    const changedPayload = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(manager, createKey))
      .send(payload(2));
    expect(changedPayload.status).toBe(409);
    expect(changedPayload.body.code).toBe('IDEMPOTENCY_CONFLICT');

    const overPicked = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(manager, '00000000-0000-4000-8000-000000000002'))
      .send({ ...payload(2), shipment_no: 'SHIPMENT-TEST-2' });
    expect(overPicked.status).toBe(409);
    expect(overPicked.body.code).toBe('SHIPMENT_QTY_EXCEEDS_PICKED');

    const eligible = await request(app)
      .get('/api/v1/warehouse/shipments/eligible-orders')
      .set({ Authorization: `Bearer ${makeToken(manager)}` });
    expect(eligible.status).toBe(200);
    expect(eligible.body.orders[0].lines[0].available_qty).toBe(1);
  });

  test('shipment state is server-managed, role-restricted, audited and transition-checked', async () => {
    const invalidCreate = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(manager, '00000000-0000-4000-8000-000000000003'))
      .send({ ...payload(), status: 'DELIVERED' });
    expect(invalidCreate.status).toBe(400);

    const deniedCreate = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(salesman, '00000000-0000-4000-8000-000000000004'))
      .send(payload());
    expect(deniedCreate.status).toBe(403);

    const created = await request(app)
      .post('/api/v1/warehouse/shipments')
      .set(headers(admin, '00000000-0000-4000-8000-000000000005'))
      .send(payload());
    const shipmentId = created.body.shipment._id;

    const dispatchedKey = '00000000-0000-4000-8000-000000000006';
    const dispatched = await request(app)
      .patch(`/api/v1/warehouse/shipments/${shipmentId}/status`)
      .set(headers(manager, dispatchedKey))
      .send({ status: 'DISPATCHED' });
    expect(dispatched.status).toBe(200);
    expect(dispatched.body.shipment.status).toBe('DISPATCHED');
    expect(dispatched.body.shipment.dispatched_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const replay = await request(app)
      .patch(`/api/v1/warehouse/shipments/${shipmentId}/status`)
      .set(headers(manager, dispatchedKey))
      .send({ status: 'DISPATCHED' });
    expect(replay.status).toBe(200);
    expect(replay.body.shipment.status_history).toHaveLength(2);

    const conflict = await request(app)
      .patch(`/api/v1/warehouse/shipments/${shipmentId}/status`)
      .set(headers(manager, '00000000-0000-4000-8000-000000000007'))
      .send({ status: 'PARTIALLY_DISPATCHED' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('INVALID_STATUS_TRANSITION');

    const delivered = await request(app)
      .patch(`/api/v1/warehouse/shipments/${shipmentId}/status`)
      .set(headers(manager, '00000000-0000-4000-8000-000000000008'))
      .send({ status: 'DELIVERED' });
    expect(delivered.status).toBe(200);
    expect(delivered.body.shipment.delivered_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const auditRows = await mongoose.connection.db.collection('audit_logs')
      .find({ action: { $in: ['WH_SHIPMENT_CREATED', 'WH_SHIPMENT_STATUS_UPDATED'] } }).toArray();
    expect(auditRows).toHaveLength(3);
  });
});
