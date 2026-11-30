const Product = require('../models/Product');
const Variant = require('../models/Variant');
const { attachProductImages } = require('../services/productImageService');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getCatalogue = async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim().slice(0, 100);
    const category = String(req.query.category || '').trim();
    const brand = String(req.query.brand || '').trim();
    const color = String(req.query.color || '').trim().slice(0, 100);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 24));
    const filter = { active: true };
    if (search) {
      const matcher = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ style_code: matcher }, { style_name: matcher }, { brand: matcher }, { category: matcher }];
    }
    if (category) filter.category = category;
    if (brand) filter.brand = brand;
    let matchingProductIds;
    if (color) {
      matchingProductIds = await Variant.distinct('product_id', { active: true, color: new RegExp(escapeRegex(color), 'i') });
      filter._id = { $in: matchingProductIds };
    }

    const [total, productDocs, categories, brands, colors] = await Promise.all([
      Product.countDocuments(filter),
      Product.find(filter).select('style_code style_name category brand mrp image').sort({ style_code: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Product.distinct('category', { active: true }),
      Product.distinct('brand', { active: true }),
      Variant.distinct('color', { active: true }),
    ]);
    const products = await attachProductImages(productDocs);
    const variantFilter = { product_id: { $in: productDocs.map((product) => product._id) }, active: true };
    if (color) variantFilter.color = new RegExp(escapeRegex(color), 'i');
    const variants = await Variant.find(variantFilter)
      .select('product_id color size barcode stock reserved_stock low_stock_threshold')
      .sort({ color: 1, size: 1 })
      .lean();
    const variantsByProduct = new Map();
    for (const variant of variants) {
      const key = String(variant.product_id);
      if (!variantsByProduct.has(key)) variantsByProduct.set(key, []);
      variantsByProduct.get(key).push({
        ...variant,
        available_stock: Math.max(0, variant.stock - variant.reserved_stock),
      });
    }

    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      total,
      page,
      limit,
      categories: categories.sort(),
      brands: brands.sort(),
      colors: colors.sort(),
      products: products.map((product) => ({
        ...product,
        variants: variantsByProduct.get(String(product._id)) || [],
      })),
    });
  } catch (err) { next(err); }
};

module.exports = { getCatalogue };
