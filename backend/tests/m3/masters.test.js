const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const FactoryMaster = require('../../src/modules/factory/models/FactoryMaster');
const {
  archiveFactoryMaster,
  createFactoryMaster,
  getHistory,
  importFactoryRecords,
  importFactoryMasters,
  isValidGstin,
  listMasters,
  updateFactoryMaster,
} = require('../../src/modules/factory/services/masterService');

describe('F1 Factory master workflows', () => {
  let mongo;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    for (const model of Object.values(mongoose.models)) await model.init();
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
  });

  test('dry-runs CSV rows before audited import and supports versioned master history', async () => {
    const actor = await User.create({
      username: 'f1-master-test',
      password: 'password',
      role: 'factory',
      name: 'F1 Master Test',
      portals: ['factory'],
      factory_roles: ['merchandiser'],
    });
    expect(isValidGstin('27AAPFU0939F1ZV')).toBe(true);
    expect(isValidGstin('27AAPFU0939F1ZA')).toBe(false);

    const rows = [
      { code: 'SUP-1', name: 'Supplier One', config: { city: 'Pune' } },
      { code: 'SUP-1', name: 'Duplicate Supplier', config: {} },
    ];
    const preview = await importFactoryMasters({ kind: 'supplier', rows, actorId: actor._id, dryRun: true });
    expect(preview).toMatchObject({ dry_run: true, ready_count: 1, conflict_count: 1 });
    expect(await FactoryMaster.countDocuments({ kind: 'supplier' })).toBe(0);

    await importFactoryMasters({
      kind: 'supplier',
      rows: [{ code: 'SUP-1', name: 'Supplier One', config: { city: 'Pune' } }],
      actorId: actor._id,
      dryRun: false,
    });
    const master = await FactoryMaster.findOne({ kind: 'supplier', code: 'SUP-1' });
    const updated = await updateFactoryMaster({
      kind: 'supplier',
      id: master._id,
      payload: { name: 'Supplier One Updated' },
      actorId: actor._id,
      expectedVersion: master.__v,
    });
    expect(updated.name).toBe('Supplier One Updated');
    await expect(updateFactoryMaster({
      kind: 'supplier',
      id: master._id,
      payload: { name: 'Stale update' },
      actorId: actor._id,
      expectedVersion: master.__v,
    })).rejects.toMatchObject({ code: 'VERSION_CONFLICT', statusCode: 409 });

    const page = await listMasters({ kind: 'supplier', search: 'Updated' });
    expect(page.items.map((row) => row.code)).toEqual(['SUP-1']);
    const history = await getHistory({ entity: 'FacFactoryMaster', id: master._id });
    expect(history.items.map((entry) => entry.action)).toEqual(['FACTORY_MASTER_UPDATED', 'FACTORY_MASTER_CREATED']);
    await archiveFactoryMaster({ kind: 'supplier', id: master._id, actorId: actor._id, expectedVersion: updated.__v });
    expect(await listMasters({ kind: 'supplier' })).toMatchObject({ total: 0 });

    const buyerPreview = await importFactoryRecords({
      kind: 'buyer',
      rows: [{ code: 'BUY-CSV', name: 'CSV Buyer', credit_days: '30' }],
      actorId: actor._id,
      dryRun: true,
    });
    expect(buyerPreview).toMatchObject({ ready_count: 1, conflict_count: 0, dry_run: true });
    await importFactoryRecords({
      kind: 'buyer',
      rows: [{ code: 'BUY-CSV', name: 'CSV Buyer', credit_days: '30' }],
      actorId: actor._id,
      dryRun: false,
    });
    await importFactoryRecords({
      kind: 'article',
      rows: [{ article_no: 'ART-CSV', description: 'CSV Article', category: 'Shirt', unit: 'piece' }],
      actorId: actor._id,
      dryRun: false,
    });
    expect(await mongoose.model('FacBuyer').countDocuments({ code: 'BUY-CSV' })).toBe(1);
    expect(await mongoose.model('FacArticle').countDocuments({ article_no: 'ART-CSV' })).toBe(1);
  });
});
