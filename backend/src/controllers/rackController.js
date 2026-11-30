const Rack = require('../models/Rack');
const Variant = require('../models/Variant');

// GET /api/racks
const getRacks = async (req, res, next) => {
  try {
    const { search } = req.query;
    const query = {};
    if (search) query.$or = [
      { rack_code: { $regex: String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { location_desc: { $regex: String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ];
    const racks = await Rack.find(query).sort({ rack_code: 1 });
    res.json({ success: true, racks });
  } catch (err) { next(err); }
};

// POST /api/racks
const createRack = async (req, res, next) => {
  try {
    const allowed = (({ rack_code, location_desc, zone, active }) => ({ rack_code, location_desc, zone, active }))(req.body);
    const rack = await Rack.create(allowed);
    res.status(201).json({ success: true, rack });
  } catch (err) { next(err); }
};

// PATCH /api/racks/:id
const updateRack = async (req, res, next) => {
  try {
    const allowed = (({ rack_code, location_desc, zone, active }) => ({ rack_code, location_desc, zone, active }))(req.body);
    const rack = await Rack.findByIdAndUpdate(req.params.id, allowed, { new: true, runValidators: true });
    if (!rack) return res.status(404).json({ success: false, message: 'Rack not found' });
    res.json({ success: true, rack });
  } catch (err) { next(err); }
};

// DELETE /api/racks/:id
const deleteRack = async (req, res, next) => {
  try {
    const variantCount = await Variant.countDocuments({ rack_id: req.params.id });
    if (variantCount > 0) {
      return res.status(400).json({ success: false, message: `Cannot delete: ${variantCount} variants assigned to this rack` });
    }
    await Rack.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Rack deleted' });
  } catch (err) { next(err); }
};

// GET /api/racks/:id/variants
const getRackVariants = async (req, res, next) => {
  try {
    const variants = await Variant.find({ rack_id: req.params.id, active: true })
      .populate('product_id', 'style_code style_name brand')
      .sort({ 'product_id.style_code': 1 });
    res.json({ success: true, variants });
  } catch (err) { next(err); }
};

module.exports = { getRacks, createRack, updateRack, deleteRack, getRackVariants };
