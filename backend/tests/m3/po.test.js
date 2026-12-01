const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const Buyer = require('../../src/modules/factory/models/Buyer');
const Article = require('../../src/modules/factory/models/Article');
const StageBalance = require('../../src/modules/factory/models/StageBalance');
const StageLedger = require('../../src/modules/factory/models/StageLedger');
const { createBuyerPO, amendBuyerPO, confirmBuyerPO, recomputeLines } = require('../../src/modules/factory/services/poService');
const User = require('../../src/models/User');

describe('M3 Buyer PO rules', () => {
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

  test('server recomputes PO totals from the matrix', () => {
    const result = recomputeLines([{
      article_id: new mongoose.Types.ObjectId(),
      rate_per_piece_paise: 1250,
      matrix: [
        { colour: 'Blue', size: 'M', quantity: 10 },
        { colour: 'Blue', size: 'L', quantity: 15 },
      ],
    }]);
    expect(result.totalQuantity).toBe(25);
    expect(result.totalValuePaise).toBe(31250);
  });

  test('duplicate buyer PO is refused and amendment below cut quantity is refused', async () => {
    const actor = await User.create({
      username: 'm3-management',
      password: 'password',
      role: 'factory',
      name: 'M3 Management',
      portals: ['factory'],
      factory_roles: ['management'],
    });
    const buyer = await Buyer.create({ code: 'BUY1', name: 'Buyer One', created_by: actor._id });
    const article = await Article.create({
      article_no: 'ART1',
      description: 'Test article',
      category: 'Shirt',
      unit: 'pieces',
      created_by: actor._id,
    });
    const payload = {
      buyerId: buyer._id,
      buyerPoNo: 'BPO-1',
      poDate: '2026-11-30',
      deliveryDate: '2027-01-15',
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 1000,
        matrix: [{ colour: 'Blue', size: 'M', quantity: 10 }],
      }],
      actorId: actor._id,
    };
    const po = await createBuyerPO(payload);
    expect(po.total_quantity).toBe(10);
    expect(po.total_value_paise).toBe(10000);

    await expect(createBuyerPO(payload)).rejects.toMatchObject({ code: 'CONFLICT' });

    const matrix = po.lines[0].matrix[0];
    await StageBalance.findOneAndUpdate(
      { po_item_id: matrix._id },
      { $set: { cut_ok: 5 } },
    );
    await expect(amendBuyerPO({
      poId: po._id,
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 1000,
        matrix: [{ colour: 'Blue', size: 'M', quantity: 4 }],
      }],
      reason: 'Test reduction',
      actorId: actor._id,
    })).rejects.toMatchObject({ code: 'CONFLICT', eligible: 5, requested: 4 });
  });

  test('merchandising can revise a draft with a version check but cannot edit a confirmed PO', async () => {
    const actor = await User.create({
      username: 'f1-draft-edit',
      password: 'password',
      role: 'factory',
      name: 'F1 Draft Edit',
      portals: ['factory'],
      factory_roles: ['merchandiser'],
    });
    const buyer = await Buyer.create({ code: 'BUY2', name: 'Buyer Two', created_by: actor._id });
    const article = await Article.create({
      article_no: 'ART2',
      description: 'Second test article',
      category: 'Shirt',
      unit: 'pieces',
      created_by: actor._id,
    });
    const po = await createBuyerPO({
      buyerId: buyer._id,
      buyerPoNo: 'BPO-2',
      poDate: '2026-11-30',
      deliveryDate: '2027-01-15',
      lines: [{ article_id: article._id, rate_per_piece_paise: 1000, matrix: [{ colour: 'Red', size: 'M', quantity: 10 }] }],
      actorId: actor._id,
    });
    await expect(amendBuyerPO({
      poId: po._id,
      lines: [{ article_id: article._id, rate_per_piece_paise: 1000, matrix: [{ colour: 'Red', size: 'M', quantity: 11 }] }],
      reason: 'Stale draft edit',
      actorId: actor._id,
      expectedVersion: po.__v + 1,
      draftOnly: true,
    })).rejects.toMatchObject({ code: 'VERSION_CONFLICT', statusCode: 409 });
    const revised = await amendBuyerPO({
      poId: po._id,
      lines: [{ article_id: article._id, rate_per_piece_paise: 1200, matrix: [{ colour: 'Red', size: 'M', quantity: 12 }] }],
      reason: 'Correct draft quantity',
      actorId: actor._id,
      expectedVersion: po.__v,
      draftOnly: true,
    });
    expect(revised.total_quantity).toBe(12);
    expect(revised.total_value_paise).toBe(14400);
    expect(revised.revisions).toHaveLength(1);
    const balance = await StageBalance.findOne({ po_id: po._id });
    expect(balance).toMatchObject({ ordered: 12, balance_po: 12 });
    expect(await StageLedger.find({ po_id: po._id, stage: 'PO_AMENDMENT' }).select('quantity').lean()).toMatchObject([{ quantity: 2 }]);
    await confirmBuyerPO({ poId: po._id, actorId: actor._id });
    await expect(amendBuyerPO({
      poId: po._id,
      lines: [{ article_id: article._id, rate_per_piece_paise: 1200, matrix: [{ colour: 'Red', size: 'M', quantity: 12 }] }],
      reason: 'Late draft update',
      actorId: actor._id,
      expectedVersion: revised.__v,
      draftOnly: true,
    })).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
