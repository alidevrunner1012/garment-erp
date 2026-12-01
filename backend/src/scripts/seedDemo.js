const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');
const crypto = require('crypto');
const fs = require('fs/promises');
const sharp = require('sharp');
const { parseLocalMongoUri } = require('../../../scripts/localConfig');

const DEMO_PASSWORD = 'Gie@Demo2026';
process.env.GIE_DEMO_SEED = '1';
mongoose.plugin((schema) => {
  if (!schema.path('is_demo')) {
    schema.add({ is_demo: { type: Boolean, default: () => process.env.GIE_DEMO_SEED === '1' } });
  }
});

const User = require('../models/User');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Customer = require('../models/Customer');
const Rack = require('../models/Rack');
const WhSetting = require('../modules/warehouse/models/Setting');
const { FeatureFlag } = require('../modules/shared/featureFlags');
const CpUser = require('../modules/customer/models/Customer');
const CpPriceList = require('../modules/customer/models/PriceList');
const { registerCustomer, approveCustomer } = require('../modules/customer/services/authService');
const { confirmStockIn } = require('../services/stockInService');
const { saveProductImages } = require('../services/productImageService');
const { createOrder, assignOrder, submitPick, cancelOrder } = require('../services/orderService');
const { createReconciliation, submitScans, submitForReview, applyAdjustments } = require('../services/reconciliationService');
const localStorage = require('../services/imageStorage');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Reconciliation = require('../models/Reconciliation');
const ReconciliationItem = require('../models/ReconciliationItem');
const Buyer = require('../modules/factory/models/Buyer');
const Article = require('../modules/factory/models/Article');
const FactoryMaster = require('../modules/factory/models/FactoryMaster');
const BuyerPO = require('../modules/factory/models/BuyerPO');
const BOM = require('../modules/factory/models/BOM');
const { createBuyer, createArticle, createFactoryMaster } = require('../modules/factory/services/masterService');
const { createBuyerPO, confirmBuyerPO } = require('../modules/factory/services/poService');
const { createBOM } = require('../modules/factory/services/bomService');
const { savePOPlan } = require('../modules/factory/services/planningService');
const FabricLot = require('../modules/factory/models/FabricLot');
const FabricRoll = require('../modules/factory/models/FabricRoll');
const LabRequest = require('../modules/factory/models/LabRequest');
const Accessory = require('../modules/factory/models/Accessory');
const { privateUploadDir } = require('../modules/shared/files');
const {
  createFabricInward,
  inspectFabricRoll,
  requestLabSample,
  decideLab,
  bulkReleaseLot,
  createAccessory,
  receiveAccessory,
} = require('../modules/factory/services/materialsService');

const assertLocalReplicaSet = async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seeding is refused in production');
  const uri = process.env.MONGODB_URI;
  parseLocalMongoUri(uri);
  const configured = new URL(uri);
  if (configured.searchParams.get('replicaSet') !== 'rs0') {
    throw new Error('Demo seeding requires the local rs0 replica set; use npm run dev or npm run setup');
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (hello.setName !== 'rs0' || !hello.isWritablePrimary) {
    throw new Error('Demo seeding requires a writable local rs0 primary');
  }
};

const resetDemoData = async () => {
  const images = await mongoose.connection.db.collection('productimages')
    .find({ is_demo: true }, { projection: { storage_key: 1 } }).toArray();
  for (const image of images) await localStorage.remove(image.storage_key).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const files = await mongoose.connection.db.collection('fac_files')
    .find({ is_demo: true }, { projection: { storage_key: 1 } }).toArray();
  for (const file of files) await fs.unlink(path.join(privateUploadDir(), path.basename(file.storage_key))).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const collections = await mongoose.connection.db.listCollections().toArray();
  let removed = 0;
  for (const { name } of collections) {
    const result = await mongoose.connection.db.collection(name).deleteMany({ is_demo: true });
    removed += result.deletedCount;
  }
  console.log(`Removed ${removed} demo-tagged documents; non-demo data was left untouched.`);
};

const ensureUser = async ({ username, password, name, role, portals, factory_roles = [] }) => {
  let user = await User.findOne({ username });
  if (!user) {
    user = await User.create({ username, password, name, role, portals, factory_roles, active: true });
  }
  return user;
};

