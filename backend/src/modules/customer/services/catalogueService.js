const WhSetting = require('../../warehouse/models/Setting');
const Variant = require('../../../models/Variant');
const Product = require('../../../models/Product');
const CpPriceList = require('../models/PriceList');

const availabilityBand = (available) => {
  if (available <= 0) return 'Out';
  if (available <= 10) return 'Low';
  return 'In stock';
};

const getSaleableCatalogue = async ({ page = 1, limit = 20, search = '', category = '', brand = '', customer }) => {
  const sourceSetting = await WhSetting.findOne({ key: 'saleable_source' }).lean();
  const modeSetting = await WhSetting.findOne({ key: 'display_mode' }).lean();
  if (!sourceSetting || sourceSetting.value !== 'warehouse_available') {
    return { items: [], page: 1, limit: Math.min(limit, 100), total: 0, failClosed: true };
  }
  const displayMode = modeSetting?.value === 'band' ? 'band' : 'exact';
  const safeSearch = String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const productFilter = { active: true };
  if (safeSearch) productFilter.$or = [{ style_code: { $regex: safeSearch, $options: 'i' } }, { style_name: { $regex: safeSearch, $options: 'i' } }];
  if (category) productFilter.category = String(category).slice(0, 100);
  if (brand) productFilter.brand = String(brand).slice(0, 100);
  const products = await Product.find(productFilter).select('_id style_code style_name category brand mrp image').lean();
  const productIds = products.map((product) => product._id);
  const variants = await Variant.find({ product_id: { $in: productIds }, active: true })
    .select('_id product_id color size barcode stock reserved_stock')
    .lean();
  const priceList = await CpPriceList.findOne({
    is_deleted: false,
    $or: [{ customer_id: customer._id }, { is_default: true }],
  }).sort({ customer_id: -1, is_default: -1 }).lean();
  const priceMap = new Map((priceList?.lines || []).map((line) => [String(line.variant_id), line.price_paise]));
  const variantsByProduct = new Map();
  for (const variant of variants) {
    const available = Math.max(0, variant.stock - variant.reserved_stock);
    const key = String(variant.product_id);
    if (!variantsByProduct.has(key)) variantsByProduct.set(key, []);
    variantsByProduct.get(key).push({
      variant_id: variant._id,
      colour: variant.color,
      size: variant.size,
      availability: displayMode === 'band' ? availabilityBand(available) : (available > 500 ? '500+' : available),
      price_paise: customer.can_view_prices ? (priceMap.get(String(variant._id)) ?? null) : null,
    });
  }
  const all = products.map((product) => ({
    product_id: product._id,
    style_code: product.style_code,
    style_name: product.style_name,
    category: product.category,
    brand: product.brand,
    image: product.image || '',
    photos: product.image ? [product.image] : [],
    variants: variantsByProduct.get(String(product._id)) || [],
  })).filter((product) => product.variants.length);
  const start = (Math.max(page, 1) - 1) * Math.min(limit, 100);
  return { items: all.slice(start, start + Math.min(limit, 100)), page: Math.max(page, 1), limit: Math.min(limit, 100), total: all.length, failClosed: false };
};

module.exports = { getSaleableCatalogue, availabilityBand };
