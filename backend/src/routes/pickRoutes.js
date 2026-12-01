const router = require('express').Router();
const { submitPickHandler, getPickHistory, getOrderPickLogs, getPickerPerformance } = require('../controllers/pickController');
const { protect, authorize } = require('../middleware/auth');
const { body, param, validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};

router.use(protect);
router.get('/performance', authorize('admin', 'manager'), getPickerPerformance);
router.get('/history', authorize('admin', 'manager', 'picker'), getPickHistory);
router.get('/order/:orderId/logs', authorize('admin', 'manager', 'picker', 'salesman'), param('orderId').isMongoId(), validate, getOrderPickLogs);
router.post(
  '/:orderId',
  authorize('admin', 'picker'),
  param('orderId').isMongoId(),
  body('picks').isArray({ min: 1, max: 1000 }),
  body('picks.*.orderItemId').isMongoId(),
  body('picks.*.pickedQty').isInt({ min: 0, max: 100000 }).toInt(),
  body('shortageReason').optional().isString().isLength({ max: 1000 }),
  validate,
  submitPickHandler,
);

module.exports = router;
