const router = require('express').Router();
const { getOrders, getOrder, placeOrder, cancelOrderHandler, assignPicker, getPickerQueue, getVerificationQueue } = require('../controllers/orderController');
const { protect, authorize } = require('../middleware/auth');
const { param, body, validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};

router.use(protect);
router.get('/verification-queue', authorize('admin'), getVerificationQueue);
router.get('/picker-queue', authorize('admin', 'manager', 'picker'), getPickerQueue);
router.get('/', getOrders);
router.get('/:id', param('id').isMongoId(), validate, getOrder);
router.post(
  '/',
  authorize('admin', 'salesman'),
  body('customerId').isMongoId(),
  body('items').isArray({ min: 1, max: 1000 }),
  body('items.*.variantId').isMongoId(),
  body('items.*.qty').isInt({ min: 1, max: 100000 }).toInt(),
  body('notes').optional().isString().isLength({ max: 2000 }),
  validate,
  placeOrder,
);
router.patch('/:id/cancel', authorize('admin', 'manager'), cancelOrderHandler);
router.patch('/:id/assign-picker', authorize('admin', 'manager'), param('id').isMongoId(), body('picker_id').isMongoId(), validate, assignPicker);

module.exports = router;
