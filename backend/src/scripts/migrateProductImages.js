require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const localStorage = require('../services/imageStorage');
const { processImageFile } = require('../services/productImageService');

(async () => {
  let migrated = 0;
  let skipped = 0;
  const errors = [];
  try {
    await connectDB();
    const cursor = Product.find({ image: /^data:image\//i }).select('_id style_code image').cursor();
    for await (const product of cursor) {
      try {
        const match = product.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/i);
        if (!match) {
          skipped += 1;
          continue;
        }
        const processed = await processImageFile({
          buffer: Buffer.from(match[2], 'base64'),
          mimetype: match[1].toLowerCase(),
          originalname: `${product.style_code}.image`,
        });
        const exists = await ProductImage.exists({ product_id: product._id, source_hash: processed.source_hash });
        if (exists) {
          skipped += 1;
          continue;
        }
        const storage_key = await localStorage.save(processed.buffer);
        try {
          await ProductImage.create({
            product_id: product._id,
            storage_key,
            mime_type: 'image/webp',
            size_bytes: processed.size_bytes,
            width: processed.width,
            height: processed.height,
            alt_text: product.style_code,
            is_primary: !(await ProductImage.exists({ product_id: product._id, is_primary: true })),
            source_hash: processed.source_hash,
          });
          migrated += 1;
        } catch (error) {
          await localStorage.remove(storage_key);
          throw error;
        }
      } catch (error) {
        errors.push({ style_code: product.style_code, message: error.message });
      }
    }
    console.log(JSON.stringify({ migrated, skipped, errors }, null, 2));
    if (errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(`Product image migration failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
