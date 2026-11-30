const path = require('path');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const localStorage = require('../services/imageStorage');
const { attachProductImages, imageUrl, saveProductImages } = require('../services/productImageService');

const getProductImages = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id).select('_id');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    const images = await ProductImage.find({ product_id: product._id }).sort({ is_primary: -1, createdAt: 1 }).lean();
    res.json({ success: true, images: images.map((image) => ({ ...image, image_url: imageUrl(image) })) });
  } catch (err) { next(err); }
};

const getResolvedProductImages = async (req, res, next) => {
  try {
    const ids = String(req.query.product_ids || '').split(',').filter(Boolean);
    if (ids.length > 100) return res.status(400).json({ success: false, message: 'A maximum of 100 products can be resolved per request' });
    if (ids.some((id) => !mongoose.isValidObjectId(id))) return res.status(400).json({ success: false, message: 'Every product id must be valid' });
    const products = await Product.find({ _id: { $in: ids } }).select('_id');
    const resolved = await attachProductImages(products);
    res.json({
      success: true,
      images: resolved.reduce((map, product) => {
        map[product._id] = product.images;
        return map;
      }, {}),
    });
  } catch (err) { next(err); }
};

const serveProductImage = async (req, res, next) => {
  try {
    const image = await ProductImage.findById(req.params.imageId).select('storage_key mime_type');
    if (!image) return res.status(404).json({ success: false, message: 'Image not found' });
    res.set({
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': image.mime_type,
    });
    res.sendFile(localStorage.resolveKey(image.storage_key), (err) => {
      if (err) next(err);
    });
  } catch (err) { next(err); }
};

const uploadProductImages = async (req, res, next) => {
  try {
    if (!req.files?.length) return res.status(400).json({ success: false, message: 'Choose at least one image' });
    const product = await Product.findById(req.params.id).select('_id');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    const result = await saveProductImages(product._id, req.files, req.user._id);
    res.status(201).json({
      success: true,
      created: result.created,
      duplicates: result.duplicates,
      images: result.images.map((image) => ({ ...image, image_url: imageUrl(image) })),
    });
  } catch (err) { next(err); }
};

const bulkUploadProductImages = async (req, res, next) => {
  try {
    if (!req.files?.length) return res.status(400).json({ success: false, message: 'Choose at least one image' });
    const stems = req.files.map((file) => path.parse(path.basename(file.originalname)).name.trim().toUpperCase());
    const codes = stems.map((stem) => stem.replace(/__\d+$/, ''));
    const products = await Product.find({ style_code: { $in: [...new Set([...stems, ...codes])] } }).select('_id style_code');
    const productByCode = new Map(products.map((product) => [product.style_code, product]));
    const grouped = new Map();
    const skipped = [];
    req.files.forEach((file, index) => {
      const code = productByCode.has(stems[index]) ? stems[index] : codes[index];
      const product = productByCode.get(code);
      if (!product) {
        skipped.push({ filename: file.originalname, reason: `No product matches style code ${code}` });
        return;
      }
      if (!grouped.has(String(product._id))) grouped.set(String(product._id), { product, files: [] });
      grouped.get(String(product._id)).files.push(file);
    });

    let uploaded = 0;
    for (const { product, files } of grouped.values()) {
      const result = await saveProductImages(product._id, files, req.user._id);
      uploaded += result.created;
    }
    res.status(201).json({ success: true, uploaded, skipped: skipped.length, skipped_files: skipped });
  } catch (err) { next(err); }
};

const setPrimaryProductImage = async (req, res, next) => {
  try {
    const image = await ProductImage.findOne({ _id: req.params.imageId, product_id: req.params.id });
    if (!image) return res.status(404).json({ success: false, message: 'Product image not found' });
    await ProductImage.updateMany({ product_id: image.product_id, is_primary: true }, { $set: { is_primary: false } });
    image.is_primary = true;
    await image.save();
    res.json({ success: true, image: { ...image.toObject(), image_url: imageUrl(image) } });
  } catch (err) { next(err); }
};

const deleteProductImage = async (req, res, next) => {
  try {
    const image = await ProductImage.findOne({ _id: req.params.imageId, product_id: req.params.id });
    if (!image) return res.status(404).json({ success: false, message: 'Product image not found' });
    await localStorage.remove(image.storage_key);
    await image.deleteOne();
    if (image.is_primary) {
      const nextImage = await ProductImage.findOne({ product_id: image.product_id }).sort({ createdAt: 1 });
      if (nextImage) {
        nextImage.is_primary = true;
        await nextImage.save();
      }
    }
    res.json({ success: true, message: 'Product image deleted' });
  } catch (err) { next(err); }
};

module.exports = {
  getProductImages,
  getResolvedProductImages,
  serveProductImage,
  uploadProductImages,
  bulkUploadProductImages,
  setPrimaryProductImage,
  deleteProductImage,
};
