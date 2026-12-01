const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const AuditLog = require('../../src/modules/shared/audit/auditLog');
const User = require('../../src/models/User');
const Buyer = require('../../src/modules/factory/models/Buyer');
const BuyerPO = require('../../src/modules/factory/models/BuyerPO');
const Article = require('../../src/modules/factory/models/Article');
const StageBalance = require('../../src/modules/factory/models/StageBalance');
const JobWork = require('../../src/modules/factory/models/JobWork');
const { receiveJobWork, receiveFinishing, recordQC, packCarton, createDispatch } = require('../../src/modules/factory/services/productionFlowService');

describe('M5-M8 production flow', () => {
  let mongo;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      mongoose.connection.createCollection('fac_stage_ledger').catch(() => {}),
      mongoose.connection.createCollection('fac_stage_balances').catch(() => {}),
      mongoose.connection.createCollection('fac_job_challans').catch(() => {}),
      mongoose.connection.createCollection('audit_logs').catch(() => {}),
      mongoose.connection.createCollection('fac_cartons').catch(() => {}),
      mongoose.connection.createCollection('fac_dispatches').catch(() => {}),
      mongoose.connection.createCollection('fac_finishing_records').catch(() => {}),
      mongoose.connection.createCollection('fac_qc_records').catch(() => {}),
      mongoose.connection.createCollection('fac_buyers').catch(() => {}),
      mongoose.connection.createCollection('fac_articles').catch(() => {}),
      mongoose.connection.createCollection('fac_pos').catch(() => {}),
      mongoose.connection.createCollection('users').catch(() => {}),
    ]);
    await AuditLog.init();
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  test('job work 1000 issued and 850 received leaves 150 pending', async () => {
    const actor = await User.create({
      username: 'flow-user',
      password: 'password',
      role: 'factory',
      name: 'Flow User',
      portals: ['factory'],
      factory_roles: ['jobwork_manager'],
    });
    const po = await BuyerPO.create({
      po_number: 'PO/26-27/0001',
      buyer_id: new mongoose.Types.ObjectId(),
      buyer_po_no: 'BUY-1',
      po_date: '2026-11-30',
      delivery_date: '2027-01-30',
      lines: [],
      total_quantity: 1000,
      total_value_paise: 100000,
      created_by: actor._id,
    });
    const challan = await JobWork.create({
      challan_no: 'JC-1',
      contractor_id: new mongoose.Types.ObjectId(),
      po_id: po._id,
      issued_quantity: 1000,
      pending_quantity: 1000,
      created_by: actor._id,
    });
    const poItemId = new mongoose.Types.ObjectId();
    await StageBalance.create({
      po_item_id: poItemId,
      po_id: po._id,
      article_id: new mongoose.Types.ObjectId(),
      colour: 'Blue',
      size: 'M',
      ordered: 1000,
      cut_ok: 1000,
      stitch_issued: 1000,
      balance_po: 1000,
    });
    const received = await receiveJobWork({
      challanId: challan._id,
      poItemId,
      okQuantity: 850,
      rejectedQuantity: 0,
      approvedShortQuantity: 0,
      actorId: actor._id,
    });
    expect(received.pending_quantity).toBe(150);
    const balance = await StageBalance.findOne({ po_item_id: poItemId });
    expect(balance.stitch_ok).toBe(850);
  });

  test('packing requires QC and partial dispatch leaves the PO balance correct', async () => {
    const actor = await User.create({
      username: 'flow-packer',
      password: 'password',
      role: 'factory',
      name: 'Flow Packer',
      portals: ['factory'],
      factory_roles: ['packing', 'dispatch'],
    });
    const buyer = await Buyer.create({ code: 'FLOW', name: 'Flow Buyer', created_by: actor._id });
    const article = await Article.create({
      article_no: 'FLOW-A',
      description: 'Flow Article',
      category: 'Shirt',
      unit: 'pieces',
      created_by: actor._id,
    });
    const po = await BuyerPO.create({
      po_number: 'PO/26-27/0002',
      buyer_id: buyer._id,
      buyer_po_no: 'FLOW-2',
      po_date: '2026-11-30',
      delivery_date: '2027-02-01',
      lines: [{ article_id: article._id, ordered_quantity: 100, cut_quantity: 100, line_total_paise: 10000, matrix: [{ colour: 'Blue', size: 'M', quantity: 100 }], rate_per_piece_paise: 100 }],
      total_quantity: 100,
      total_value_paise: 10000,
      status: 'IN_PRODUCTION',
      created_by: actor._id,
    });
    const poItemId = new mongoose.Types.ObjectId();
    await StageBalance.create({
      po_item_id: poItemId,
      po_id: po._id,
      article_id: article._id,
      colour: 'Blue',
      size: 'M',
      ordered: 100,
      cut_ok: 100,
      stitch_issued: 100,
      stitch_ok: 100,
      finish_received: 100,
      finish_pass: 100,
      qc_pass: 100,
      packed: 0,
      balance_po: 100,
    });

    await expect(packCarton({
      poId: po._id,
      poItemId,
      quantity: 101,
      cartonNumber: 'CARTON-NO-QC',
      actorId: actor._id,
    })).rejects.toMatchObject({ code: 'PACKING_WITHOUT_QC' });

    const carton40 = await packCarton({
      poId: po._id,
      poItemId,
      quantity: 40,
      cartonNumber: 'CARTON-1',
      actorId: actor._id,
    });
    const dispatch = await createDispatch({
      poId: po._id,
      dispatchType: 'BUYER',
      dispatchDate: '2026-12-01',
      cartonIds: [carton40._id],
      invoiceNo: 'INV-1',
      actorId: actor._id,
    });
    expect(dispatch.dispatch_type).toBe('BUYER');
    const balance = await StageBalance.findOne({ po_item_id: poItemId });
    expect(balance.dispatched).toBe(40);
    expect(balance.balance_po).toBe(60);
  });

  test('rework never adds QC passed pieces', async () => {
    const actor = await User.create({
      username: 'qc-user',
      password: 'password',
      role: 'factory',
      name: 'QC User',
      portals: ['factory'],
      factory_roles: ['quality'],
    });
    const poItemId = new mongoose.Types.ObjectId();
    const po = await BuyerPO.create({
      po_number: 'PO/26-27/0003',
      buyer_id: new mongoose.Types.ObjectId(),
      buyer_po_no: 'QC-1',
      po_date: '2026-11-30',
      delivery_date: '2027-02-01',
      lines: [],
      total_quantity: 10,
      total_value_paise: 1000,
      created_by: actor._id,
    });
    await StageBalance.create({
      po_item_id: poItemId,
      po_id: po._id,
      article_id: new mongoose.Types.ObjectId(),
      colour: 'Black',
      size: 'L',
      ordered: 10,
      finish_pass: 10,
      qc_pass: 0,
      balance_po: 10,
    });
    await recordQC({
      poId: po._id,
      poItemId,
      decision: 'REWORK',
      quantity: 10,
      reworkQuantity: 10,
      actorId: actor._id,
    });
    const balance = await StageBalance.findOne({ po_item_id: poItemId });
    expect(balance.qc_pass).toBe(0);
    expect(balance.qc_rework).toBe(10);
  });
});
