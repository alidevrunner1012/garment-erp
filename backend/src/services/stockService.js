const Variant = require('../models/Variant');
const mongoose = require('mongoose');
const StockLedger = require('../models/StockLedger');

const reserveAvailableStock = async (variantId, qty, session) => {
  const before = await Variant.findOneAndUpdate(
    { _id: variantId, active: true, $expr: { $lte: ['$reserved_stock', '$stock'] } },
    [{ $set: { reserved_stock: { $min: ['$stock', { $add: ['$reserved_stock', qty] }] } } }],
    { new: false, session }
  );
  if (!before) {
    const existing = await Variant.findById(variantId).session(session);
    const error = new Error(
      !existing || !existing.active
        ? 'Variant is missing or inactive'
        : 'Variant stock reservations are inconsistent',
    );
    error.statusCode = existing?.active ? 409 : 400;
    error.code = existing?.active ? 'STOCK_INTEGRITY_VIOLATION' : 'INVALID_VARIANT';
    throw error;
  }
  const available = before.stock - before.reserved_stock;
  const reservedQty = Math.min(qty, available);
  return { reservedQty, available, variant: before };
};

const releaseReserved = async (variantId, qty, session) => {
  return Variant.findByIdAndUpdate(variantId, { $inc: { reserved_stock: -qty } }, { new: true, session });
};

const deductStock = async (variantId, pickedQty, reservedQty, session) => {
  const before = await Variant.findById(variantId).session(session);
  if (!before) throw new Error('Variant not found');
  const after = await Variant.findByIdAndUpdate(
    variantId,
    { $inc: { stock: -pickedQty, reserved_stock: -reservedQty, stock_revision: pickedQty > 0 ? 1 : 0 } },
    { new: true, session }
  );
  if (!after) throw new Error('Variant not found');
  if (pickedQty > 0) {
    await StockLedger.create([{
      variant_id: before._id,
      type: 'PICK_DEDUCT',
      qty_change: -pickedQty,
      stock_before: before.stock,
      stock_after: after.stock,
      revision: after.stock_revision,
      reason: 'Pick deduction',
    }], { session });
  }
  return after;
};

const adjustStock = async (variantId, newStock, reason, userId, session = null) => {
  if (!String(reason || '').trim()) throw new Error('A reason is required for manual stock adjustments');
  const ownsSession = !session;
  const activeSession = session || await mongoose.startSession();
  if (ownsSession) activeSession.startTransaction();
  try {
    const variant = await Variant.findById(variantId).session(activeSession);
    if (!variant) throw new Error('Variant not found');
    if (newStock < variant.reserved_stock) throw new Error(`Cannot set stock below reserved (${variant.reserved_stock})`);
    const before = variant.stock;
    const revision = variant.stock_revision || 0;
    variant.stock = newStock;
    if (newStock !== before) variant.stock_revision = revision + 1;
    await variant.save({ session: activeSession });
    const difference = newStock - before;
    if (difference) {
      await StockLedger.create([{
        variant_id: variant._id,
        type: 'MANUAL_ADJUST',
        qty_change: difference,
        stock_before: before,
        stock_after: newStock,
        revision: variant.stock_revision || revision,
        ref_type: 'Variant',
        ref_id: variant._id,
        reason: String(reason).trim(),
        user_id: userId,
      }], { session: activeSession });
    }
    if (ownsSession) await activeSession.commitTransaction();
    return variant;
  } catch (err) {
    if (ownsSession) await activeSession.abortTransaction();
    throw err;
  } finally {
    if (ownsSession) await activeSession.endSession();
  }
};

const getLowStockVariants = async () => {
  return Variant.aggregate([
    { $match: { active: true } },
    { $addFields: { available_stock: { $max: [0, { $subtract: ['$stock', '$reserved_stock'] }] } } },
    { $match: { $expr: { $lte: ['$available_stock', '$low_stock_threshold'] } } },
    { $lookup: { from: 'products', localField: 'product_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $lookup: { from: 'racks', localField: 'rack_id', foreignField: '_id', as: 'rack' } },
    { $unwind: { path: '$rack', preserveNullAndEmptyArrays: true } },
    { $sort: { available_stock: 1 } },
    {
      $lookup: {
        from: 'shortages',
        let: { variantId: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$variant_id', '$$variantId'] }, { $eq: ['$resolved', false] }] } } },
          { $group: { _id: null, short_picked_qty: { $sum: '$shortage_qty' } } },
        ],
        as: 'open_shortage',
      },
    },
    { $addFields: { short_picked_qty: { $ifNull: [{ $arrayElemAt: ['$open_shortage.short_picked_qty', 0] }, 0] } } },
    { $project: { open_shortage: 0 } },
  ]);
};

module.exports = { reserveAvailableStock, releaseReserved, deductStock, adjustStock, getLowStockVariants };
