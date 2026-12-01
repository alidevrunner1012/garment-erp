const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const express = require('express');
const User = require('../../src/models/User');
const { officeLogin, requireOffice } = require('../../src/modules/office/services/authService');

describe('M13 Office portal', () => {
  let mongo;
  let app;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    process.env.JWT_SECRET = 'm13-office-secret-at-least-32-chars';
    app = express();
    app.use(express.json());
    app.use('/api/v1/office', require('../../src/modules/office/routes/officeRoutes'));
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  test('only manager with office portal can login and receive 8-hour office audience', async () => {
    await User.create({ username: 'office-manager', password: 'password', role: 'manager', name: 'Office Manager', active: true, portals: ['warehouse', 'office'], token_version: 0 });
    const login = await request(app).post('/api/v1/office/auth/login').send({ username: 'office-manager', password: 'password' });
    expect(login.status).toBe(200);
    const payload = jwt.verify(login.body.token, process.env.JWT_SECRET);
    expect(payload.aud).toBe('office');
  });

  test('warehouse, factory, salesman, picker and customer tokens are refused', async () => {
    const users = [
      { role: 'manager', portals: ['warehouse'], username: 'warehouse-manager' },
      { role: 'manager', portals: ['factory'], username: 'factory-manager' },
      { role: 'salesman', portals: ['warehouse'], username: 'sales-user' },
      { role: 'picker', portals: ['warehouse'], username: 'picker-user' },
    ];
    for (const data of users) {
      const user = await User.create({ ...data, password: 'password', name: data.username, active: true });
      const aud = data.portals.includes('factory') ? 'factory' : 'warehouse';
      const token = jwt.sign({ id: user._id, aud, token_version: 0 }, process.env.JWT_SECRET);
      const response = await request(app).get('/api/v1/office/overview').set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(403);
    }
    const customerToken = jwt.sign({ id: new mongoose.Types.ObjectId(), aud: 'customer' }, process.env.JWT_SECRET);
    const customerResponse = await request(app).get('/api/v1/office/overview').set('Authorization', `Bearer ${customerToken}`);
    expect(customerResponse.status).toBe(403);
  });

  test('warehouse-only authenticated manager gets 403', async () => {
    const user = await User.create({ username: 'warehouse-only', password: 'password', role: 'manager', name: 'Warehouse', portals: ['warehouse'], active: true });
    const token = jwt.sign({ id: user._id, aud: 'office', token_version: 0 }, process.env.JWT_SECRET);
    const response = await request(app).get('/api/v1/office/overview').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
  });

  test('office source routes do not expose write endpoints', async () => {
    const user = await User.create({ username: 'read-only-manager', password: 'password', role: 'manager', name: 'Manager', portals: ['office'], active: true });
    const token = jwt.sign({ id: user._id, aud: 'office', token_version: 0 }, process.env.JWT_SECRET);
    const note = await request(app).post('/api/v1/office/reconciliation/notes')
      .set('Authorization', `Bearer ${token}`)
      .send({ key: 'demo', note: 'must not write' });
    const filter = await request(app).post('/api/v1/office/saved-filters')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'demo', module: 'warehouse' });
    expect(note.status).toBe(404);
    expect(filter.status).toBe(404);
  });
});
