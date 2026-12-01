const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const Product = require('../../src/models/Product');
const ProductImage = require('../../src/models/ProductImage');
const Reconciliation = require('../../src/models/Reconciliation');
const ReconciliationItem = require('../../src/models/ReconciliationItem');
const ReconciliationScopeLock = require('../../src/models/ReconciliationScopeLock');
const ReconciliationScan = require('../../src/models/ReconciliationScan');
const Sequence = require('../../src/models/Sequence');
const StockLedger = require('../../src/models/StockLedger');
const User = require('../../src/models/User');
const Variant = require('../../src/models/Variant');
const localStorage = require('../../src/services/imageStorage');
const { saveProductImages, processImageFile } = require('../../src/services/productImageService');
const {
  applyAdjustments,
  createReconciliation,
  submitForReview,
  submitScans,
} = require('../../src/services/reconciliationService');

describe('Warehouse reconciliation and product image enhancements', () => {
  let mongo;
  const storedImageKeys = [];

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      Product.init(),
      ProductImage.init(),
      Reconciliation.init(),
      ReconciliationItem.init(),
      ReconciliationScopeLock.init(),
      ReconciliationScan.init(),
      Sequence.init(),
      StockLedger.init(),
      User.init(),
      Variant.init(),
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

  afterEach(async () => {
    await Promise.all(storedImageKeys.splice(0).map((key) => localStorage.remove(key)));
  });

  const createInventory = async ({ stock = 10, reserved = 0 } = {}) => {
    const admin = await User.create({
      username: `admin-${new mongoose.Types.ObjectId()}`,
      password: 'password',
      role: 'admin',
      name: 'Test Admin',
    });
    const product = await Product.create({
      style_code: `TEST-${new mongoose.Types.ObjectId()}`,
      style_name: 'Test shirt',
      category: 'Shirts',
      brand: 'Test',
      mrp: 100,
      cost_price: 50,
    });
    const variant = await Variant.create({
      product_id: product._id,
      color: 'Blue',
      size: 'M',
      barcode: `BAR-${new mongoose.Types.ObjectId()}`,
      stock,
      reserved_stock: reserved,
    });
    return { admin, product, variant };
  };

  test('reconciliation scans are idempotent and include stock movements through the scan revision', async () => {
    const { admin, variant } = await createInventory();
    const { audit } = await createReconciliation({ type: 'full', startedBy: admin._id });
    await Variant.updateOne({ _id: variant._id }, { $set: { stock: 12, stock_revision: 1 } });
    await StockLedger.create({
      variant_id: variant._id,
      type: 'INBOUND',
      qty_change: 2,
      stock_before: 10,
      stock_after: 12,
      revision: 1,
      reason: 'Receipt during audit',
    });

    const scan = {
      barcode: variant.barcode,
      scan_id: '0c7f5a42-6334-4fd8-86a3-4f8915a66baa',
      qty: 10,
    };
    const first = await submitScans({ auditId: audit._id, scans: [scan], userId: admin._id });
    const retry = await submitScans({ auditId: audit._id, scans: [scan], userId: admin._id });
    const item = await ReconciliationItem.findOne({ reconciliation_id: audit._id });

    expect(first.results[0]).toEqual(expect.objectContaining({ expected_qty: 12, counted_qty: 10 }));
    expect(retry.results[0]).toEqual(expect.objectContaining({ duplicate: true }));
    expect(item.counted_qty).toBe(10);

    await submitForReview(audit._id);
    const applied = await applyAdjustments({
      auditId: audit._id,
      userId: admin._id,
      lines: [{
        item_id: item._id,
        decision: 'adjust',
        reason_code: 'Miscount/data entry error',
      }],
    });
    const updatedVariant = await Variant.findById(variant._id);
    const adjustment = await StockLedger.findOne({ type: 'RECON_ADJUST', ref_id: audit._id });

    expect(applied.completed).toBe(true);
    expect(updatedVariant.stock).toBe(10);
    expect(adjustment.qty_change).toBe(-2);
    expect(await ReconciliationScopeLock.exists({ variant_id: variant._id })).toBeNull();
  });

  test('reconciliation adjustment cannot reduce stock below reservations', async () => {
    const { admin, variant } = await createInventory({ stock: 10, reserved: 9 });
    const { audit } = await createReconciliation({ type: 'full', startedBy: admin._id });
    await submitScans({
      auditId: audit._id,
      userId: admin._id,
      scans: [{
        barcode: variant.barcode,
        scan_id: 'cb165479-992a-40c1-8c81-6b713531b3e8',
        qty: 8,
      }],
    });
    await submitForReview(audit._id);
    const item = await ReconciliationItem.findOne({ reconciliation_id: audit._id });

    await expect(applyAdjustments({
      auditId: audit._id,
      userId: admin._id,
      lines: [{
        item_id: item._id,
        decision: 'adjust',
        reason_code: 'Miscount/data entry error',
      }],
    })).rejects.toThrow('would reduce stock below reserved or zero');

    const unchanged = await Variant.findById(variant._id);
    expect(unchanged.stock).toBe(10);
    expect(unchanged.reserved_stock).toBe(9);
    expect(await StockLedger.countDocuments({ type: 'RECON_ADJUST' })).toBe(0);
  });

  test('product image uploads normalize valid images and deduplicate content', async () => {
    const { admin, product } = await createInventory();
    const buffer = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 30, g: 90, b: 150 },
      },
    }).png().toBuffer();
    const file = { originalname: 'shirt.png', mimetype: 'image/png', buffer };

    const processed = await processImageFile(file);
    expect(processed.width).toBe(8);
    expect(processed.height).toBe(8);
    expect(processed.buffer.subarray(8, 12).toString('ascii')).toBe('WEBP');
    await expect(processImageFile({
      ...file,
      buffer: Buffer.from('not an image'),
    })).rejects.toMatchObject({ statusCode: 400 });

    const first = await saveProductImages(product._id, [file], admin._id);
    storedImageKeys.push(...first.images.map((image) => image.storage_key));
    const duplicate = await saveProductImages(product._id, [file], admin._id);

    expect(first.created).toBe(1);
    expect(first.images[0].is_primary).toBe(true);
    expect(duplicate.created).toBe(0);
    expect(duplicate.duplicates).toBe(1);
    expect(await ProductImage.countDocuments({ product_id: product._id })).toBe(1);
  });
});
