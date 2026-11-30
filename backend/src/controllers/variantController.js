const Variant = require('../models/Variant');
const { adjustStock, getLowStockVariants } = require('../services/stockService');
const StockLedger = require('../models/StockLedger');
const { attachProductImages, attachVariantProductImages } = require('../services/productImageService');

const getVariants = async (req, res, next) => {
  try {
    const { product_id, color, size, low_stock, page = 1, limit = 100 } = req.query;
    if (low_stock === 'true') {
      const variants = await getLowStockVariants();
      const products = await attachProductImages(variants.map((variant) => variant.product).filter(Boolean));
      const productById = new Map(products.map((product) => [String(product._id), product]));
      return res.json({
        success: true,
        count: variants.length,
        variants: variants.map((variant) => ({ ...variant, product: productById.get(String(variant.product?._id)) || variant.product })),
      });
    }
    const query = { active: true };
    if (product_id) query.product_id = product_id;
    if (color) query.color = { $regex: String(color).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (size) query.size = size;
    const total = await Variant.countDocuments(query);
    const variants = await Variant.find(query).populate('product_id', 'style_code style_name brand mrp image size').populate('rack_id', 'rack_code location_desc').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit));
    res.json({ success: true, total, variants: await attachVariantProductImages(variants) });
  } catch (err) { next(err); }
};

const createVariant = async (req, res, next) => {
  try {
    const allowed = (({ product_id, color, size, barcode, stock, reserved_stock, low_stock_threshold, rack_id, active }) => ({ product_id, color, size, barcode, stock, reserved_stock, low_stock_threshold, rack_id, active }))(req.body);
    const variant = await Variant.create(allowed);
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
        reason: 'Initial variant stock',
        user_id: req.user._id,
      });
    }
    await variant.populate('product_id', 'style_code style_name');
    await variant.populate('rack_id', 'rack_code location_desc');
    res.status(201).json({ success: true, variant });
  } catch (err) { next(err); }
};

const updateVariant = async (req, res, next) => {
  try {
    const variant = await Variant.findById(req.params.id);
    if (!variant) return res.status(404).json({ success: false, message: 'Variant not found' });
    if (req.body.stock !== undefined && Number(req.body.stock) !== variant.stock) {
      return res.status(400).json({ success: false, message: 'Use the stock adjustment endpoint with a reason to change stock' });
    }
    if (req.body.reserved_stock !== undefined && Number(req.body.reserved_stock) !== variant.reserved_stock) {
      return res.status(400).json({ success: false, message: 'Reserved stock is managed by order reservations' });
    }
    const allowed = (({ product_id, color, size, barcode, low_stock_threshold, rack_id, active }) => ({ product_id, color, size, barcode, low_stock_threshold, rack_id, active }))(req.body);
    const updates = { ...allowed };
    delete updates.stock;
    delete updates.reserved_stock;
    if (updates.rack_id === '') updates.rack_id = null;
    Object.assign(variant, updates);
    await variant.save();
    res.json({ success: true, variant });
  } catch (err) { next(err); }
};

const adjustStockAdmin = async (req, res, next) => {
  try {
    const { stock, reason } = req.body;
    if (stock === undefined || stock < 0) return res.status(400).json({ success: false, message: 'Valid stock value required' });
    const variant = await adjustStock(req.params.id, stock, reason, req.user._id);
    res.json({ success: true, variant });
  } catch (err) { next(err); }
};

const getByBarcode = async (req, res, next) => {
  try {
    let variant = await Variant.findOne({ barcode: req.params.barcode }).populate('product_id', 'style_code style_name brand mrp category image size').populate('rack_id', 'rack_code location_desc');
    if (!variant) return res.status(404).json({ success: false, message: 'Barcode not found' });
    [variant] = await attachVariantProductImages([variant]);
    res.json({ success: true, variant });
  } catch (err) { next(err); }
};

const deleteVariant = async (req, res, next) => {
  try {
    const variant = await Variant.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
    if (!variant) return res.status(404).json({ success: false, message: 'Variant not found' });
    res.json({ success: true, message: 'Variant deactivated' });
  } catch (err) { next(err); }
};

module.exports = { getVariants, createVariant, updateVariant, adjustStockAdmin, getByBarcode, deleteVariant };
