const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const zlib = require('node:zlib');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const User = require('../../src/models/User');
const AuditLog = require('../../src/modules/shared/audit/auditLog');
const AtomicCounter = require('../../src/modules/shared/counters/counter');
const { Idempotency } = require('../../src/modules/shared/idempotency/idempotency');
const Article = require('../../src/modules/factory/models/Article');
const Buyer = require('../../src/modules/factory/models/Buyer');
const BuyerPO = require('../../src/modules/factory/models/BuyerPO');
const CuttingBundle = require('../../src/modules/factory/models/CuttingBundle');
const CuttingLay = require('../../src/modules/factory/models/CuttingLay');
const FabricLot = require('../../src/modules/factory/models/FabricLot');
const FabricMovement = require('../../src/modules/factory/models/FabricMovement');
const FabricRoll = require('../../src/modules/factory/models/FabricRoll');
const StageBalance = require('../../src/modules/factory/models/StageBalance');
const StageLedger = require('../../src/modules/factory/models/StageLedger');
const { errorHandler } = require('../../src/middleware/errorHandler');

process.env.JWT_SECRET = 'f3-cutting-test-secret-at-least-32-characters';
process.env.NODE_ENV = 'test';

const extractPdfText = (buffer) => {
  const source = buffer.toString('latin1');
  const streams = [...source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map((match) => {
      try { return zlib.inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'); } catch { return ''; }
    })
    .join('\n');
  return streams
    .replace(/<([0-9a-f]+)>/gi, (_, hex) => Buffer.from(hex, 'hex').toString('latin1'))
    .replace(/(^|[\s\[])-?\d+(?:\.\d+)?(?=[\s\]])/g, '$1')
    .replace(/\s+/g, '');
};

describe('F3 Factory cutting routes', () => {
  let mongo;
  let app;
  let cutter;
  let article;
  let po;
  let poItemId;
  let roll;
  let balance;

  const tokenFor = (user) => jwt.sign({
    id: user._id,
    aud: 'factory',
    token_version: user.token_version || 0,
  }, process.env.JWT_SECRET);
  const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    for (const model of [
      User,
      AuditLog,
      AtomicCounter,
      Idempotency,
      Article,
      Buyer,
      BuyerPO,
      CuttingBundle,
      CuttingLay,
      FabricLot,
      FabricMovement,
      FabricRoll,
      StageBalance,
      StageLedger,
    ]) await model.init();
    app = express();
    app.use(express.json());
    app.use('/api/v1/factory/cutting', require('../../src/modules/factory/routes/cuttingRoutes'));
    app.use(errorHandler);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
    cutter = await User.create({
      username: 'f3-cutter',
      password: 'password',
      name: 'F3 Cutter',
      role: 'factory',
      portals: ['factory'],
      factory_roles: ['cutting'],
    });
    const buyer = await Buyer.create({ code: 'F3-BUYER', name: 'F3 Buyer', created_by: cutter._id });
    article = await Article.create({
      article_no: 'F3-ARTICLE',
      description: 'F3 Article',
      category: 'Shirt',
      unit: 'pieces',
      created_by: cutter._id,
    });
    po = await BuyerPO.create({
      po_number: 'PO/F3/0001',
      buyer_id: buyer._id,
      buyer_po_no: 'F3-BPO-1',
      po_date: '2026-11-30',
      delivery_date: '2027-02-01',
      status: 'CONFIRMED',
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 10000,
        matrix: [{ colour: 'Navy', size: 'M', quantity: 10 }],
        ordered_quantity: 10,
        line_total_paise: 100000,
      }],
      total_quantity: 10,
      total_value_paise: 100000,
      created_by: cutter._id,
    });
    poItemId = po.lines[0].matrix[0]._id;
    balance = await StageBalance.create({
      po_item_id: poItemId,
      po_id: po._id,
      article_id: article._id,
      colour: 'Navy',
      size: 'M',
      ordered: 10,
    });
    const supplierId = new mongoose.Types.ObjectId();
    const lot = await FabricLot.create({
      lot_no: 'F3-LOT',
      supplier_id: supplierId,
      fabric_quality_id: new mongoose.Types.ObjectId(),
      lab_status: 'APPROVED',
      bulk_released: true,
      balance_base: 5000,
      created_by: cutter._id,
    });
    roll = await FabricRoll.create({
      roll_id: 'F3-ROLL',
      supplier_roll_no: 'F3-SUP-ROLL',
      lot_id: lot._id,
      supplier_id: supplierId,
      quantity_base: 5000,
      balance_base: 5000,
      width_cm: 150,
      gsm: 180,
      inspection_status: 'APPROVED',
      created_by: cutter._id,
    });
    await FabricMovement.create({
      lot_id: lot._id,
      roll_id: roll._id,
      movement_type: 'ISSUE',
      quantity_base: -5000,
      po_id: po._id,
      created_by: cutter._id,
    });
  });

  test('cuts confirmed PO quantity, replays idempotently, tracks bundles, and emits PDF', async () => {
    const payload = {
      po_id: String(po._id),
      po_item_id: String(poItemId),
      article_id: String(article._id),
      colour: 'Navy',
      size: 'M',
      quantity: 10,
      layers: 1,
      ratio: { M: 1 },
      roll_ids: [String(roll._id)],
      fabric_used_base: 1000,
      bundle_size: 5,
    };
    const key = 'f3-cutting-idempotency-key';
    const cut = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', key)
      .send(payload);
    expect(cut.status).toBe(201);
    expect(cut.body.bundles).toHaveLength(2);
    expect(cut.body.bundles.map((bundle) => bundle.quantity)).toEqual([5, 5]);
    expect(cut.body.balance.cut_ok).toBe(10);

    const retry = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', key)
      .send(payload);
    expect(retry.status).toBe(201);
    expect(retry.body.lay._id).toBe(cut.body.lay._id);
    expect(await CuttingLay.countDocuments()).toBe(1);
    expect(await CuttingBundle.distinct('bundle_number')).toHaveLength(2);

    const trace = await request(app).get(`/api/v1/factory/cutting/rolls/${roll._id}/trace`).set(auth(cutter));
    expect(trace.body.bundles).toHaveLength(2);
    const challan = await request(app).get(`/api/v1/factory/cutting/lays/${cut.body.lay._id}/challan.pdf`).set(auth(cutter));
    expect(challan.headers['content-type']).toContain('application/pdf');
    expect(challan.body.subarray(0, 4).toString()).toBe('%PDF');
    expect(extractPdfText(challan.body)).toContain(cut.body.lay.lay_no);
    const ticket = await request(app).get(`/api/v1/factory/cutting/bundles/${cut.body.bundles[0]._id}/ticket.pdf`).set(auth(cutter));
    expect(ticket.body.subarray(0, 4).toString()).toBe('%PDF');
    expect(extractPdfText(ticket.body)).toContain(cut.body.bundles[0].bundle_number);
  });

  test('rejects over-cut and records bundle rejection without allowing negative balances', async () => {
    const cut = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-cutting-overcut-key')
      .send({
        po_id: String(po._id),
        po_item_id: String(poItemId),
        article_id: String(article._id),
        colour: 'Navy',
        size: 'M',
        quantity: 11,
        layers: 1,
        ratio: {},
        roll_ids: [String(roll._id)],
        fabric_used_base: 1100,
      });
    expect(cut.status).toBe(409);
    expect(cut.body.message).toBe('Only 10 pcs eligible, requested 11 pcs.');

    const validCut = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-cutting-valid-key')
      .send({
        po_id: String(po._id),
        po_item_id: String(poItemId),
        article_id: String(article._id),
        colour: 'Navy',
        size: 'M',
        quantity: 5,
        layers: 1,
        ratio: {},
        roll_ids: [String(roll._id)],
        fabric_used_base: 500,
      });
    const bundleId = validCut.body.bundles[0]._id;
    const rejected = await request(app).post(`/api/v1/factory/cutting/bundles/${bundleId}/reject`)
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-cutting-reject-key')
      .send({ quantity: 2, reason: 'Visible cut damage' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.balance).toMatchObject({ cut_ok: 3, cut_rej: 2 });
    expect(await StageLedger.countDocuments({ stage: 'CUT_REJ', quantity: 2 })).toBe(1);
    const cutOkLedger = await StageLedger.aggregate([
      { $match: { po_item_id: poItemId, stage: 'CUT_OK' } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]);
    expect(cutOkLedger[0].quantity).toBe(rejected.body.balance.cut_ok);
    const cutRejectedLedger = await StageLedger.aggregate([
      { $match: { po_item_id: poItemId, stage: 'CUT_REJ' } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]);
    expect(cutRejectedLedger[0].quantity).toBe(rejected.body.balance.cut_rej);

    const tooManyRejected = await request(app).post(`/api/v1/factory/cutting/bundles/${bundleId}/reject`)
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-cutting-reject-overflow-key')
      .send({ quantity: 4, reason: 'Over-rejection check' });
    expect(tooManyRejected.status).toBe(409);
    expect((await StageBalance.findById(balance._id)).cut_ok).toBe(3);
  });

  test('requires a confirmed PO and a PO matrix item belonging to the selected article', async () => {
    const draftBuyer = await Buyer.create({ code: 'F3-DRAFT-BUYER', name: 'F3 Draft Buyer', created_by: cutter._id });
    const draftPO = await BuyerPO.create({
      po_number: 'PO/F3/0002',
      buyer_id: draftBuyer._id,
      buyer_po_no: 'F3-BPO-DRAFT',
      po_date: '2026-11-30',
      delivery_date: '2027-02-01',
      status: 'DRAFT',
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 10000,
        matrix: [{ colour: 'Navy', size: 'M', quantity: 10 }],
        ordered_quantity: 10,
        line_total_paise: 100000,
      }],
      total_quantity: 10,
      total_value_paise: 100000,
      created_by: cutter._id,
    });
    await StageBalance.create({
      po_item_id: draftPO.lines[0].matrix[0]._id,
      po_id: draftPO._id,
      article_id: article._id,
      colour: 'Navy',
      size: 'M',
      ordered: 10,
    });
    const basePayload = {
      article_id: String(article._id),
      colour: 'Navy',
      size: 'M',
      quantity: 1,
      layers: 1,
      ratio: {},
      roll_ids: [String(roll._id)],
      fabric_used_base: 100,
    };
    const unconfirmed = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-draft-cut-key')
      .send({ ...basePayload, po_id: String(draftPO._id), po_item_id: String(draftPO.lines[0].matrix[0]._id) });
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body.code).toBe('PO_NOT_CONFIRMED');

    const mismatchedItem = await request(app).post('/api/v1/factory/cutting/cut')
      .set(auth(cutter))
      .set('Idempotency-Key', 'f3-invalid-item-cut-key')
      .send({ ...basePayload, po_id: String(po._id), po_item_id: String(new mongoose.Types.ObjectId()) });
    expect(mismatchedItem.status).toBe(400);
    expect(mismatchedItem.body.code).toBe('VALIDATION_ERROR');
  });
});
