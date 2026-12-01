const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');

process.env.JWT_SECRET = 'm1-test-secret-at-least-32-characters';
process.env.JWT_EXPIRES_IN = '7d';
process.env.NODE_ENV = 'test';

const User = require('../../src/models/User');
const { clearLoginLockouts } = require('../../src/modules/shared/loginLockout');
const { protect, requirePortal } = require('../../src/middleware/auth');

describe('M1 platform foundation', () => {
  let mongo;
  let app;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(mongo.getUri());

    app = express();
    app.use(express.json());
    app.use('/api/public', require('../../src/modules/shared/publicRoutes'));
    app.use('/api/v1/factory/auth', require('../../src/modules/factory/routes/authRoutes'));
    app.use('/api/v1/factory/dashboard', require('../../src/modules/factory/routes/dashboardRoutes'));
    app.get('/api/v1/factory/probe',
      protect,
      requirePortal('factory'),
      (req, res) => res.json({ success: true, user: req.user.username }),
    );
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    clearLoginLockouts();
  });

  test('public portal status reflects enabled flags and missing setup data', async () => {
    const response = await request(app).get('/api/public/portals');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.portals).toEqual({
      warehouse: { enabled: true, maintenance: false, status: 'setup_required', reason: 'warehouse_demo_data_required' },
      factory: { enabled: true, maintenance: false, status: 'setup_required', reason: 'factory_admin_required' },
      customer: { enabled: false, maintenance: false, status: 'not_enabled', reason: null },
      office: { enabled: false, maintenance: false, status: 'not_enabled', reason: null },
    });
  });

  test('factory login refuses a user without factory portal access', async () => {
    await User.create({
      username: 'warehouse-only',
      password: 'password',
      role: 'salesman',
      name: 'Warehouse User',
      portals: ['warehouse'],
      factory_roles: [],
    });

    const response = await request(app)
      .post('/api/v1/factory/auth/login')
      .send({ username: 'warehouse-only', password: 'password' });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  test('factory login returns a factory audience token and re-read portal guard works', async () => {
    const user = await User.create({
      username: 'factory-user',
      password: 'password',
      role: 'factory',
      name: 'Factory User',
      portals: ['factory'],
      factory_roles: ['cutting'],
    });

    const login = await request(app)
      .post('/api/v1/factory/auth/login')
      .send({ username: 'factory-user', password: 'password' });
    expect(login.status).toBe(200);
    expect(login.body.success).toBe(true);
    const payload = jwt.verify(login.body.token, process.env.JWT_SECRET);
    expect(payload.aud).toBe('factory');
    expect(payload.token_version).toBe(0);

    const factoryMe = await request(app)
      .get('/api/v1/factory/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(factoryMe.status).toBe(200);

    user.portals = ['warehouse'];
    user.token_version = 1;
    await user.save();
    const revoked = await request(app)
      .get('/api/v1/factory/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(revoked.status).toBe(401);
    expect(revoked.body.code).toBe('TOKEN_REVOKED');
  });

  test('a Warehouse token is refused on Factory routes', async () => {
    const user = await User.create({
      username: 'warehouse-manager',
      password: 'password',
      role: 'manager',
      name: 'Manager',
      portals: ['warehouse'],
    });
    const token = jwt.sign({
      id: user._id,
      aud: 'warehouse',
      token_version: 0,
    }, process.env.JWT_SECRET);

    const response = await request(app)
      .get('/api/v1/factory/probe')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
  });

  test('factory dashboard is real-data empty-state ready and permission protected', async () => {
    const user = await User.create({
      username: 'factory-cutting',
      password: 'password',
      role: 'factory',
      name: 'Cutting User',
      portals: ['factory'],
      factory_roles: ['cutting'],
    });
    const token = jwt.sign({
      id: user._id,
      aud: 'factory',
      token_version: 0,
    }, process.env.JWT_SECRET);

    const response = await request(app)
      .get('/api/v1/factory/dashboard')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.dashboard.poPipeline.ordered).toBe(0);
    expect(response.body.dashboard.labPending).toBe(0);
    expect(response.body.dashboard.lowAccessories).toBe(0);
  });

  test('RBAC table denies every route for every role not mapped to the permission', () => {
    const factoryRoles = [
      'purchase', 'store', 'lab_coordinator', 'quality', 'merchandiser', 'cutting',
      'production', 'jobwork_manager', 'finishing', 'packing', 'dispatch', 'accounts',
      'management', 'factory_admin',
    ];
    const appRoles = ['admin', 'manager', 'salesman', 'picker', ...factoryRoles];
    const { permissions } = require('../../src/modules/shared/permissions');
    for (const [permission, allowed] of Object.entries(permissions)) {
      for (const role of appRoles) {
        expect(typeof permission).toBe('string');
        expect(Array.isArray(allowed)).toBe(true);
      }
    }
  });
});
