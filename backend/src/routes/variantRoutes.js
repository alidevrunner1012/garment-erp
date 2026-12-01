const router = require('express').Router();
const { getVariants, createVariant, updateVariant, adjustStockAdmin, getByBarcode, deleteVariant } = require('../controllers/variantController');
const { protect, authorize } = require('../middleware/auth');
const { body, param, query, validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg });
  next();
};

router.use(protect);
router.get('/barcode/:barcode', param('barcode').isString().trim().notEmpty(), validate, getByBarcode);
router.get('/', query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 500 }), query('product_id').optional().isMongoId(), validate, getVariants);
router.post('/', authorize('admin'), body('product_id').isMongoId(), body('barcode').isString().trim().notEmpty(), validate, createVariant);
router.patch('/:id', authorize('admin'), param('id').isMongoId(), body('product_id').optional().isMongoId(), body('color').optional().isString().trim().notEmpty(), body('size').optional().isString().trim().notEmpty(), body('barcode').optional().isString().trim().notEmpty(), body('stock').optional().isInt({ min: 0 }), body('reserved_stock').optional().isInt({ min: 0 }), body('rack_id').optional({ checkFalsy: true }).isMongoId(), validate, updateVariant);
router.patch('/:id/stock', authorize('admin'), param('id').isMongoId(), body('stock').isInt({ min: 0 }).toInt(), body('reason').isString().trim().notEmpty().isLength({ max: 1000 }), validate, adjustStockAdmin);
router.delete('/:id', authorize('admin'), param('id').isMongoId(), validate, deleteVariant);

module.exports = router;
