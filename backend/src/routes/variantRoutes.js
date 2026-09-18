const router = require('express').Router();
const { getVariants, createVariant, updateVariant, adjustStockAdmin, getByBarcode, deleteVariant } = require('../controllers/variantController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/barcode/:barcode', getByBarcode);
router.get('/', getVariants);
router.post('/', authorize('admin'), createVariant);
router.patch('/:id', authorize('admin'), updateVariant);
router.patch('/:id/stock', authorize('admin'), adjustStockAdmin);
router.delete('/:id', authorize('admin'), deleteVariant);

module.exports = router;