const ensureWarehouseUsers = async () => {
  const admin = await ensureUser({
    username: 'admin', password: 'admin123', name: 'System Admin', role: 'admin', portals: ['warehouse'],
  });
  const manager = await ensureUser({
    username: 'manager1', password: 'manager123', name: 'Rajesh Kumar', role: 'manager', portals: ['warehouse', 'office'],
  });
  const salesman = await ensureUser({
    username: 'salesman1', password: 'sales123', name: 'Amit Sharma', role: 'salesman', portals: ['warehouse'],
  });
  const picker = await ensureUser({
    username: 'picker1', password: 'pick123', name: 'Raju Yadav', role: 'picker', portals: ['warehouse'],
  });
  const officePortals = Array.isArray(manager.portals) ? manager.portals : ['warehouse'];
  if (!officePortals.includes('office')) {
    manager.portals = [...new Set([...officePortals, 'office'])];
    manager.token_version = (manager.token_version || 0) + 1;
    await manager.save();
  }

  const factoryRoles = [
    'factory_admin', 'management', 'merchandiser', 'purchase', 'store', 'lab_coordinator',
    'quality', 'cutting', 'production', 'jobwork_manager', 'finishing', 'packing', 'dispatch', 'accounts',
  ];
  const factoryUsers = [];
  for (const role of factoryRoles) {
    factoryUsers.push(await ensureUser({
      username: role === 'factory_admin' ? 'factory_admin' : `factory_${role}`,
      password: DEMO_PASSWORD,
      name: role.replace(/_/g, ' '),
      role: 'factory',
      portals: ['factory'],
      factory_roles: [role],
    }));
  }
  return { admin, manager, salesman, picker, factoryUsers };
};

const ensureFactoryDemoData = async ({ factoryUsers }) => {
  const merchandiser = factoryUsers.find((user) => user.factory_roles.includes('merchandiser'));
  if (!merchandiser) throw new Error('Factory demo seed requires the merchandiser account');
  let buyer = await Buyer.findOne({ code: 'DEMO-BUYER-F1' });
  if (!buyer) buyer = await createBuyer({ payload: { code: 'DEMO-BUYER-F1', name: 'GIE Demo Buyer' }, actorId: merchandiser._id });

  let article = await Article.findOne({ article_no: 'DEMO-ART-F1' });
  if (!article) {
    article = await createArticle({
      payload: {
        article_no: 'DEMO-ART-F1',
        description: 'GIE Demo Core Shirt',
        category: 'Shirt',
        unit: 'pieces',
        hsn: '',
      },
      actorId: merchandiser._id,
    });
  }

  const ensureMaster = async (kind, code, name, config = {}) => {
    let master = await FactoryMaster.findOne({ kind, code });
    if (!master) master = await createFactoryMaster({ kind, payload: { code, name, config }, actorId: merchandiser._id });
    return master;
  };
  const colour = await ensureMaster('colour', 'DEMO-NAVY-F1', 'Demo Navy');
  const sizeSet = await ensureMaster('size_set', 'DEMO-SIZES-F1', 'Demo Core Sizes', { sizes: ['M', 'L'] });
  const fabricQuality = await ensureMaster('fabric_quality', 'DEMO-COTTON-F1', 'Demo Cotton', {
    inspection_max_points_per_100_sqyd: 40,
    lab_limits: {
      shrinkage_warp_percent: { min: 0, max: 3 },
      shrinkage_weft_percent: { min: 0, max: 3 },
      wash_fastness: { min: 4, max: 5 },
      rubbing_dry: { min: 4, max: 5 },
      rubbing_wet: { min: 3, max: 5 },
      perspiration: { min: 4, max: 5 },
      light: { min: 4, max: 8 },
      gsm_actual: { min: 170, max: 190 },
    },
  });
  const accessory = await ensureMaster('accessory', 'DEMO-BUTTON-F1', 'Demo Button');
  const supplier = await ensureMaster('supplier', 'DEMO-SUPPLIER-F1', 'GIE Demo Supplier');
  await ensureMaster('unit', 'DEMO-UNIT-F1', 'Pieces', { base_unit: 'piece' });
  await ensureMaster('stitching_line', 'DEMO-LINE-F1', 'Demo Line');
  await ensureMaster('worker', 'DEMO-WORKER-F1', 'Demo Worker');
  await ensureMaster('defect', 'DEMO-DEFECT-F1', 'Demo Defect');
  await ensureMaster('packing_template', 'DEMO-PACK-F1', 'Demo Carton', { units_per_carton: 20 });
  await ensureMaster('holiday', 'DEMO-HOLIDAY-F1', 'Demo Holiday');

  let po = await BuyerPO.findOne({ buyer_id: buyer._id, buyer_po_no: 'DEMO-BPO-F1' });
  if (!po) {
    po = await createBuyerPO({
      buyerId: buyer._id,
      buyerPoNo: 'DEMO-BPO-F1',
      poDate: new Date().toISOString().slice(0, 10),
      deliveryDate: new Date(Date.now() + (45 * 86400000)).toISOString().slice(0, 10),
      paymentTerms: '30 days',
      lines: [{
        article_id: article._id,
        rate_per_piece_paise: 250000,
        matrix: [
          { colour: colour.name, size: sizeSet.config.sizes[0], quantity: 10 },
          { colour: colour.name, size: sizeSet.config.sizes[1], quantity: 10 },
        ],
      }],
      actorId: merchandiser._id,
      idempotencyKey: 'b6f1c6e8-e56d-4caa-a2bb-c56e685d2412',
    });
  }

  let bom = await BOM.findOne({ article_id: article._id, version: 1 });
  if (!bom) {
    bom = await createBOM({
      payload: {
        article_id: article._id,
        version: 1,
        fabric_consumption: [{
          fabric_quality_id: fabricQuality._id,
          wastage_percent: 5,
          consumption_by_size: sizeSet.config.sizes.map((size) => ({ size, quantity_base: 100 })),
        }],
        accessories: [{ accessory_item_id: accessory._id, quantity_per_piece_base: 1 }],
      },
      actorId: merchandiser._id,
      idempotencyKey: '8e3f9f38-c8d4-45f2-9ec0-3fcf66dd0d6a',
    });
  }
  if (!po.planned_milestones) po = await savePOPlan({ poId: po._id, actorId: merchandiser._id });
  const management = factoryUsers.find((user) => user.factory_roles.includes('management'));
  if (po.status === 'DRAFT') po = await confirmBuyerPO({ poId: po._id, actorId: management._id });
  await ensureFactoryMaterialsDemoData({ factoryUsers, supplier, fabricQuality, article });
  return { buyer, article, po, bom };
};

