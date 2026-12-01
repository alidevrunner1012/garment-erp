const router = require('express').Router();
const { body, param, query, validationResult } = require('express-validator');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/reconciliationController');
const { protect, authorize } = require('../middleware/auth');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};
const auditId = param('id').isMongoId().withMessage('Invalid reconciliation id');
const itemId = param('itemId').isMongoId().withMessage('Invalid item id');
const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Scan request rate exceeded. Please submit scans in batches.' },
});

router.use(protect);
router.get('/analytics', authorize('admin', 'manager'), query('unused').optional().isString(), validate, controller.analytics);
router.get('/picker-freeze', authorize('picker'), query('unused').optional().isString(), validate, controller.pickerFreeze);
router.get('/', authorize('admin', 'manager'), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 }), query('status').optional().isIn(['draft', 'in_progress', 'paused', 'under_review', 'completed', 'cancelled']), validate, controller.list);
router.post('/', authorize('admin'), body('type').isIn(['full', 'rack', 'zone', 'category', 'brand', 'custom']), body('scope').optional().isObject(), body('scope.rack_id').if(body('type').equals('rack')).isMongoId(), body('scope.zone').if(body('type').equals('zone')).isString().trim().notEmpty(), body('scope.category').if(body('type').equals('category')).isString().trim().notEmpty(), body('scope.brand').if(body('type').equals('brand')).isString().trim().notEmpty(), body('scope.variant_ids').if(body('type').equals('custom')).isArray({ min: 1, max: 10000 }), body('scope.variant_ids.*').if(body('scope.variant_ids').exists()).isMongoId(), body('blind_count').optional().isBoolean(), body('freeze_picking').optional().isBoolean(), body('notes').optional().isString().isLength({ max: 2000 }), validate, controller.create);
router.get('/:id/items', authorize('admin', 'manager'), auditId, query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 200 }), query('status').optional().isIn(['not_counted', 'matched', 'short', 'excess']), query('severity').optional().isIn(['low', 'medium', 'high', 'critical']), query('rack_id').optional().isMongoId(), query('brand').optional().isString(), query('category').optional().isString(), query('search').optional().isString().isLength({ max: 100 }), query('sort').optional().isIn(['variance', 'recent']), validate, controller.items);
router.post('/:id/scan', authorize('admin'), scanLimiter, auditId, body('barcode').if(body('scans').not().exists()).isString().trim().notEmpty(), body('scan_id').if(body('scans').not().exists()).isUUID(), body('qty').if(body('scans').not().exists()).optional().isInt({ min: 1, max: 100000 }), body('rack_code_context').if(body('scans').not().exists()).optional().isString(), body('source').if(body('scans').not().exists()).optional().isIn(['scanner', 'manual', 'camera']), body('scans').optional().isArray({ min: 1, max: 200 }), body('scans.*.barcode').if(body('scans').exists()).isString().trim().notEmpty(), body('scans.*.scan_id').if(body('scans').exists()).isUUID(), body('scans.*.qty').if(body('scans').exists()).optional().isInt({ min: 1, max: 100000 }), body('scans.*.rack_code_context').if(body('scans').exists()).optional().isString(), body('scans.*.source').if(body('scans').exists()).optional().isIn(['scanner', 'manual', 'camera']), validate, controller.scan);
router.post('/:id/scan/undo', authorize('admin'), auditId, body('unused').optional().isString(), validate, controller.undo);
router.patch('/:id/items/:itemId/count', authorize('admin'), auditId, itemId, body('qty').isInt({ min: 0 }).toInt(), validate, controller.count);
router.post('/:id/pause', authorize('admin'), auditId, body('unused').optional().isString(), validate, controller.pause);
router.post('/:id/resume', authorize('admin'), auditId, body('unused').optional().isString(), validate, controller.resume);
router.post('/:id/recount', authorize('admin'), auditId, body('item_ids').optional().isArray(), body('item_ids.*').optional().isMongoId(), validate, controller.recount);
router.post('/:id/submit', authorize('admin'), auditId, body('unused').optional().isString(), validate, controller.submit);
router.post('/:id/apply', authorize('admin'), auditId, body('lines').isArray({ max: 2000 }), body('lines.*.item_id').isMongoId(), body('lines.*.decision').isIn(['adjust', 'ignore']), body('lines.*.reason_code').isString().trim().notEmpty(), body('lines.*.remarks').optional().isString().isLength({ max: 1000 }), validate, controller.apply);
router.post('/:id/cancel', authorize('admin'), auditId, body('unused').optional().isString(), validate, controller.cancel);
router.get('/:id/evidence/:itemId', authorize('admin', 'manager'), auditId, itemId, query('unused').optional().isString(), validate, controller.evidence);
router.get('/:id/export', authorize('admin', 'manager'), auditId, query('format').optional().isIn(['csv']), validate, controller.exportCsv);
router.post('/:id/comments', authorize('admin', 'manager'), auditId, body('item_id').optional({ nullable: true }).isMongoId(), body('text').isString().trim().notEmpty().isLength({ max: 2000 }), validate, controller.comment);
router.get('/:id', authorize('admin', 'manager'), auditId, query('unused').optional().isString(), validate, controller.detail);

module.exports = router;
