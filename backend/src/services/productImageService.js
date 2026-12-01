const crypto = require('crypto');
const sharp = require('sharp');
const ProductImage = require('../models/ProductImage');
const localStorage = require('./imageStorage');
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const imageUrl = (image) => `/api/products/images/${image._id}/content`;

const attachProductImages = async (products = []) => {
  if (!products.length) return [];
  const ids = products.map((product) => product._id).filter(Boolean);
  const images = await ProductImage.find({ product_id: { $in: ids } })
    .sort({ is_primary: -1, createdAt: 1 })
    .lean();
  const byProduct = new Map();
  for (const image of images) {
    const key = String(image.product_id);
    if (!byProduct.has(key)) byProduct.set(key, []);
    byProduct.get(key).push({ ...image, image_url: imageUrl(image) });
  }
  return products.map((product) => {
    const data = typeof product.toObject === 'function' ? product.toObject() : product;
    return { ...data, images: byProduct.get(String(data._id)) || [] };
  });
};

const attachVariantProductImages = async (variants = []) => {
  const productMap = new Map();
  for (const variant of variants) {
    const product = variant.product_id;
    if (product && typeof product === 'object' && product._id) productMap.set(String(product._id), product);
  }
  const products = await attachProductImages([...productMap.values()]);
  const enriched = new Map(products.map((product) => [String(product._id), product]));
  return variants.map((variant) => {
    const data = typeof variant.toObject === 'function' ? variant.toObject() : variant;
    const productId = data.product_id?._id || data.product_id;
    return { ...data, product_id: enriched.get(String(productId)) || data.product_id };
  });
};

const processImageFile = async (file) => {
  const buffer = file?.buffer;
  const mime = file?.mimetype;
  const isJpeg = mime === 'image/jpeg' && buffer?.[0] === 0xff && buffer?.[1] === 0xd8 && buffer?.[2] === 0xff;
  const isPng = mime === 'image/png' && buffer?.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp = mime === 'image/webp' && buffer?.toString('ascii', 0, 4) === 'RIFF' && buffer?.toString('ascii', 8, 12) === 'WEBP';
  if (!buffer?.length || buffer.length > MAX_IMAGE_BYTES || !(isJpeg || isPng || isWebp)) {
    const error = new Error(`Unsupported or invalid image file: ${file?.originalname || 'upload'}`);
    error.statusCode = 400;
    throw error;
  }

  let processed;
  try {
    processed = await sharp(buffer, { failOn: 'error', limitInputPixels: 25000000 })
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    const error = new Error(`Unable to process image file: ${file?.originalname || 'upload'}`);
    error.statusCode = 400;
    throw error;
  }
  const { data, info } = processed;

  return {
    buffer: data,
    width: info.width,
    height: info.height,
    size_bytes: data.length,
    source_hash: crypto.createHash('sha256').update(data).digest('hex'),
  };
};

const saveProductImages = async (productId, files, userId) => {
  const processed = [];
  for (const file of files) {
    processed.push({ originalname: file.originalname, ...(await processImageFile(file)) });
  }
  const hashes = [...new Set(processed.map((file) => file.source_hash))];
  const existing = await ProductImage.find({ product_id: productId, source_hash: { $in: hashes } }).lean();
  const existingHashes = new Set(existing.map((image) => image.source_hash));
  const primaryExists = await ProductImage.exists({ product_id: productId, is_primary: true });
  const created = [];
  const storedKeys = [];
  let shouldBePrimary = !primaryExists;

  try {
    for (const file of processed) {
      if (existingHashes.has(file.source_hash)) continue;
      existingHashes.add(file.source_hash);
      const storage_key = await localStorage.save(file.buffer);
      storedKeys.push(storage_key);
      const image = await ProductImage.create({
        product_id: productId,
        storage_key,
        mime_type: 'image/webp',
        size_bytes: file.size_bytes,
        width: file.width,
        height: file.height,
        alt_text: file.originalname.replace(/\.[^.]+$/, '').slice(0, 200),
        is_primary: shouldBePrimary,
        source_hash: file.source_hash,
        uploaded_by: userId,
      });
      shouldBePrimary = false;
      created.push(image);
    }
  } catch (error) {
    if (created.length) await ProductImage.deleteMany({ _id: { $in: created.map((image) => image._id) } });
    await Promise.all(storedKeys.map((key) => localStorage.remove(key)));
    throw error;
  }

  return {
    images: await ProductImage.find({ product_id: productId }).sort({ is_primary: -1, createdAt: 1 }).lean(),
    created: created.length,
    duplicates: processed.length - created.length,
  };
};

module.exports = { attachProductImages, attachVariantProductImages, processImageFile, saveProductImages, imageUrl };