const ensureFactoryMaterialsDemoData = async ({ factoryUsers, supplier, fabricQuality, article }) => {
  const actor = (role) => factoryUsers.find((user) => user.factory_roles.includes(role));
  const store = actor('store');
  const labCoordinator = actor('lab_coordinator');
  const quality = actor('quality');
  if (!store || !labCoordinator || !quality) throw new Error('Factory materials demo seed requires store, lab, and quality accounts');

  const ensureLot = async ({ lotNo, rollId, quantityBase, shadeBand }) => {
    let lot = await FabricLot.findOne({ lot_no: lotNo });
    let roll = await FabricRoll.findOne({ roll_id: rollId });
    if (!lot && !roll) {
      const inward = await createFabricInward({
        lotNo,
        supplierId: supplier._id,
        fabricQualityId: fabricQuality._id,
        rolls: [{
          roll_id: rollId,
          supplier_roll_no: `${rollId}-SUP`,
          quantity_base: quantityBase,
          width_cm: 150,
          gsm: 180,
          shade_band: shadeBand,
        }],
        actorId: store._id,
        idempotencyKey: `seed:${lotNo}`,
      });
      lot = inward.lot;
      roll = inward.rolls[0];
    } else if (!lot || !roll) {
      throw new Error(`Incomplete seeded fabric inward: ${lotNo}`);
    }
    return { lot, roll };
  };

  const sampleLot = await ensureLot({
    lotNo: 'DEMO-LOT-LAB-F2',
    rollId: 'DEMO-ROLL-LAB-F2',
    quantityBase: 20000,
    shadeBand: 'DEMO-NAVY-A',
  });
  if (!await LabRequest.findOne({ lot_id: sampleLot.lot._id })) {
    await requestLabSample({
      lotId: sampleLot.lot._id,
      rollId: sampleLot.roll._id,
      articleId: article._id,
      labId: labCoordinator._id,
      quantityBase: 2000,
      actorId: labCoordinator._id,
      idempotencyKey: 'seed:demo-lab-sample-f2',
    });
  }

  const approvedLot = await ensureLot({
    lotNo: 'DEMO-LOT-RELEASED-F2',
    rollId: 'DEMO-ROLL-RELEASED-F2',
    quantityBase: 40000,
    shadeBand: 'DEMO-NAVY-A',
  });
  let lab = await LabRequest.findOne({ lot_id: approvedLot.lot._id });
  if (!lab) {
    lab = await requestLabSample({
      lotId: approvedLot.lot._id,
      rollId: approvedLot.roll._id,
      articleId: article._id,
      labId: labCoordinator._id,
      quantityBase: 2000,
      actorId: labCoordinator._id,
      idempotencyKey: 'seed:demo-released-sample-f2',
    });
  }
  if (lab.status === 'SAMPLE_REQUESTED') lab = await decideLab({ labId: lab._id, status: 'SUBMITTED', actorId: labCoordinator._id });
  if (lab.status === 'SUBMITTED') lab = await decideLab({
    labId: lab._id,
    status: 'REPORT_RECEIVED',
    report: {
      shrinkage_warp_percent: 2,
      shrinkage_weft_percent: 2,
      wash_fastness: 4,
      rubbing_dry: 4,
      rubbing_wet: 3,
      perspiration: 4,
      light: 4,
      gsm_actual: 180,
    },
    actorId: labCoordinator._id,
  });
  if (lab.status === 'REPORT_RECEIVED') lab = await decideLab({ labId: lab._id, status: 'QUALITY_REVIEW', actorId: quality._id });
  if (lab.status === 'QUALITY_REVIEW') lab = await decideLab({ labId: lab._id, status: 'APPROVED', reason: 'Seeded advisory meets specification', actorId: quality._id });
  if (!approvedLot.lot.bulk_released) await bulkReleaseLot({ lotId: approvedLot.lot._id, actorId: quality._id, reason: 'Seeded bulk release' });
  if (approvedLot.roll.inspection_status !== 'APPROVED') {
    await inspectFabricRoll({
      rollId: approvedLot.roll._id,
      points: [],
      notes: 'Seeded Quality inspection',
      shadeBand: approvedLot.roll.shade_band,
      actorId: quality._id,
    });
  }

  let stock = await Accessory.findOne({ item_code: 'DEMO-ACC-F2' });
  if (!stock) {
    stock = await createAccessory({
      payload: { item_code: 'DEMO-ACC-F2', name: 'Demo four-hole button', unit_scale: 1, unit_name: 'piece', reorder_level_base: 100 },
      actorId: store._id,
    });
  }
  if (stock.balance_base === 0) {
    await receiveAccessory({
      accessoryId: stock._id,
      quantityBase: 50,
      actorId: store._id,
      idempotencyKey: 'seed:demo-accessory-inward-f2',
    });
  }
};

