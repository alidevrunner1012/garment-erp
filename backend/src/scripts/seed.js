require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
if (process.env.NODE_ENV === 'production') {
  console.error('Demo seed is refused when NODE_ENV=production');
  process.exit(1);
}
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Customer = require('../models/Customer');
const Rack = require('../models/Rack');
const StockLedger = require('../models/StockLedger');
const Reconciliation = require('../models/Reconciliation');
const ReconciliationItem = require('../models/ReconciliationItem');
const ReconciliationScan = require('../models/ReconciliationScan');
const ReconciliationComment = require('../models/ReconciliationComment');
const ReconciliationScopeLock = require('../models/ReconciliationScopeLock');
const Sequence = require('../models/Sequence');

const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/garment-erp';

const seed = async () => {
  try {
    await mongoose.connect(URI);
    console.log('✅ Connected');
    await Promise.all([
      User.deleteMany({}), Product.deleteMany({}), Variant.deleteMany({}), Customer.deleteMany({}), Rack.deleteMany({}),
      StockLedger.deleteMany({}), Reconciliation.deleteMany({}), ReconciliationItem.deleteMany({}),
      ReconciliationScan.deleteMany({}), ReconciliationComment.deleteMany({}),
      ReconciliationScopeLock.deleteMany({}), Sequence.deleteMany({}),
    ]);
    console.log('🗑️  Cleared');

    const racks = await Rack.insertMany([
      { rack_code: 'A-01', location_desc: 'Zone A, Row 1, Shelf 1', zone: 'A' },
      { rack_code: 'A-02', location_desc: 'Zone A, Row 1, Shelf 2', zone: 'A' },
      { rack_code: 'B-01', location_desc: 'Zone B, Row 1, Shelf 1', zone: 'B' },
      { rack_code: 'B-02', location_desc: 'Zone B, Row 2, Shelf 1', zone: 'B' },
      { rack_code: 'C-01', location_desc: 'Zone C, Row 1, Shelf 1', zone: 'C' },
    ]);

    const seededUsers = await User.insertMany([
      { username: 'admin',     password: await bcrypt.hash('admin123', 12),   role: 'admin',    name: 'System Admin' },
      { username: 'manager1',  password: await bcrypt.hash('manager123', 12), role: 'manager',  name: 'Rajesh Kumar' },
      { username: 'salesman1', password: await bcrypt.hash('sales123', 12),   role: 'salesman', name: 'Amit Sharma' },
      { username: 'salesman2', password: await bcrypt.hash('sales123', 12),   role: 'salesman', name: 'Priya Singh' },
      { username: 'picker1',   password: await bcrypt.hash('pick123', 12),    role: 'picker',   name: 'Raju Yadav' },
      { username: 'picker2',   password: await bcrypt.hash('pick123', 12),    role: 'picker',   name: 'Suresh Patel' },
    ]);
    console.log('👥 Users created');

    const productDefs = [
      { style_code: 'TS-001', style_name: 'Classic Round Neck Tee', category: 'T-Shirts', brand: 'ThreadWorks', mrp: 399 },
      { style_code: 'TS-002', style_name: 'V-Neck Casual Tee',      category: 'T-Shirts', brand: 'ThreadWorks', mrp: 449 },
      { style_code: 'JN-001', style_name: 'Slim Fit Jeans',         category: 'Jeans',    brand: 'DenimCo',     mrp: 1299 },
      { style_code: 'JN-002', style_name: 'Regular Fit Jeans',      category: 'Jeans',    brand: 'DenimCo',     mrp: 1099 },
      { style_code: 'SH-001', style_name: 'Oxford Formal Shirt',    category: 'Shirts',   brand: 'FormalEdge',  mrp: 899 },
      { style_code: 'SH-002', style_name: 'Casual Linen Shirt',     category: 'Shirts',   brand: 'ThreadWorks', mrp: 699 },
      { style_code: 'JK-001', style_name: 'Bomber Jacket',          category: 'Jackets',  brand: 'UrbanEdge',   mrp: 2499 },
      { style_code: 'TR-001', style_name: 'Track Pants',            category: 'Trousers', brand: 'SportFit',    mrp: 599 },
    ];
    const products = await Product.insertMany(productDefs);
    console.log('👕 Products created');

    const colors = ['Black', 'White', 'Navy', 'Grey', 'Red'];
    const tSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
    const jSizes = ['28', '30', '32', '34', '36'];
    const variants = [];
    let bc = 100000;

    for (const p of products) {
      const pColors = colors.slice(0, Math.floor(Math.random() * 3) + 2);
      const pSizes = p.category === 'Jeans' ? jSizes : tSizes;
      for (const color of pColors) {
        for (const size of pSizes) {
          const rack = racks[Math.floor(Math.random() * racks.length)];
          variants.push({ product_id: p._id, color, size, barcode: 'BC' + (bc++), stock: Math.floor(Math.random() * 100) + 15, reserved_stock: 0, low_stock_threshold: 5, rack_id: rack._id });
        }
      }
    }
    const seededVariants = await Variant.insertMany(variants);
    console.log(`📊 ${variants.length} Variants created`);
    const seededAdmin = seededUsers.find((user) => user.role === 'admin');
    await StockLedger.insertMany(seededVariants.map((variant) => ({
      variant_id: variant._id,
      type: 'OPENING_BALANCE',
      qty_change: variant.stock,
      stock_before: 0,
      stock_after: variant.stock,
      revision: 0,
      ref_type: 'Seed',
      ref_id: variant._id,
      reason: 'Seed opening balance',
      user_id: seededAdmin._id,
    })));

    await Customer.insertMany([
      { name: 'Sharma Garments',  phone: '9876543210', address: 'Shop 12, Lajpat Nagar, Delhi',    gst: '07AABCS1429B1Z1' },
      { name: 'Fashion House',    phone: '9876543211', address: '45 Karol Bagh, Delhi' },
      { name: 'Trend Setters',    phone: '9876543212', address: 'Plot 78, Nehru Place, Delhi',     gst: '07AABCT5678D1Z1' },
      { name: 'Style Zone',       phone: '9876543213', address: 'Shop 3, Sarojini Nagar, Delhi' },
      { name: 'Metro Fashion',    phone: '9876543214', address: '22 Connaught Place, Delhi',       gst: '07AABCM9012E1Z1' },
    ]);
    console.log('🏪 Customers created');

    console.log('\n✅ Seed complete!');
    console.log('\nDemo credentials:');
    console.log('  admin     / admin123');
    console.log('  manager1  / manager123');
    console.log('  salesman1 / sales123');
    console.log('  picker1   / pick123\n');
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  }
};

seed();
