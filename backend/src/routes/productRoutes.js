const router = require('express').Router();
const { getProducts, getProduct, createProduct, bulkCreateProducts, updateProduct, searchProducts, getCategories } = require('../controllers/productController');
const {
  getProductImages,
  getResolvedProductImages,
  serveProductImage,
  uploadProductImages,
  bulkUploadProductImages,
  setPrimaryProductImage,
  deleteProductImage,
} = require('../controllers/productImageController');
const imageUpload = require('../middleware/productImageUpload');
const { protect, authorize } = require('../middleware/auth');
const { body, param, query, validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};

router.get('/images/:imageId/content', param('imageId').isMongoId(), validate, serveProductImage);
router.use(protect);
router.get('/search', searchProducts);
router.get('/meta', getCategories);
router.get('/images/resolve', query('product_ids').isString().notEmpty(), validate, getResolvedProductImages);
router.post('/images/bulk', authorize('admin'), imageUpload, bulkUploadProductImages);
router.get('/', getProducts);
router.get('/:id/images', param('id').isMongoId(), validate, getProductImages);
router.post('/:id/images', authorize('admin'), param('id').isMongoId(), validate, imageUpload, uploadProductImages);
router.patch('/:id/images/:imageId/primary', authorize('admin'), param('id').isMongoId(), param('imageId').isMongoId(), validate, setPrimaryProductImage);
router.delete('/:id/images/:imageId', authorize('admin'), param('id').isMongoId(), param('imageId').isMongoId(), validate, deleteProductImage);
router.get('/:id', param('id').isMongoId(), validate, getProduct);
router.post('/', authorize('admin'), createProduct);
router.post('/bulk', authorize('admin'), bulkCreateProducts);
router.patch('/:id', authorize('admin'), updateProduct);

module.exports = router;
