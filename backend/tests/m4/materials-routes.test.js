const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const User = require('../../src/models/User');
const FabricLot = require('../../src/modules/factory/models/FabricLot');
const FabricRoll = require('../../src/modules/factory/models/FabricRoll');
const FabricMovement = require('../../src/modules/factory/models/FabricMovement');
const LabRequest = require('../../src/modules/factory/models/LabRequest');
const Accessory = require('../../src/modules/factory/models/Accessory');
const AccessoryMovement = require('../../src/modules/factory/models/AccessoryMovement');
const FactoryFile = require('../../src/modules/factory/models/FactoryFile');
const FactoryMaster = require('../../src/modules/factory/models/FactoryMaster');
const { privateUploadDir } = require('../../src/modules/shared/files');
const { errorHandler } = require('../../src/middleware/errorHandler');

process.env.JWT_SECRET = 'f2-materials-test-secret-at-least-32-characters';
process.env.NODE_ENV = 'test';

describe('F2 Factory materials routes', () => {
  let mongo;
  let app;
  let store;
  let labCoordinator;
  let quality;
  let cutting;
  let management;

  const tokenFor = (user) => jwt.sign({
    id: user._id,
    aud: 'factory',
    token_version: user.token_version || 0,
  }, process.env.JWT_SECRET);
  const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });
  const createUser = (role) => User.create({
    username: `f2-${role}`,
    password: 'password',
    name: `F2 ${role}`,
    role: 'factory',
    portals: ['factory'],
    factory_roles: [role],
  });

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    for (const model of Object.values(mongoose.models)) await model.init();
    app = express();
    app.use(express.json());
    app.use('/api/v1/factory/materials', require('../../src/modules/factory/routes/materialsRoutes'));
    app.use(errorHandler);
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
    [store, labCoordinator, quality, cutting, management] = await Promise.all([
      createUser('store'),
      createUser('lab_coordinator'),
      createUser('quality'),
      createUser('cutting'),
      createUser('management'),
    ]);
  });
  afterEach(async () => {
    const files = await FactoryFile.find().lean();
    await Promise.all(files.map((file) => fs.unlink(path.join(privateUploadDir(), file.storage_key)).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    })));
  });

  test('inward creates a lot, rolls, ledger entries, and idempotent retry; unapproved stock cannot issue', async () => {
    const supplierId = new mongoose.Types.ObjectId();
    const fabricQuality = await FactoryMaster.create({
      kind: 'fabric_quality',
      code: 'F2-FABRIC-QUALITY',
      name: 'F2 fabric quality',
      config: { inspection_max_points_per_100_sqyd: 40 },
    });
    const payload = {
      lot_no: 'F2-LOT-001',
      supplier_id: String(supplierId),
      fabric_quality_id: String(fabricQuality._id),
      rolls: [
        { roll_id: 'F2-R-001', supplier_roll_no: 'SUP-001', quantity_base: 5000, width_cm: 150, gsm: 180, shade_band: 'NAVY-A' },
        { roll_id: 'F2-R-002', supplier_roll_no: 'SUP-002', quantity_base: 7000, width_cm: 150, gsm: 180, shade_band: 'NAVY-A' },
      ],
    };
    const inward = await request(app).post('/api/v1/factory/materials/inward')
      .set(auth(store))
      .set('Idempotency-Key', '6f8b363d-d03b-44b7-9e3b-17001c645247')
      .send(payload);
    if (inward.status !== 201) process.stderr.write(`${JSON.stringify(inward.body)}\n`);
    expect(inward.status).toBe(201);
    expect(inward.body).toMatchObject({ total_base: 12000, lot: { balance_base: 12000, lab_status: 'INWARD_ENTERED' } });
    expect(inward.body.rolls).toHaveLength(2);
    expect(await FabricMovement.countDocuments({ movement_type: 'INWARD' })).toBe(2);

    const retry = await request(app).post('/api/v1/factory/materials/inward')
      .set(auth(store))
      .set('Idempotency-Key', '6f8b363d-d03b-44b7-9e3b-17001c645247')
      .send(payload);
    expect(retry.body.lot._id).toBe(inward.body.lot._id);
    expect(await FabricLot.countDocuments({ lot_no: 'F2-LOT-001' })).toBe(1);

    const listed = await request(app).get('/api/v1/factory/materials/lots?search=F2-LOT').set(auth(management));
    expect(listed.body).toMatchObject({ total: 1, items: [{ lot_no: 'F2-LOT-001' }] });
    const shadeGroup = await request(app).get('/api/v1/factory/materials/rolls?shade_band=NAVY-A').set(auth(store));
    expect(shadeGroup.body.items).toHaveLength(2);
    const inspected = await request(app).patch(`/api/v1/factory/materials/rolls/${inward.body.rolls[0]._id}/inspection`)
      .set(auth(quality))
      .send({ inspection_points: [4, 2], expected_version: 0, shade_band: 'NAVY-A' });
    expect(inspected.status).toBe(200);
    expect(inspected.body.roll).toMatchObject({ inspection_status: 'APPROVED', inspection_points: [4, 2] });
    const rejectedRoll = await request(app).patch(`/api/v1/factory/materials/rolls/${inward.body.rolls[1]._id}/inspection`)
      .set(auth(quality))
      .send({ inspection_points: Array(20).fill(4), expected_version: 0 });
    expect(rejectedRoll.body.roll.inspection_status).toBe('REJECTED');

    const issue = await request(app).post('/api/v1/factory/materials/cutting/issues')
      .set(auth(cutting))
      .set('Idempotency-Key', '7f8b363d-d03b-44b7-9e3b-17001c645247')
      .send({ lot_id: inward.body.lot._id, roll_id: inward.body.rolls[0]._id, quantity_base: 100 });
    expect(issue.status).toBe(409);
    expect(issue.body.code).toBe('LAB_NOT_APPROVED');

    const managerWrite = await request(app).post('/api/v1/factory/materials/inward').set(auth(management)).send(payload);
    expect(managerWrite.status).toBe(403);
  });

  test('lab coordinator submits reports but cannot approve; Quality approves and releases explicitly', async () => {
    const lot = await FabricLot.create({
      lot_no: 'F2-LAB-001',
      supplier_id: new mongoose.Types.ObjectId(),
      fabric_quality_id: (await FactoryMaster.create({
        kind: 'fabric_quality',
        code: 'F2-LAB-QUALITY',
        name: 'F2 lab quality',
        config: {
          lab_limits: {
            shrinkage_warp_percent: { min: 0, max: 5 },
            shrinkage_weft_percent: { min: 0, max: 5 },
            wash_fastness: { min: 1, max: 5 },
            rubbing_dry: { min: 1, max: 5 },
            rubbing_wet: { min: 1, max: 5 },
            perspiration: { min: 1, max: 5 },
            light: { min: 1, max: 8 },
            gsm_actual: { min: 150, max: 210 },
          },
        },
      }))._id,
      lab_status: 'INWARD_ENTERED',
      balance_base: 12000,
    });
    const roll = await FabricRoll.create({
      roll_id: 'F2-LAB-R-001',
      supplier_roll_no: 'F2-LAB-SUP-001',
      lot_id: lot._id,
      supplier_id: lot.supplier_id,
      quantity_base: 12000,
      balance_base: 12000,
      width_cm: 150,
      gsm: 180,
    });
    const sample = await request(app).post(`/api/v1/factory/materials/labs/${lot._id}/sample`)
      .set(auth(labCoordinator))
      .set('Idempotency-Key', '8f8b363d-d03b-44b7-9e3b-17001c645247')
      .send({ roll_id: String(roll._id), article_id: String(new mongoose.Types.ObjectId()), lab_id: String(labCoordinator._id), quantity_base: 2000 });
    expect(sample.status).toBe(200);
    expect(sample.body.lab.status).toBe('SAMPLE_REQUESTED');

    const deniedApproval = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/decision`)
      .set(auth(labCoordinator))
      .send({ status: 'APPROVED' });
    expect(deniedApproval.status).toBe(403);

    const submitted = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/decision`)
      .set(auth(labCoordinator))
      .send({ status: 'SUBMITTED' });
    expect(submitted.body.lab.submission_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const report = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/decision`)
      .set(auth(labCoordinator))
      .send({
        status: 'REPORT_RECEIVED',
        report: {
          shrinkage_warp_percent: 2.5,
          shrinkage_weft_percent: 2,
          wash_fastness: 4,
          rubbing_dry: 4,
          rubbing_wet: 3,
          perspiration: 4,
          light: 4,
          gsm_actual: 180,
        },
      });
    expect(report.body.lab.report_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(report.body.lab.advisory).toBe('MEETS');

    const uploaded = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/report-file`)
      .set(auth(labCoordinator))
      .attach('file', Buffer.from('%PDF-1.4\nFactory lab report\n%%EOF\n'), { filename: 'report.pdf', contentType: 'application/pdf' });
    expect(uploaded.status).toBe(201);
    const signed = await request(app).get(`/api/v1/factory/materials/files/${uploaded.body.file.id}/signed-url`).set(auth(quality));
    expect(signed.status).toBe(200);
    const viewed = await request(app).get(signed.body.url).expect('Content-Type', 'application/pdf');
    expect(viewed.body.toString()).toContain('%PDF-1.4');
    const tampered = new URL(signed.body.url, 'http://localhost');
    tampered.searchParams.set('signature', '0'.repeat(64));
    await request(app).get(`${tampered.pathname}${tampered.search}`).expect(403);

    const review = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/decision`)
      .set(auth(quality))
      .send({ status: 'QUALITY_REVIEW' });
    expect(review.status).toBe(200);
    const approved = await request(app).post(`/api/v1/factory/materials/labs/${sample.body.lab._id}/decision`)
      .set(auth(quality))
      .send({ status: 'APPROVED', reason: 'Advisory meets specification' });
    expect(approved.body.lab.status).toBe('APPROVED');
    expect(approved.body.lab.approval_history).toHaveLength(5);
    const released = await request(app).post(`/api/v1/factory/materials/lots/${lot._id}/release`)
      .set(auth(quality))
      .send({ reason: 'Bulk production release' });
    expect(released.body.lot.bulk_released).toBe(true);

    const insufficientSample = await request(app).post(`/api/v1/factory/materials/labs/${lot._id}/sample`)
      .set(auth(labCoordinator))
      .send({ roll_id: String(roll._id), article_id: String(new mongoose.Types.ObjectId()), lab_id: String(labCoordinator._id), quantity_base: 20000 });
    expect(insufficientSample.body.message).toMatch(/Only 100.00 m eligible, requested 200.00 m/);
  });

  test('accessory inward, issue, return, low-stock alerts, and management read-only access', async () => {
    const created = await request(app).post('/api/v1/factory/materials/accessories')
      .set(auth(store))
      .send({ item_code: 'F2-BUTTON', name: 'Four-hole button', unit_scale: 1, unit_name: 'piece', reorder_level_base: 40 });
    expect(created.status).toBe(201);
    const accessoryId = created.body.accessory._id;
    await request(app).post(`/api/v1/factory/materials/accessories/${accessoryId}/inward`)
      .set(auth(store))
      .set('Idempotency-Key', '9f8b363d-d03b-44b7-9e3b-17001c645247')
      .send({ quantity_base: 100 });
    const issue = await request(app).post('/api/v1/factory/materials/accessories/issues')
      .set(auth(store))
      .set('Idempotency-Key', 'af8b363d-d03b-44b7-9e3b-17001c645247')
      .send({ accessory_id: accessoryId, quantity_base: 75, department: 'stitching', reason: 'Daily issue' });
    expect(issue.status).toBe(200);
    await request(app).post(`/api/v1/factory/materials/accessories/${accessoryId}/returns`)
      .set(auth(store))
      .set('Idempotency-Key', 'bf8b363d-d03b-44b7-9e3b-17001c645247')
      .send({ quantity_base: 5, reason: 'Unused stock returned' });
    const lowStock = await request(app).get('/api/v1/factory/materials/accessories?low_stock=true').set(auth(management));
    expect(lowStock.body.items[0].balance_base).toBe(30);
    expect(await AccessoryMovement.countDocuments({ accessory_id: accessoryId })).toBe(3);

    const excessIssue = await request(app).post('/api/v1/factory/materials/accessories/issues')
      .set(auth(store))
      .send({ accessory_id: accessoryId, quantity_base: 31 });
    expect(excessIssue.status).toBe(409);
    expect(excessIssue.body.message).toMatch(/Only 30 pieces eligible, requested 31 pieces/);
    const managementWrite = await request(app).post(`/api/v1/factory/materials/accessories/${accessoryId}/inward`)
      .set(auth(management))
      .send({ quantity_base: 5 });
    expect(managementWrite.status).toBe(403);
  });
});