const ensureWarehouseMasterData = async (admin) => {
  const rackDefs = [
    ['A-01', 'A', 'Zone A, Row 1, Shelf 1'],
    ['A-02', 'A', 'Zone A, Row 1, Shelf 2'],
    ['B-01', 'B', 'Zone B, Row 1, Shelf 1'],
    ['B-02', 'B', 'Zone B, Row 2, Shelf 1'],
    ['C-01', 'C', 'Zone C, Row 1, Shelf 1'],
  ];
  const racks = [];
  for (const [rack_code, zone, location_desc] of rackDefs) {
    let rack = await Rack.findOne({ rack_code });
    if (!rack) rack = await Rack.create({ rack_code, zone, location_desc });
    racks.push(rack);
  }

  const products = [];
  for (let index = 1; index <= 40; index += 1) {
    const style_code = `GIE-${String(index).padStart(3, '0')}`;
    let product = await Product.findOne({ style_code });
    if (!product) {
      product = await Product.create({
        style_code,
        style_name: `GIE Demo Garment ${String(index).padStart(2, '0')}`,
        category: ['Shirts', 'T-Shirts', 'Trousers', 'Jackets'][index % 4],
        brand: ['ThreadWorks', 'GIE Essentials', 'North Loom'][index % 3],
        mrp: 399 + (index * 37),
        cost_price: 180 + (index * 19),
        active: true,
      });
    }
    products.push(product);
  }

  const colors = ['Black', 'Navy'];
  const sizes = ['S', 'M', 'L', 'XL'];
  const variants = [];
  const newVariants = [];
  let barcodeNumber = 1;
  for (const [productIndex, product] of products.entries()) {
    const count = productIndex < 20 ? 8 : 7;
    for (let variantIndex = 0; variantIndex < count; variantIndex += 1) {
      const colorIndex = Math.floor(variantIndex / 4);
      const sizeIndex = variantIndex % 4;
      if (count === 7 && colorIndex === 1 && sizeIndex === 3) continue;
      const barcode = `GIEBC${String(barcodeNumber).padStart(7, '0')}`;
      barcodeNumber += 1;
      let variant = await Variant.findOne({ barcode });
      if (!variant) {
        variant = await Variant.create({
          product_id: product._id,
          color: colors[colorIndex],
          size: sizes[sizeIndex],
          barcode,
          stock: 0,
          reserved_stock: 0,
          low_stock_threshold: 5,
          rack_id: racks[productIndex % racks.length]._id,
          active: true,
        });
        newVariants.push({ variantId: variant._id, quantity: barcode === 'GIEBC0000001' ? 50 : (barcodeNumber % 31 === 0 ? 2 : 18 + (barcodeNumber % 23)) });
      }
      variants.push(variant);
    }
  }

  if (newVariants.length) {
    const digest = crypto.createHash('sha256')
      .update(newVariants.map((entry) => String(entry.variantId)).sort().join('-'))
      .digest('hex').slice(0, 24);
    await confirmStockIn({
      items: newVariants.map((entry) => ({ variantId: entry.variantId, quantity: entry.quantity })),
      adminId: admin._id,
      batchId: `demo-opening-${digest}`,
      reference: 'GIE local demo opening stock',
    });
  }

  const refreshedVariants = await Variant.find({ _id: { $in: variants.map((variant) => variant._id) } });
  const variantsById = new Map(refreshedVariants.map((variant) => [String(variant._id), variant]));
  const currentVariants = variants.map((variant) => variantsById.get(String(variant._id)));

  for (const [index, product] of products.entries()) {
    const imageExists = await mongoose.connection.db.collection('productimages')
      .countDocuments({ product_id: product._id });
    if (imageExists) continue;
    const color = { r: 25 + (index * 23) % 200, g: 35 + (index * 41) % 190, b: 45 + (index * 59) % 180 };
    const imageBuffer = await sharp({
      create: { width: 256, height: 256, channels: 3, background: color },
    }).png().toBuffer();
    await saveProductImages(product._id, [{
      originalname: `${product.style_code}.png`,
      mimetype: 'image/png',
      buffer: imageBuffer,
    }], admin._id);
  }

  let customer = await Customer.findOne({ phone: '9876543299' });
  if (!customer) {
    customer = await Customer.create({
      name: 'GIE Demo Buyer',
      phone: '9876543299',
      address: 'Local demo address',
      gst: '',
    });
  }

  await Promise.all([
    WhSetting.findOneAndUpdate({ key: 'saleable_source' }, { $set: { value: 'warehouse_available' } }, { upsert: true, new: true, setDefaultsOnInsert: true }),
    WhSetting.findOneAndUpdate({ key: 'display_mode' }, { $set: { value: 'exact' } }, { upsert: true, new: true, setDefaultsOnInsert: true }),
    WhSetting.findOneAndUpdate({ key: 'grn_overdue_days' }, { $set: { value: 7 } }, { upsert: true, new: true, setDefaultsOnInsert: true }),
    WhSetting.findOneAndUpdate({ key: 'eway_bill_threshold_paise' }, { $set: { value: 5000000 } }, { upsert: true, new: true, setDefaultsOnInsert: true }),
  ]);
  return { products, variants: currentVariants, customer };
};

