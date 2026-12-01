const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../../src/models/User');
const Buyer = require('../../src/modules/factory/models/Buyer');
const Article = require('../../src/modules/factory/models/Article');
const FactoryMaster = require('../../src/modules/factory/models/FactoryMaster');
const FabricLot = require('../../src/modules/factory/models/FabricLot');
const FabricRoll = require('../../src/modules/factory/models/FabricRoll');
const Accessory = require('../../src/modules/factory/models/Accessory');
const { createBuyerPO } = require('../../src/modules/factory/services/poService');
const { calculateRequirements, createBOM } = require('../../src/modules/factory/services/bomService');

describe('F1 BOM and requirement calculation', () => {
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

  test('uses current approved stock, applies wastage, and replays idempotent BOM creates', async () => {
    const actor = await User.create({
      username: 'f1-bom-test',
      password: 'password',
      role: 'factory',
      name: 'F1 BOM Test',
      portals: ['factory'],
      factory_roles: ['merchandiser'],
    });
    const buyer = await Buyer.create({ code: 'BUY-F1', name: 'F1 Buyer', created_by: actor._id });
    const article = await Article.create({
      article_no: 'ART-F1',
      description: 'F1 sample article',
      category: 'Garment',
      unit: 'pieces',
      created_by: actor._id,
    });
    const fabricQuality = await FactoryMaster.create({ kind: 'fabric_quality', code: 'FQ-F1', name: 'F1 fabric' });
    const accessoryMaster = await FactoryMaster.create({ kind: 'accessory', code: 'ZIP-F1', name: 'F1 zip' });
    const payload = {
      article_id: article._id,
      version: 1,
      fabric_consumption: [{
        fabric_quality_id: fabricQuality._id,
        wastage_percent: 20,
        consumption_by_size: [{ size: 'M', quantity_base: 5 }],
      }],
      accessories: [{ accessory_item_id: accessoryMaster._id, quantity_per_piece_base: 2 }],
    };

    const bom = await createBOM({ payload, actorId: actor._id, idempotencyKey: 'b6f1c6e8-e56d-4caa-a2bb-c56e685d2412' });
    const replay = await createBOM({ payload, actorId: actor._id, idempotencyKey: 'b6f1c6e8-e56d-4caa-a2bb-c56e685d2412' });
    expect(String(replay._id)).toBe(String(bom._id));
    expect(replay.$locals.replayed).toBe(true);

    await FabricLot.create({
      lot_no: 'LOT-F1',
      supplier_id: new mongoose.Types.ObjectId(),
      fabric_quality_id: fabricQuality._id,
      lab_status: 'APPROVED',
      bulk_released: true,
      balance_base: 100,
    });
    const lot = await FabricLot.findOne({ lot_no: 'LOT-F1' });
    await FabricRoll.create({
      roll_id: 'ROLL-F1',
      supplier_roll_no: 'SUP-ROLL-F1',
      lot_id: lot._id,
      supplier_id: lot.supplier_id,
      quantity_base: 100,
      balance_base: 80,
      width_cm: 150,
      gsm: 180,
      inspection_status: 'APPROVED',
    });
    await Accessory.create({
      item_code: 'ZIP-F1',
      name: 'F1 zip',
      unit_scale: 1,
      unit_name: 'piece',
      balance_base: 5,
    });
    const po = await createBuyerPO({
      buyerId: buyer._id,
      buyerPoNo: 'BUYER-PO-F1',
      poDate: '2026-11-30',
      deliveryDate: '2027-01-15',
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 1000,
        matrix: [{ colour: 'Navy', size: 'M', quantity: 10 }],
      }],
      actorId: actor._id,
    });

    const requirements = await calculateRequirements({ poId: po._id });
    expect(requirements.fabric[String(fabricQuality._id)]).toBe(60);
    expect(requirements.accessories[String(accessoryMaster._id)]).toBe(20);
    expect(requirements.available[String(fabricQuality._id)]).toBe(80);
    expect(requirements.available[String(accessoryMaster._id)]).toBe(5);
    expect(requirements.shortfalls).toEqual([{
      item_id: String(accessoryMaster._id),
      type: 'accessory',
      required: 20,
      available: 5,
      shortfall: 15,
    }]);
  });
});
