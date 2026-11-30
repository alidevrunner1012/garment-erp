const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Rack = require('../models/Rack');
const StockLedger = require('../models/StockLedger');
const { attachProductImages } = require('../services/productImageService');
const escapeRegex = (value) => String(value || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getProducts = async (req, res, next) => {
  try {
    const { search, category, brand, active, page = 1, limit = 50 } = req.query;
    const query = {};
    if (search) { const safe = escapeRegex(search); query.$or = [{ style_code: { $regex: safe, $options: 'i' } }, { style_name: { $regex: safe, $options: 'i' } }, { brand: { $regex: safe, $options: 'i' } }]; }
    if (category) query.category = { $regex: escapeRegex(category), $options: 'i' };
    if (brand) query.brand = { $regex: escapeRegex(brand), $options: 'i' };
    if (active !== undefined) query.active = active === 'true';
    const total = await Product.countDocuments(query);
    const products = await Product.find(query).sort({ style_code: 1 }).skip((page - 1) * limit).limit(Number(limit));
    const productsWithImages = await attachProductImages(products);
    res.json({ success: true, total, page: Number(page), products: productsWithImages });
  } catch (err) { next(err); }
};

const getProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    const variants = await Variant.find({ product_id: product._id, active: true }).populate('rack_id', 'rack_code location_desc').sort({ color: 1, size: 1 });
    const [productWithImages] = await attachProductImages([product]);
    res.json({ success: true, product: productWithImages, variants });
  } catch (err) { next(err); }
};

const createProduct = async (req, res, next) => {
  try {
    const allowed = (({ style_code, style_name, category, brand, mrp, cost_price, size, image, active }) => ({ style_code, style_name, category, brand, mrp, cost_price, size, image, active }))(req.body);
    const product = await Product.create({ ...allowed, created_by: req.user._id });
    res.status(201).json({ success: true, product });
  } catch (err) { next(err); }
};

const bulkCreateProducts = async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.products) ? req.body.products : [];
    if (!rows.length) return res.status(400).json({ success: false, message: 'No products supplied' });
    const created = [];
    const skipped = [];
    for (const row of rows) {
      const styleCode = String(row.style_code || '').trim().toUpperCase();
      const hasCostPrice = row.cost_price !== undefined && row.cost_price !== '';
      if (!styleCode || !row.style_name || !row.category || !row.brand || row.mrp === undefined || row.mrp === '') {
        skipped.push({ style_code: styleCode, reason: 'Missing required product fields' });
        continue;
      }
      if (hasCostPrice && (!Number.isFinite(Number(row.cost_price)) || Number(row.cost_price) < 0)) {
        skipped.push({ style_code: styleCode, reason: 'Cost price must be a non-negative number' });
        continue;
      }
      const exists = await Product.findOne({ style_code: styleCode });
      if (exists) { skipped.push({ style_code: styleCode, reason: 'Style code already exists' }); continue; }
      const product = await Product.create({
        style_code: styleCode, style_name: String(row.style_name).trim(), category: String(row.category).trim(),
        brand: String(row.brand).trim(), mrp: Number(row.mrp), cost_price: hasCostPrice ? Number(row.cost_price) : null, size: String(row.size || '').trim(),
        image: String(row.image || '').trim(), created_by: req.user._id,
      });
      // If SKU columns are supplied, create its first variant too.
      if (row.color && row.barcode) {
        let rackId = null;
        if (row.rack_code) { const rack = await Rack.findOne({ rack_code: String(row.rack_code).trim().toUpperCase(), active: true }); rackId = rack?._id || null; }
        const variant = await Variant.create({ product_id: product._id, color: String(row.color).trim(), size: String(row.size || '').trim(), barcode: String(row.barcode).trim(), stock: Number(row.stock || 0), low_stock_threshold: Number(row.low_stock_threshold || 10), rack_id: rackId });
        if (variant.stock > 0) {
          await StockLedger.create({
            variant_id: variant._id,
            type: 'OPENING_BALANCE',
            qty_change: variant.stock,
            stock_before: 0,
            stock_after: variant.stock,
            revision: 0,
            ref_type: 'Variant',
            ref_id: variant._id,
            reason: 'Initial variant stock imported with product',
            user_id: req.user._id,
          });
        }
      }
      created.push(product);
    }
    res.status(201).json({ success: true, created: created.length, skipped: skipped.length, products: created, skipped });
  } catch (err) { next(err); }
};

const updateProduct = async (req, res, next) => {
  try {
    const allowed = (({ style_code, style_name, category, brand, mrp, cost_price, size, image, active }) => ({ style_code, style_name, category, brand, mrp, cost_price, size, image, active }))(req.body);
    const product = await Product.findByIdAndUpdate(req.params.id, allowed, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, product });
  } catch (err) { next(err); }
};

const searchProducts = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) return res.json({ success: true, results: [] });
    const safe = escapeRegex(q);
    const products = await Product.find({ active: true, $or: [{ style_code: { $regex: safe, $options: 'i' } }, { style_name: { $regex: safe, $options: 'i' } }] }).limit(20);
    const productsWithImages = await attachProductImages(products);
    const results = await Promise.all(productsWithImages.map(async (p) => {
      const variants = await Variant.find({ product_id: p._id, active: true }).populate('rack_id', 'rack_code location_desc').select('color size stock reserved_stock barcode rack_id low_stock_threshold');
      const variantsWithAvail = variants.map((v) => ({ ...v.toObject(), available_stock: Math.max(0, v.stock - v.reserved_stock) }));
      return { ...p, variants: variantsWithAvail };
    }));
    res.json({ success: true, results });
  } catch (err) { next(err); }
};

const getCategories = async (req, res, next) => {
  try {
    const categories = await Product.distinct('category');
    const brands = await Product.distinct('brand');
    res.json({ success: true, categories, brands });
  } catch (err) { next(err); }
};

module.exports = { getProducts, getProduct, createProduct, bulkCreateProducts, updateProduct, searchProducts, getCategories };
