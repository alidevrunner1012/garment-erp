const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Product = require('../models/Product');
const Variant = require('../models/Variant');

const getStockIntegrityReport = async ({ apply = false } = {}) => {
  const openOrders = await Order.find({ status: { $in: ['pending', 'picking'] } }).select('_id').lean();
  const openItems = await OrderItem.find({
    order_id: { $in: openOrders.map((order) => order._id) },
    status: { $in: ['pending', 'picking'] },
  }).select('_id variant_id ordered_qty picked_qty reserved_qty').lean();
  const legacyItems = openItems.filter((item) => item.reserved_qty == null);

  let legacyLinesBackfilled = 0;
  if (apply && legacyItems.length) {
    const result = await OrderItem.bulkWrite(legacyItems.map((item) => ({
      updateOne: {
        filter: { _id: item._id, reserved_qty: null },
        update: { $set: { reserved_qty: Math.max(0, item.ordered_qty - (item.picked_qty || 0)) } },
      },
    })));
    legacyLinesBackfilled = result.modifiedCount;
  }

  const expectedReserved = new Map();
  for (const item of openItems) {
    const qty = item.reserved_qty ?? Math.max(0, item.ordered_qty - (item.picked_qty || 0));
    const key = String(item.variant_id);
    expectedReserved.set(key, (expectedReserved.get(key) || 0) + qty);
  }

  const variants = await Variant.find({})
    .select('product_id color size barcode stock reserved_stock low_stock_threshold')
    .lean();
  const products = await Product.find({ _id: { $in: variants.map((variant) => variant.product_id) } })
    .select('style_code style_name')
    .lean();
  const productById = new Map(products.map((product) => [String(product._id), product]));
  const reservationRepairs = [];
  const issues = [];

  for (const variant of variants) {
    const expected = expectedReserved.get(String(variant._id)) || 0;
    const flags = [];
    if (variant.stock < 0) flags.push('NEGATIVE_STOCK');
    if (variant.reserved_stock < 0) flags.push('NEGATIVE_RESERVED');
    if (variant.reserved_stock > variant.stock) flags.push('RESERVED_EXCEEDS_ON_HAND');
    if (variant.reserved_stock !== expected) flags.push('RESERVATION_MISMATCH');
    if (!flags.length) continue;

    const fixable = variant.stock >= 0 && expected >= 0 && expected <= variant.stock;
    if (apply && fixable && variant.reserved_stock !== expected) {
      reservationRepairs.push({
        updateOne: {
          filter: { _id: variant._id, stock: variant.stock, reserved_stock: variant.reserved_stock },
          update: { $set: { reserved_stock: expected } },
        },
      });
    }

    issues.push({
      variant_id: variant._id,
      style_code: productById.get(String(variant.product_id))?.style_code || '',
      style_name: productById.get(String(variant.product_id))?.style_name || '',
      color: variant.color,
      size: variant.size,
      barcode: variant.barcode,
      stock: variant.stock,
      reserved_stock: variant.reserved_stock,
      expected_reserved_stock: expected,
      flags,
      fixable,
    });
  }

  let fixedReservations = 0;
  if (apply) {
    for (let offset = 0; offset < reservationRepairs.length; offset += 1000) {
      const batch = reservationRepairs.slice(offset, offset + 1000);
      const result = await Variant.bulkWrite(batch, { ordered: false });
      fixedReservations += result.modifiedCount;
    }
  }

  return {
    applied: Boolean(apply),
    summary: {
      variants_checked: variants.length,
      issue_count: issues.length,
      negative_stock_count: issues.filter((item) => item.flags.includes('NEGATIVE_STOCK')).length,
      reservation_issue_count: issues.filter((item) => item.flags.some((flag) => flag !== 'NEGATIVE_STOCK')).length,
      reservations_fixed: fixedReservations,
      reservation_repairs_skipped_due_to_concurrent_changes: reservationRepairs.length - fixedReservations,
      legacy_lines_backfilled: legacyLinesBackfilled,
    },
    issues,
  };
};

module.exports = { getStockIntegrityReport };