const ensureCustomerAccount = async ({ email, mobile, companyName, salesman, warehouseCustomer, canViewPrices, approve }) => {
  let customer = await CpUser.findOne({ email });
  if (customer && !customer.is_demo) throw new Error(`The local demo email ${email} is already owned by a non-demo account`);
  if (!customer) {
    const created = await registerCustomer({
      company_name: companyName,
      contact_person: 'Demo Buyer',
      mobile,
      email,
      billing_address: 'Local demo address',
      shipping_address: 'Local demo address',
      password: DEMO_PASSWORD,
    }, { notify: false });
    customer = await CpUser.findById(created._id);
  }
  if (approve && customer.status === 'PENDING') {
    customer = await approveCustomer({
      customerId: customer._id,
      canViewPrices,
      warehouseCustomerId: warehouseCustomer._id,
      accountOwnerSalesmanId: salesman._id,
      isDemo: true,
    });
  } else if (customer.status === 'ACTIVE' && (
    customer.can_view_prices !== canViewPrices ||
    String(customer.warehouse_customer_id) !== String(warehouseCustomer._id) ||
    String(customer.account_owner_salesman_id) !== String(salesman._id)
  )) {
    customer.can_view_prices = canViewPrices;
    customer.warehouse_customer_id = warehouseCustomer._id;
    customer.account_owner_salesman_id = salesman._id;
    await customer.save();
  }
  return customer;
};

