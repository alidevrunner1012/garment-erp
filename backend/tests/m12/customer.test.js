const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const CpUser = require('../../src/modules/customer/models/Customer');
const CpOrderRequest = require('../../src/modules/customer/models/OrderRequest');
const WhSetting = require('../../src/modules/warehouse/models/Setting');
const Variant = require('../../src/models/Variant');
const Product = require('../../src/models/Product');
const User = require('../../src/models/User');
const customerAuthRoutes = require('../../src/modules/customer/routes/authRoutes');
const { getSaleableCatalogue } = require('../../src/modules/customer/services/catalogueService');
const { submitRequest, cancelRequest, confirmRequest } = require('../../src/modules/customer/services/requestService');
const {
  registerCustomer,
  requestPasswordReset,
  resetPassword,
  approveCustomer,
  loginCustomer,
  requireCustomer,
} = require('../../src/modules/customer/services/authService');
const crypto = require('crypto');

const authApp = express();
authApp.use(express.json());
authApp.use('/api/v1/customer/auth', customerAuthRoutes);

const warehouseToken = (user) => jwt.sign({
  id: user._id,
  aud: 'warehouse',
  token_version: user.token_version || 0,
}, process.env.JWT_SECRET);

describe('M12 Customer portal', () => {
  let mongo;
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    MONGODB_URI: process.env.MONGODB_URI,
    JWT_SECRET: process.env.JWT_SECRET,
    CUSTOMER_RESET_URL: process.env.CUSTOMER_RESET_URL,
  };
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    process.env.NODE_ENV = 'development';
    process.env.MONGODB_URI = mongo.getUri('gie_inv');
    process.env.JWT_SECRET = 'm12-customer-secret-at-least-32-chars';
    await Promise.all([
      mongoose.connection.createCollection('cp_users').catch(() => {}),
      mongoose.connection.createCollection('cp_order_requests').catch(() => {}),
      mongoose.connection.createCollection('wh_settings').catch(() => {}),
      mongoose.connection.createCollection('variants').catch(() => {}),
      mongoose.connection.createCollection('products').catch(() => {}),
      mongoose.connection.createCollection('customers').catch(() => {}),
      mongoose.connection.createCollection('orders').catch(() => {}),
      mongoose.connection.createCollection('orderitems').catch(() => {}),
      mongoose.connection.createCollection('orderevents').catch(() => {}),
      mongoose.connection.createCollection('audit_logs').catch(() => {}),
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
  });

  test('catalogue fails closed when saleable source is unset and DTO hides stock internals', async () => {
    const customer = await CpUser.create({
      company_name: 'Test Buyer',
      contact_person: 'Buyer',
      mobile: '9876543210',
      email: 'buyer@example.com',
      billing_address: 'Billing',
      shipping_address: 'Shipping',
      password: 'password123',
      status: 'ACTIVE',
    });
    const result = await getSaleableCatalogue({ customer });
    expect(result.failClosed).toBe(true);
    expect(result.items).toEqual([]);

    await WhSetting.create({ key: 'saleable_source', value: 'warehouse_available' });
    await WhSetting.create({ key: 'display_mode', value: 'exact' });
    const product = await Product.create({ style_code: 'CP1', style_name: 'Customer Tee', category: 'T-Shirt', brand: 'Brand', mrp: 100 });
    await Variant.create({ product_id: product._id, color: 'Blue', size: 'M', barcode: 'CP-BARCODE', stock: 5, reserved_stock: 2 });
    const catalogue = await getSaleableCatalogue({ customer });
    expect(catalogue.items).toHaveLength(1);
    const json = JSON.stringify(catalogue.items[0]);
    expect(json).not.toContain('barcode');
    expect(json).not.toContain('reserved_stock');
    expect(json).not.toContain('raw stock');
  });

  test('another customer cannot cancel an order request', async () => {
    const first = await CpUser.create({ company_name: 'One', contact_person: 'A', mobile: '9876543211', email: 'one@example.com', billing_address: 'A', shipping_address: 'A', password: 'password123', status: 'ACTIVE' });
    const second = await CpUser.create({ company_name: 'Two', contact_person: 'B', mobile: '9876543212', email: 'two@example.com', billing_address: 'B', shipping_address: 'B', password: 'password123', status: 'ACTIVE' });
    const request = await submitRequest({ customerId: first._id, lines: [{ variant_id: new mongoose.Types.ObjectId(), requested_qty: 1 }], idempotencyKey: null });
    await expect(cancelRequest({ requestId: request._id, customerId: second._id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('two customer confirmations cannot exceed the last 5 available units', async () => {
    const salesman = await User.create({ username: 'm12-owner', password: 'password', role: 'salesman', name: 'Owner', portals: ['warehouse'] });
    const customerA = await CpUser.create({ company_name: 'A', contact_person: 'A', mobile: '9876543213', email: 'a@example.com', billing_address: 'A', shipping_address: 'A', password: 'password123', status: 'ACTIVE', account_owner_salesman_id: salesman._id });
    const customerB = await CpUser.create({ company_name: 'B', contact_person: 'B', mobile: '9876543214', email: 'b@example.com', billing_address: 'B', shipping_address: 'B', password: 'password123', status: 'ACTIVE', account_owner_salesman_id: salesman._id });
    const product = await Product.create({ style_code: 'CP2', style_name: 'Last Stock', category: 'T-Shirt', brand: 'Brand', mrp: 100 });
    const variant = await Variant.create({ product_id: product._id, color: 'Red', size: 'L', barcode: 'CP-LAST', stock: 5, reserved_stock: 0 });
    const requestA = await submitRequest({ customerId: customerA._id, lines: [{ variant_id: variant._id, requested_qty: 5 }] });
    const requestB = await submitRequest({ customerId: customerB._id, lines: [{ variant_id: variant._id, requested_qty: 5 }] });
    await confirmRequest({
      requestId: requestA._id,
      confirmedLines: [{ variant_id: variant._id, confirmed_qty: 5 }],
      actor: salesman,
    });
    await expect(confirmRequest({
      requestId: requestB._id,
      confirmedLines: [{ variant_id: variant._id, confirmed_qty: 5 }],
      actor: salesman,
    })).rejects.toMatchObject({ code: 'CONFIRMED_QTY_EXCEEDS_AVAILABLE' });
  });

  test('registration and approval write local status emails and never expose passwords', async () => {
    process.env.CUSTOMER_RESET_URL = 'http://localhost:5173/garment-erp/#/customer/reset';
    const pending = await registerCustomer({
      company_name: 'Local Buyer',
      contact_person: 'Buyer',
      mobile: '9876543215',
      email: 'local-buyer@example.com',
      billing_address: 'Local billing address',
      shipping_address: 'Local shipping address',
      password: 'LocalPass@123',
    });
    expect(pending.status).toBe('PENDING');
    expect(pending.password).toBeUndefined();
    const approved = await approveCustomer({ customerId: pending._id, canViewPrices: true });
    expect(approved.status).toBe('ACTIVE');
    const messages = await mongoose.connection.db.collection('dev_outbox').find({}).toArray();
    expect(messages.map((message) => message.category)).toEqual(['customer-status', 'customer-status']);
    expect(messages[1].text).toContain('now active');
  });

  test('customer account approval is read-only for managers and restricted to the assigned salesman', async () => {
    const [admin, manager, owner, otherSalesman] = await Promise.all([
      User.create({ username: 'approval-admin', password: 'password', role: 'admin', name: 'Admin', portals: ['warehouse'] }),
      User.create({ username: 'approval-manager', password: 'password', role: 'manager', name: 'Manager', portals: ['warehouse'] }),
      User.create({ username: 'approval-owner', password: 'password', role: 'salesman', name: 'Owner', portals: ['warehouse'] }),
      User.create({ username: 'approval-other', password: 'password', role: 'salesman', name: 'Other', portals: ['warehouse'] }),
    ]);
    const owned = await CpUser.create({
      company_name: 'Owned Buyer',
      contact_person: 'Buyer',
      mobile: '9876543217',
      email: 'owned@example.com',
      billing_address: 'Billing address',
      shipping_address: 'Shipping address',
      password: 'BuyerPass@123',
      account_owner_salesman_id: owner._id,
    });
    const unassigned = await CpUser.create({
      company_name: 'Unassigned Buyer',
      contact_person: 'Buyer',
      mobile: '9876543218',
      email: 'unassigned@example.com',
      billing_address: 'Billing address',
      shipping_address: 'Shipping address',
      password: 'BuyerPass@123',
    });
    const headersFor = (user) => ({ Authorization: `Bearer ${warehouseToken(user)}` });

    const adminQueue = await request(authApp).get('/api/v1/customer/auth/staff/pending').set(headersFor(admin));
    const managerQueue = await request(authApp).get('/api/v1/customer/auth/staff/pending').set(headersFor(manager));
    const ownerQueue = await request(authApp).get('/api/v1/customer/auth/staff/pending').set(headersFor(owner));
    expect(adminQueue.status).toBe(200);
    expect(managerQueue.status).toBe(200);
    expect(adminQueue.body.customers).toHaveLength(2);
    expect(managerQueue.body.customers).toHaveLength(2);
    expect(ownerQueue.body.customers.map((customer) => customer._id)).toEqual([String(owned._id)]);

    const managerApproval = await request(authApp)
      .post(`/api/v1/customer/auth/staff/${owned._id}/approve`)
      .set(headersFor(manager))
      .send({});
    const otherSalesmanApproval = await request(authApp)
      .post(`/api/v1/customer/auth/staff/${owned._id}/approve`)
      .set(headersFor(otherSalesman))
      .send({});
    expect(managerApproval.status).toBe(403);
    expect(otherSalesmanApproval.status).toBe(404);

    const managerAssignment = await request(authApp)
      .patch(`/api/v1/customer/auth/staff/${unassigned._id}/owner`)
      .set(headersFor(manager))
      .send({ account_owner_salesman_id: otherSalesman._id });
    expect(managerAssignment.status).toBe(403);

    const assignment = await request(authApp)
      .patch(`/api/v1/customer/auth/staff/${unassigned._id}/owner`)
      .set(headersFor(admin))
      .send({ account_owner_salesman_id: otherSalesman._id });
    expect(assignment.status).toBe(200);

    const ownerApproval = await request(authApp)
      .post(`/api/v1/customer/auth/staff/${owned._id}/approve`)
      .set(headersFor(owner))
      .send({ can_view_prices: true });
    expect(ownerApproval.status).toBe(200);
    expect(ownerApproval.body.customer.status).toBe('ACTIVE');

    const assignedQueue = await request(authApp)
      .get('/api/v1/customer/auth/staff/pending')
      .set(headersFor(otherSalesman));
    expect(assignedQueue.body.customers.map((customer) => customer._id)).toEqual([String(unassigned._id)]);

    const ownerList = await request(authApp)
      .get('/api/v1/customer/auth/staff/salesmen')
      .set(headersFor(admin));
    const managerOwnerList = await request(authApp)
      .get('/api/v1/customer/auth/staff/salesmen')
      .set(headersFor(manager));
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.salesmen).toHaveLength(2);
    expect(managerOwnerList.status).toBe(403);

    const auditRows = await mongoose.connection.db.collection('audit_logs')
      .find({ action: { $in: ['CUSTOMER_ACCOUNT_OWNER_ASSIGNED', 'CUSTOMER_ACCOUNT_APPROVED'] } }).toArray();
    expect(auditRows).toHaveLength(2);
  });

  test('password reset is one-time, expires, and invalidates earlier credentials', async () => {
    const customer = await CpUser.create({
      company_name: 'Reset Buyer',
      contact_person: 'Buyer',
      mobile: '9876543216',
      email: 'reset-buyer@example.com',
      billing_address: 'Billing address',
      shipping_address: 'Shipping address',
      password: 'OldPass@123',
      status: 'ACTIVE',
    });
    const oldSession = await loginCustomer({
      emailOrMobile: customer.email,
      password: 'OldPass@123',
      ip: '127.0.0.1',
    });
    await requestPasswordReset({ emailOrMobile: customer.email });
    const message = await mongoose.connection.db.collection('dev_outbox').findOne({ category: 'customer-password-reset' });
    const token = message.text.match(/[?&]token=([a-f0-9]+)/)?.[1];
    expect(token).toHaveLength(64);

    await resetPassword({ token, password: 'NewPass@456' });
    await expect(loginCustomer({
      emailOrMobile: customer.email,
      password: 'OldPass@123',
      ip: '127.0.0.1',
    })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const newSession = await loginCustomer({
      emailOrMobile: customer.email,
      password: 'NewPass@456',
      ip: '127.0.0.1',
    });
    expect(newSession.token).toBeTruthy();
    const responseJson = jest.fn();
    const responseStatus = jest.fn(() => ({ json: responseJson }));
    await requireCustomer(
      { headers: { authorization: `Bearer ${oldSession.token}` } },
      { status: responseStatus },
      jest.fn(),
    );
    expect(responseStatus).toHaveBeenCalledWith(401);
    await expect(resetPassword({ token, password: 'AnotherPass@789' }))
      .rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });

    const expiredToken = crypto.randomBytes(32).toString('hex');
    await CpUser.updateOne({ _id: customer._id }, {
      $set: {
        reset_token_hash: crypto.createHash('sha256').update(expiredToken).digest('hex'),
        reset_token_expires: new Date(Date.now() - 1000),
      },
    });
    await expect(resetPassword({ token: expiredToken, password: 'AnotherPass@789' }))
      .rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
  });
});
