const Product = require('../models/Product');
const Variant = require('../models/Variant');

const getProducts = async (req, res, next) => {
  try {
    const { search, category, brand, active, page = 1, limit = 50 } = req.query;
    const query = {};
    if (search) query.$or = [{ style_code: { $regex: search, $options: 'i' } }, { style_name: { $regex: search, $options: 'i' } }, { brand: { $regex: search, $options: 'i' } }];
    if (category) query.category = { $regex: category, $options: 'i' };
    if (brand) query.brand = { $regex: brand, $options: 'i' };
    if (active !== undefined) query.active = active === 'true';
    const total = await Product.countDocuments(query);
    const products = await Product.find(query).sort({ style_code: 1 }).skip((page - 1) * limit).limit(Number(limit));
    res.json({ success: true, total, page: Number(page), products });
  } catch (err) { next(err); }
};

const getProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    const variants = await Variant.find({ product_id: product._id, active: true }).populate('rack_id', 'rack_code location_desc').sort({ color: 1, size: 1 });
    res.json({ success: true, product, variants });
  } catch (err) { next(err); }
};

const createProduct = async (req, res, next) => {
  try {
    const product = await Product.create({ ...req.body, created_by: req.user._id });
    res.status(201).json({ success: true, product });
  } catch (err) { next(err); }
};

const updateProduct = async (req, res, next) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, product });
  } catch (err) { next(err); }
};

const searchProducts = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) return res.json({ success: true, results: [] });
    const products = await Product.find({ active: true, $or: [{ style_code: { $regex: q, $options: 'i' } }, { style_name: { $regex: q, $options: 'i' } }] }).limit(20);
    const results = await Promise.all(products.map(async (p) => {
      const variants = await Variant.find({ product_id: p._id, active: true }).populate('rack_id', 'rack_code location_desc').select('color size stock reserved_stock barcode rack_id low_stock_threshold');
      const variantsWithAvail = variants.map((v) => ({ ...v.toObject(), available_stock: Math.max(0, v.stock - v.reserved_stock) }));
      return { ...p.toObject(), variants: variantsWithAvail };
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

module.exports = { getProducts, getProduct, createProduct, updateProduct, searchProducts, getCategories };
