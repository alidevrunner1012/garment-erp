const Variant = require('../models/Variant');
const { adjustStock, getLowStockVariants } = require('../services/stockService');

const getVariants = async (req, res, next) => {
  try {
    const { product_id, color, size, low_stock, page = 1, limit = 100 } = req.query;
    if (low_stock === 'true') {
      const variants = await getLowStockVariants();
      return res.json({ success: true, count: variants.length, variants });
    }
    const query = { active: true };
    if (product_id) query.product_id = product_id;
    if (color) query.color = { $regex: color, $options: 'i' };
    if (size) query.size = size;
    const total = await Variant.countDocuments(query);
    const variants = await Variant.find(query).populate('product_id', 'style_code style_name brand mrp image size').populate('rack_id', 'rack_code location_desc').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit));
    res.json({ success: true, total, variants });
  } catch (err) { next(err); }
};

const createVariant = async (req, res, next) => {
  try {
    const variant = await Variant.create(req.body);
    await variant.populate('product_id', 'style_code style_name');
    await variant.populate('rack_id', 'rack_code location_desc');
    res.status(201).json({ success: true, variant });
  } catch (err) { next(err); }
};

const updateVariant = async (req, res, next) => {
  try {
    const variant = await Variant.findById(req.params.id);
    if (!variant) return res.status(404).json({ success: false, message: 'Variant not found' });
    Object.assign(variant, req.body);
    await variant.save();
    res.json({ success: true, variant });
  } catch (err) { next(err); }
};

const adjustStockAdmin = async (req, res, next) => {
  try {
    const { stock } = req.body;
    if (stock === undefined || stock < 0) return res.status(400).json({ success: false, message: 'Valid stock value required' });
    const variant = await adjustStock(req.params.id, stock, null);
    res.json({ success: true, variant });
  } catch (err) { next(err); }
};

const getByBarcode = async (req, res, next) => {
  try {
    const variant = await Variant.findOne({ barcode: req.params.barcode }).populate('product_id', 'style_code style_name brand mrp category image size').populate('rack_id', 'rack_code location_desc');
    if (!variant) return res.status(404).json({ success: false, message: 'Barcode not found' });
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
