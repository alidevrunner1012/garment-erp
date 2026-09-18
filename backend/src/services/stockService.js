const Variant = require('../models/Variant');

const reserveStock = async (variantId, qty, session) => {
  const variant = await Variant.findOneAndUpdate(
    { _id: variantId, $expr: { $gte: [{ $subtract: ['$stock', '$reserved_stock'] }, qty] } },
    { $inc: { reserved_stock: qty } },
    { new: true, session }
  );
  if (!variant) {
    const v = await Variant.findById(variantId);
    const available = v ? Math.max(0, v.stock - v.reserved_stock) : 0;
    throw new Error(`Insufficient stock. Available: ${available}, Requested: ${qty}`);
  }
  return variant;
};

const releaseReserved = async (variantId, qty, session) => {
  return Variant.findByIdAndUpdate(variantId, { $inc: { reserved_stock: -qty } }, { new: true, session });
};

const deductStock = async (variantId, pickedQty, reservedQty, session) => {
  return Variant.findByIdAndUpdate(
    variantId,
    { $inc: { stock: -pickedQty, reserved_stock: -reservedQty } },
    { new: true, session }
  );
};

const adjustStock = async (variantId, newStock, session) => {
  const variant = await Variant.findById(variantId).session(session);
  if (!variant) throw new Error('Variant not found');
  if (newStock < variant.reserved_stock) throw new Error(`Cannot set stock below reserved (${variant.reserved_stock})`);
  variant.stock = newStock;
  return variant.save({ session });
};

const getLowStockVariants = async () => {
  return Variant.aggregate([
    { $match: { active: true } },
    { $addFields: { available_stock: { $max: [0, { $subtract: ['$stock', '$reserved_stock'] }] } } },
    { $match: { $expr: { $lte: ['$available_stock', '$low_stock_threshold'] } } },
    { $lookup: { from: 'products', localField: 'product_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $lookup: { from: 'racks', localField: 'rack_id', foreignField: '_id', as: 'rack' } },
    { $unwind: { path: '$rack', preserveNullAndEmpty: true } },
    { $sort: { available_stock: 1 } },
  ]);
};

module.exports = { reserveStock, releaseReserved, deductStock, adjustStock, getLowStockVariants };
