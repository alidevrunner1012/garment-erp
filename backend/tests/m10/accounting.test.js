const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const { SupplierBill } = require('../../src/modules/factory/models/Accounting');
const { postSupplierBill, postPaymentOrReceipt, createCostSnapshot } = require('../../src/modules/factory/services/accountingService');

describe('M10 Factory accounting', () => {
  let mongo;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      mongoose.connection.createCollection('audit_logs').catch(() => {}),
      mongoose.connection.createCollection('fac_supplier_bills').catch(() => {}),
      mongoose.connection.createCollection('fac_invoices').catch(() => {}),
      mongoose.connection.createCollection('fac_credit_debit_notes').catch(() => {}),
      mongoose.connection.createCollection('fac_payments_receipts').catch(() => {}),
      mongoose.connection.createCollection('fac_cost_snapshots').catch(() => {}),
      mongoose.connection.createCollection('users').catch(() => {}),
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

  test('payment cannot exceed supplier bill outstanding', async () => {
    const actor = await User.create({ username: 'm10-account', password: 'password', role: 'factory', name: 'Accounts', portals: ['factory'], factory_roles: ['accounts'] });
    const bill = await postSupplierBill({
      billNo: 'BILL-1',
      supplierId: new mongoose.Types.ObjectId(),
      receivedQuantityBase: 1000,
      billedQuantityBase: 1000,
      ratePerUnitPaise: 100,
      taxPaise: 180,
      dueDate: '2026-12-31',
      actorId: actor._id,
    });
    expect(bill.total_paise).toBe(100180);
    await expect(postPaymentOrReceipt({
      type: 'PAYMENT',
      partyId: bill.supplier_id,
      mode: 'BANK',
      date: '2026-12-01',
      amountPaise: 100181,
      allocations: [{ document_type: 'SUPPLIER_BILL', document_id: bill._id, amount_paise: 100181 }],
      actorId: actor._id,
    })).rejects.toMatchObject({ code: 'PAYMENT_EXCEEDS_OUTSTANDING' });
  });

  test('cost snapshot components sum exactly to cost total', async () => {
    const actor = await User.create({ username: 'm10-cost', password: 'password', role: 'factory', name: 'Costing', portals: ['factory'], factory_roles: ['accounts'] });
    const snapshot = await createCostSnapshot({
      poId: new mongoose.Types.ObjectId(),
      articleId: new mongoose.Types.ObjectId(),
      fabricPaise: 4000,
      accessoriesPaise: 2000,
      stitchingPaise: 3000,
      overheadPaise: 1000,
      poRatePaise: 12000,
      bomVariancePaise: 250,
      actorId: actor._id,
    });
    expect(snapshot.total_cost_paise).toBe(10000);
    expect(snapshot.margin_paise).toBe(2000);
  });
});
