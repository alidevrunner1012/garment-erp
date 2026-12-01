const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const FabricLot = require('../../src/modules/factory/models/FabricLot');
const FabricRoll = require('../../src/modules/factory/models/FabricRoll');
const FabricMovement = require('../../src/modules/factory/models/FabricMovement');
const AuditLog = require('../../src/modules/shared/audit/auditLog');
const { Idempotency } = require('../../src/modules/shared/idempotency/idempotency');
const User = require('../../src/models/User');
const { issueFabricToCutting, requestLabSample } = require('../../src/modules/factory/services/materialsService');

describe('M4 fabric gate', () => {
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
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      mongoose.connection.createCollection('fac_fabric_movements').catch(() => {}),
      mongoose.connection.createCollection('audit_logs').catch(() => {}),
      mongoose.connection.createCollection('shared_idempotency').catch(() => {}),
    ]);
  });

  test('cutting issue refuses an unapproved lot and is revocation-safe', async () => {
    const actor = await User.create({
      username: 'm4-store',
      password: 'password',
      role: 'factory',
      name: 'M4 Store',
      portals: ['factory'],
      factory_roles: ['store'],
    });
    const lot = await FabricLot.create({
      lot_no: 'LOT-1',
      supplier_id: new mongoose.Types.ObjectId(),
      fabric_quality_id: new mongoose.Types.ObjectId(),
      lab_status: 'APPROVED',
      bulk_released: false,
      balance_base: 10000,
      created_by: actor._id,
    });
    const roll = await FabricRoll.create({
      roll_id: 'ROLL-1',
      supplier_roll_no: 'S1',
      lot_id: lot._id,
      supplier_id: lot.supplier_id,
      quantity_base: 10000,
      balance_base: 10000,
      width_cm: 150,
      gsm: 180,
      inspection_status: 'APPROVED',
      created_by: actor._id,
    });

    await expect(issueFabricToCutting({
      lotId: lot._id,
      rollId: roll._id,
      quantityBase: 100,
      poId: new mongoose.Types.ObjectId(),
      actorId: actor._id,
    })).rejects.toMatchObject({ code: 'LAB_NOT_APPROVED' });

    lot.bulk_released = true;
    await lot.save();
    await issueFabricToCutting({
      lotId: lot._id,
      rollId: roll._id,
      quantityBase: 100,
      poId: new mongoose.Types.ObjectId(),
      actorId: actor._id,
    });
    lot.lab_status = 'REJECTED';
    lot.bulk_released = false;
    await lot.save();
    await expect(issueFabricToCutting({
      lotId: lot._id,
      rollId: roll._id,
      quantityBase: 100,
      poId: new mongoose.Types.ObjectId(),
      actorId: actor._id,
    })).rejects.toMatchObject({ code: 'LAB_NOT_APPROVED' });
  });

  test('20 parallel roll issues never exceed balance', async () => {
    const actor = await User.create({
      username: 'm4-cutting',
      password: 'password',
      role: 'factory',
      name: 'M4 Cutting',
      portals: ['factory'],
      factory_roles: ['cutting'],
    });
    const lot = await FabricLot.create({
      lot_no: 'LOT-2',
      supplier_id: new mongoose.Types.ObjectId(),
      fabric_quality_id: new mongoose.Types.ObjectId(),
      lab_status: 'APPROVED',
      bulk_released: true,
      balance_base: 10000,
      created_by: actor._id,
    });
    const roll = await FabricRoll.create({
      roll_id: 'ROLL-2',
      supplier_roll_no: 'S2',
      lot_id: lot._id,
      supplier_id: lot.supplier_id,
      quantity_base: 100,
      balance_base: 100,
      width_cm: 150,
      gsm: 180,
      inspection_status: 'APPROVED',
      created_by: actor._id,
    });
    const results = await Promise.allSettled(Array.from({ length: 20 }, (_, index) => issueFabricToCutting({
      lotId: lot._id,
      rollId: roll._id,
      quantityBase: 10,
      poId: new mongoose.Types.ObjectId(),
      layId: new mongoose.Types.ObjectId(),
      actorId: actor._id,
      idempotencyKey: `parallel-${index}`,
    })));
    const fulfilled = results.filter((entry) => entry.status === 'fulfilled');
    const rejected = results.filter((entry) => entry.status === 'rejected');
    expect(fulfilled).toHaveLength(10);
    expect(rejected).toHaveLength(10);
    const updated = await FabricRoll.findById(roll._id);
    expect(updated.balance_base).toBe(0);
  });

  test('lab sample request records a 20 metre lot deduction', async () => {
    const actor = await User.create({
      username: 'm4-lab',
      password: 'password',
      role: 'factory',
      name: 'M4 Lab',
      portals: ['factory'],
      factory_roles: ['lab_coordinator'],
    });
    const lot = await FabricLot.create({
      lot_no: 'LOT-3',
      supplier_id: new mongoose.Types.ObjectId(),
      fabric_quality_id: new mongoose.Types.ObjectId(),
      lab_status: 'INWARD_ENTERED',
      balance_base: 5000,
      created_by: actor._id,
    });
    const roll = await FabricRoll.create({
      roll_id: 'ROLL-3',
      supplier_roll_no: 'S3',
      lot_id: lot._id,
      supplier_id: lot.supplier_id,
      quantity_base: 5000,
      balance_base: 5000,
      width_cm: 150,
      gsm: 180,
      created_by: actor._id,
    });
    const lab = await requestLabSample({
      lotId: lot._id,
      rollId: roll._id,
      articleId: new mongoose.Types.ObjectId(),
      labId: new mongoose.Types.ObjectId(),
      quantityBase: 2000,
      actorId: actor._id,
    });
    expect(lab.status).toBe('SAMPLE_REQUESTED');
    const updated = await FabricLot.findById(lot._id);
    expect(updated.balance_base).toBe(3000);
    expect((await FabricRoll.findById(roll._id)).balance_base).toBe(3000);
  });
});
