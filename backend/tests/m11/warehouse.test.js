const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const Variant = require('../../src/models/Variant');
const Product = require('../../src/models/Product');
const { createGRN, submitGRN, postGRNToStock } = require('../../src/modules/warehouse/services/grnService');

describe('M11 Warehouse additive layer', () => {
  let mongo;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      mongoose.connection.createCollection('wh_grns').catch(() => {}),
      mongoose.connection.createCollection('audit_logs').catch(() => {}),
      mongoose.connection.createCollection('stockledgers').catch(() => {}),
      mongoose.connection.createCollection('variants').catch(() => {}),
      mongoose.connection.createCollection('products').catch(() => {}),
    ]);
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  test('GRN submission is immutable and stock changes only on explicit post', async () => {
    const actor = await User.create({ username: 'm11-admin', password: 'password', role: 'admin', name: 'M11 Admin', portals: ['warehouse'], factory_roles: [] });
    const product = await Product.create({ style_code: 'M11-1', style_name: 'M11', category: 'Test', brand: 'Test', mrp: 100 });
    const variant = await Variant.create({ product_id: product._id, color: 'Blue', size: 'M', barcode: 'M11-1-BM', stock: 20, reserved_stock: 0 });
    const grn = await createGRN({
      challanNo: 'CH/26-27/0001',
      lines: [{ variant_id: variant._id, article: 'M11-1', colour: 'Blue', size: 'M', received_qty: 10, damaged_qty: 2, remarks: 'Test receipt' }],
      actorId: actor._id,
    });
    expect(grn.status).toBe('DRAFT');
    expect((await Variant.findById(variant._id)).stock).toBe(20);

    await expect(postGRNToStock({ grnId: grn._id, actorId: actor._id })).rejects.toMatchObject({ code: 'CONFLICT' });
    const submitted = await submitGRN({ grnId: grn._id, actorId: actor._id });
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.submitted_at).toBeInstanceOf(Date);

    const posted = await postGRNToStock({ grnId: grn._id, actorId: actor._id });
    expect(posted.status).toBe('POSTED');
    expect((await Variant.findById(variant._id)).stock).toBe(28);
  });
});
