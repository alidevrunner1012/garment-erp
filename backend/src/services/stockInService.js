const mongoose = require('mongoose');
const Variant = require('../models/Variant');
const StockMovement = require('../models/StockMovement');

const productFields = 'style_code style_name brand category image size';

const processStockInScan = async (barcode) => {
  const normalized = String(barcode || '').trim();
  if (!normalized) throw new Error('Barcode is required');
  const variant = await Variant.findOne({ barcode: normalized, active: true })
    .populate('product_id', productFields)
    .populate('rack_id', 'rack_code location_desc');
  if (!variant) {
    const error = new Error('Barcode not found');
    error.statusCode = 404;
    throw error;
  }
  return {
    variant: {
      _id: variant._id,
      barcode: variant.barcode,
      color: variant.color,
      size: variant.size,
      stock: variant.stock,
      product_id: variant.product_id,
      rack_id: variant.rack_id,
    },
  };
};

const confirmStockIn = async ({ items, adminId, batchId, reference }) => {
  if (!Array.isArray(items) || !items.length) throw new Error('At least one stock item is required');
  if (!batchId || typeof batchId !== 'string') throw new Error('A stock-in batch id is required');

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const existing = await StockMovement.findOne({ batch_id: batchId }).session(session);
    if (existing) {
      await session.commitTransaction();
      return { alreadyConfirmed: true, movements: [existing], totalUnits: existing.quantity };
    }

    const quantities = new Map();
    for (const item of items) {
      const variantId = String(item.variantId || '');
      const quantity = Number(item.quantity);
      if (!mongoose.isValidObjectId(variantId) || !Number.isInteger(quantity) || quantity < 1) {
        throw new Error('Each stock item needs a valid variant and quantity >= 1');
      }
      quantities.set(variantId, (quantities.get(variantId) || 0) + quantity);
    }

    const movements = [];
    for (const [variantId, quantity] of quantities) {
      const variant = await Variant.findOneAndUpdate(
        { _id: variantId, active: true },
        { $inc: { stock: quantity } },
        { new: false, session }
      );
      if (!variant) throw new Error('Variant not found');
      movements.push({
        barcode: variant.barcode,
        variant_id: variant._id,
        product_id: variant.product_id,
        quantity,
        previous_stock: variant.stock,
        new_stock: variant.stock + quantity,
        action: 'STOCK_IN',
        performed_by: adminId,
        reference: reference || '',
        batch_id: batchId,
        timestamp: new Date(),
      });
    }
    const saved = await StockMovement.insertMany(movements, { session });
    await session.commitTransaction();
    return { alreadyConfirmed: false, movements: saved, totalUnits: saved.reduce((sum, m) => sum + m.quantity, 0) };
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
  }
};

const getStockInHistory = async ({ page = 1, limit = 50 }) => {
  const movements = await StockMovement.find({ action: 'STOCK_IN' })
    .populate('performed_by', 'name username')
    .populate('variant_id', 'barcode color size')
    .populate('product_id', 'style_code style_name image')
    .sort({ timestamp: -1 })
    .skip((Number(page) - 1) * Number(limit))
    .limit(Number(limit));
  return movements;
};

module.exports = { processStockInScan, confirmStockIn, getStockInHistory };
