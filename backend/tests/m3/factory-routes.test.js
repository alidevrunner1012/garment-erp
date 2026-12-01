const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const User = require('../../src/models/User');
const Buyer = require('../../src/modules/factory/models/Buyer');
const Article = require('../../src/modules/factory/models/Article');
const FactoryMaster = require('../../src/modules/factory/models/FactoryMaster');
const { createBuyerPO } = require('../../src/modules/factory/services/poService');
const { errorHandler } = require('../../src/middleware/errorHandler');

process.env.JWT_SECRET = 'f1-routes-test-secret-at-least-32-characters';
process.env.NODE_ENV = 'test';

describe('F1 Factory API permissions and routes', () => {
  let mongo;
  let app;
  let manager;
  let merchandiser;

  const tokenFor = (user) => jwt.sign({ id: user._id, aud: 'factory', token_version: 0 }, process.env.JWT_SECRET);
  const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    for (const model of Object.values(mongoose.models)) await model.init();
    app = express();
    app.use(express.json());
    app.use('/api/v1/factory/masters', require('../../src/modules/factory/routes/masterRoutes'));
    app.use('/api/v1/factory/pos', require('../../src/modules/factory/routes/poRoutes'));
    app.use('/api/v1/factory/planning', require('../../src/modules/factory/routes/planningRoutes'));
    app.use(errorHandler);
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
    manager = await User.create({
      username: 'f1-route-management',
      password: 'password',
      name: 'F1 Management',
      role: 'factory',
      portals: ['factory'],
      factory_roles: ['management'],
    });
    merchandiser = await User.create({
      username: 'f1-route-merch',
      password: 'password',
      name: 'F1 Merchandiser',
      role: 'factory',
      portals: ['factory'],
      factory_roles: ['merchandiser'],
    });
  });

  test('management reads POs and confirms only through its approval permission', async () => {
    const buyer = await Buyer.create({ code: 'ROUTE-BUYER', name: 'Route Buyer' });
    const article = await Article.create({ article_no: 'ROUTE-ARTICLE', description: 'Route Article', category: 'Shirt', unit: 'piece' });
    const po = await createBuyerPO({
      buyerId: buyer._id,
      buyerPoNo: 'ROUTE-PO',
      poDate: '2026-11-30',
      deliveryDate: '2027-01-15',
      lines: [{ article_id: article._id, rate_per_piece_paise: 1250, matrix: [{ colour: 'Navy', size: 'M', quantity: 10 }] }],
      actorId: merchandiser._id,
    });

    const list = await request(app).get('/api/v1/factory/pos').set(auth(manager));
    expect(list.status).toBe(200);
    expect(list.body.pos[0].po_number).toBe(po.po_number);

    const deniedCreate = await request(app).post('/api/v1/factory/pos')
      .set(auth(manager))
      .set('Idempotency-Key', '6f8b363d-d03b-44b7-9e3b-17001c645247')
      .send({});
    expect(deniedCreate.status).toBe(403);

    const deniedConfirm = await request(app).post(`/api/v1/factory/pos/${po._id}/confirm`).set(auth(merchandiser));
    expect(deniedConfirm.status).toBe(403);
    const confirmed = await request(app).post(`/api/v1/factory/pos/${po._id}/confirm`).set(auth(manager));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.po.status).toBe('CONFIRMED');
  });

  test('management has read-only master access while merchandising owns dry-run import', async () => {
    const denied = await request(app).post('/api/v1/factory/masters/buyers/import')
      .set(auth(manager))
      .send({ rows: [{ code: 'CSV-BUYER', name: 'CSV Buyer' }], dry_run: true });
    expect(denied.status).toBe(403);

    const preview = await request(app).post('/api/v1/factory/masters/buyers/import')
      .set(auth(merchandiser))
      .send({ rows: [{ code: 'CSV-BUYER', name: 'CSV Buyer' }], dry_run: true });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ dry_run: true, ready_count: 1, conflict_count: 0 });
    expect(await Buyer.countDocuments({ code: 'CSV-BUYER' })).toBe(0);
  });

  test('BOM creation and saved planning validate real reference records and roles', async () => {
    const buyer = await Buyer.create({ code: 'PLAN-BUYER', name: 'Plan Buyer' });
    const article = await Article.create({ article_no: 'PLAN-ARTICLE', description: 'Plan Article', category: 'Shirt', unit: 'piece' });
    const fabricQuality = await FactoryMaster.create({ kind: 'fabric_quality', code: 'PLAN-FABRIC', name: 'Plan Cotton' });
    const po = await createBuyerPO({
      buyerId: buyer._id,
      buyerPoNo: 'PLAN-PO',
      poDate: '2026-11-30',
      deliveryDate: '2027-01-15',
      lines: [{ article_id: article._id, rate_per_piece_paise: 1250, matrix: [{ colour: 'Navy', size: 'M', quantity: 10 }] }],
      actorId: merchandiser._id,
    });

    const bom = await request(app).post('/api/v1/factory/planning/boms')
      .set(auth(merchandiser))
      .set('Idempotency-Key', '6f8b363d-d03b-44b7-9e3b-17001c645247')
      .send({
        article_id: String(article._id),
        version: 1,
        fabric_consumption: [{
          fabric_quality_id: String(fabricQuality._id),
          wastage_percent: 5,
          consumption_by_size: [{ size: 'M', quantity_base: 10 }],
        }],
        accessories: [],
      });
    expect(bom.status).toBe(201);
    expect(bom.body.bom.fabric_consumption[0].consumption_by_size[0].quantity_base).toBe(10);

    const plan = await request(app).post('/api/v1/factory/planning/plan')
      .set(auth(merchandiser))
      .send({ po_id: String(po._id) });
    expect(plan.status).toBe(200);
    expect(plan.body.plan.dispatch).toBe('2027-01-15');

    const managementPlan = await request(app).post('/api/v1/factory/planning/plan')
      .set(auth(manager))
      .send({ po_id: String(po._id) });
    expect(managementPlan.status).toBe(403);
  });
});
