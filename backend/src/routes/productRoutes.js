const router = require('express').Router();
const { getProducts, getProduct, createProduct, bulkCreateProducts, updateProduct, searchProducts, getCategories } = require('../controllers/productController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/search', searchProducts);
router.get('/meta', getCategories);
router.get('/', getProducts);
router.get('/:id', getProduct);
router.post('/', authorize('admin'), createProduct);
router.post('/bulk', authorize('admin'), bulkCreateProducts);
router.patch('/:id', authorize('admin'), updateProduct);

module.exports = router;