const ensureCustomerPortalUsers = async ({ admin, salesman, warehouseCustomer, variants, products }) => {
  const activeWithPrices = await ensureCustomerAccount({
    email: 'demo@gie.local',
    mobile: '9876543298',
    companyName: 'GIE Demo Retail',
    salesman,
    warehouseCustomer,
    canViewPrices: true,
    approve: true,
  });
  const activeWithoutPrices = await ensureCustomerAccount({
    email: 'demo-unpriced@gie.local',
    mobile: '9876543297',
    companyName: 'GIE Demo No Price',
    salesman,
    warehouseCustomer,
    canViewPrices: false,
    approve: true,
  });
  const pending = await ensureCustomerAccount({
    email: 'demo-pending@gie.local',
    mobile: '9876543296',
    companyName: 'GIE Demo Pending',
    salesman,
    warehouseCustomer,
    canViewPrices: false,
    approve: false,
  });

  if (activeWithPrices.status === 'ACTIVE') {
    const existing = await CpPriceList.findOne({ customer_id: activeWithPrices._id, is_deleted: false });
    if (!existing) {
      const productById = new Map(products.map((product) => [String(product._id), product]));
      await CpPriceList.create({
        name: 'GIE Demo Retail Prices',
        customer_id: activeWithPrices._id,
        lines: variants.map((variant) => ({
          variant_id: variant._id,
          price_paise: Math.round((productById.get(String(variant.product_id))?.mrp || 0) * 80),
        })),
        created_by: admin._id,
      });
    }
  }
  return { activeWithPrices, activeWithoutPrices, pending };
};

const ensureFeatureFlags = async () => {
  for (const portal of ['warehouse', 'factory', 'customer', 'office']) {
    await FeatureFlag.findOneAndUpdate(
      { portal },
      { $set: { enabled: true, maintenance: false } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
};

const ensureOrders = async ({ admin, salesman, picker, customer, variants }) => {
  const stockVariant = await Variant.findOne({ barcode: 'GIEBC0000001' });
  const orderVariant = variants.find((variant) => String(variant._id) !== String(stockVariant?._id));
  if (!stockVariant || !orderVariant) return;
  const createIfMissing = async (tag, variant, qty) => {
    const existing = await Order.findOne({ is_demo: true, notes: `LOCAL_DEMO:${tag}` });
    if (existing) return existing;
    return createOrder({
      customerId: customer._id,
      salesmanId: salesman._id,
      items: [{ variantId: variant._id, qty }],
      notes: `LOCAL_DEMO:${tag}`,
    });
  };

  const backorder = await createIfMissing('backorder-60', stockVariant, 60);
  if (backorder.status === 'pending') {
    await assignOrder({ orderId: backorder._id, pickerId: picker._id, actorId: admin._id });
  }

  const pickingOrder = await createIfMissing('picking', variants[2], 2);
  if (pickingOrder.status === 'pending') {
    await assignOrder({ orderId: pickingOrder._id, pickerId: picker._id, actorId: admin._id });
  }

  const partialOrder = await createIfMissing('partial-shortage', variants[4], 5);
  if (partialOrder.status === 'pending' || partialOrder.status === 'picking') {
    const item = await OrderItem.findOne({ order_id: partialOrder._id, status: 'pending' });
    await submitPick({
      orderId: partialOrder._id,
      pickerId: picker._id,
      actorRole: 'picker',
      picks: [{ orderItemId: item._id, pickedQty: 3 }],
      shortageReason: 'GIE local demo shortage',
    });
  }

  const completed = await createIfMissing('completed', variants[6], 2);
  if (completed.status === 'pending' || completed.status === 'picking') {
    const item = await OrderItem.findOne({ order_id: completed._id, status: 'pending' });
    await submitPick({
      orderId: completed._id,
      pickerId: picker._id,
      actorRole: 'picker',
      picks: [{ orderItemId: item._id, pickedQty: 2 }],
    });
  }

  const cancelled = await createIfMissing('cancelled', variants[8], 1);
  if (['pending', 'picking'].includes(cancelled.status)) await cancelOrder(cancelled._id, admin._id);

  await createIfMissing('pending', variants[9], 1);
};

const ensureReconciliations = async ({ admin, variants }) => {
  const active = await Reconciliation.findOne({ notes: 'LOCAL_DEMO:active-audit' });
  if (!active && variants[10]) {
    await createReconciliation({
      type: 'custom',
      scope: { variant_ids: [variants[10]._id] },
      freeze_picking: true,
      notes: 'LOCAL_DEMO:active-audit',
      startedBy: admin._id,
    });
  }

  const completed = await Reconciliation.findOne({ notes: 'LOCAL_DEMO:completed-audit' });
  if (completed || !variants[12]) return;
  const { audit } = await createReconciliation({
    type: 'custom',
    scope: { variant_ids: [variants[12]._id] },
    notes: 'LOCAL_DEMO:completed-audit',
    startedBy: admin._id,
  });
  const count = Math.max(0, variants[12].stock - 1);
  await submitScans({
    auditId: audit._id,
    userId: admin._id,
    scans: [{
      barcode: variants[12].barcode,
      scan_id: crypto.randomUUID(),
      qty: count,
    }],
  });
  await submitForReview(audit._id);
  const item = await ReconciliationItem.findOne({ reconciliation_id: audit._id });
  await applyAdjustments({
    auditId: audit._id,
    userId: admin._id,
    lines: [{
      item_id: item._id,
      decision: 'adjust',
      reason_code: 'Miscount/data entry error',
      remarks: 'Local demo variance',
    }],
  });
};

const seedDemo = async () => {
  await assertLocalReplicaSet();
  if (process.argv.includes('--reset')) await resetDemoData();
  const users = await ensureWarehouseUsers();
  const factoryData = await ensureFactoryDemoData(users);
  const inventory = await ensureWarehouseMasterData(users.admin);
  const customerPortalUsers = await ensureCustomerPortalUsers({
    admin: users.admin,
    salesman: users.salesman,
    warehouseCustomer: inventory.customer,
    variants: inventory.variants,
    products: inventory.products,
  });
  await ensureFeatureFlags();
  await ensureOrders({ ...users, customer: inventory.customer, variants: inventory.variants });
  await ensureReconciliations({ admin: users.admin, variants: inventory.variants });
  console.log(JSON.stringify({
    seeded: true,
    users: {
      warehouse: ['admin', 'manager1', 'salesman1', 'picker1'],
      factory: users.factoryUsers.length,
      office: 'manager1',
      customers: {
        active_with_prices: customerPortalUsers.activeWithPrices.email,
        active_without_prices: customerPortalUsers.activeWithoutPrices.email,
        pending: customerPortalUsers.pending.email,
      },
    },
    products: inventory.products.length,
    variants: inventory.variants.length,
    factoryDemo: {
      buyer: factoryData.buyer.code,
      article: factoryData.article.article_no,
      po: factoryData.po.po_number,
      bomVersion: factoryData.bom.version,
    },
    demoCredentials: {
      warehouse: 'admin/admin123; manager1/manager123; salesman1/sales123; picker1/pick123',
      factory: `factory_admin/${DEMO_PASSWORD} and factory_<department>/${DEMO_PASSWORD}`,
      office: 'manager1/manager123',
      customer: `demo@gie.local/${DEMO_PASSWORD}; demo-unpriced@gie.local/${DEMO_PASSWORD}; demo-pending@gie.local/${DEMO_PASSWORD} (pending approval)`,
    },
  }, null, 2));
};

if (require.main === module) {
  seedDemo()
    .catch((error) => {
      console.error(`Demo seed failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { seedDemo };
