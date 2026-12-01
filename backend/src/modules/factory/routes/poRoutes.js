const router = require('express').Router();
const { body, header, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const {
  createBuyerPO,
  confirmBuyerPO,
  amendBuyerPO,
  getPOTracking,
  listBuyerPOs,
  transitionBuyerPO,
} = require('../services/poService');

const poDto = (po) => {
  const dto = po?.toObject ? po.toObject() : { ...po };
  delete dto.create_idempotency_key;
  delete dto.create_request_hash;
  dto.revisions = (dto.revisions || []).map((revision) => {
    const safeRevision = { ...revision };
    delete safeRevision.idempotency_key;
    delete safeRevision.request_hash;
    if (safeRevision.snapshot) {
      delete safeRevision.snapshot.create_idempotency_key;
      delete safeRevision.snapshot.create_request_hash;
    }
    return safeRevision;
  });
  return dto;
};

const positiveLineValidators = [
  body('lines').isArray({ min: 1, max: 100 }),
  body('lines.*.article_id').isMongoId(),
  body('lines.*.description').optional().isString().isLength({ max: 500 }),
  body('lines.*.hsn').optional().isString().isLength({ max: 16 }),
  body('lines.*.rate_per_piece_paise').isInt({ min: 0, max: Number.MAX_SAFE_INTEGER }).toInt(),
  body('lines.*.matrix').isArray({ min: 1, max: 500 }),
  body('lines.*.matrix.*.colour').isString().trim().isLength({ min: 1, max: 64 }),
  body('lines.*.matrix.*.size').isString().trim().isLength({ min: 1, max: 32 }),
  body('lines.*.matrix.*.quantity').isInt({ min: 0, max: 1000000 }).toInt(),
];

router.use(protect, requirePortal('factory'));

router.get('/',
  requirePermission('factory.merchandising.view'),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('search').optional().isString().isLength({ max: 100 }),
  query('status').optional().isIn(['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'PARTIALLY_DISPATCHED', 'COMPLETED', 'CLOSED', 'ON_HOLD', 'CANCELLED']),
  query('buyer_id').optional().isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const result = await listBuyerPOs(req.query);
      const { items, ...pageInfo } = result;
      res.json({ success: true, pos: items.map(poDto), ...pageInfo });
    } catch (error) { next(error); }
  },
);

router.post('/',
  requirePermission('factory.merchandising.manage'),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['buyer_id', 'buyer_po_no', 'po_date', 'delivery_date', 'payment_terms', 'dispatch_tolerance_percent', 'buyer_instructions', 'lines']),
  body('buyer_id').isMongoId(),
  body('buyer_po_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('po_date').isISO8601(),
  body('delivery_date').isISO8601(),
  body('payment_terms').optional().isString().isLength({ max: 500 }),
  body('dispatch_tolerance_percent').optional().isFloat({ min: 0, max: 100 }).toFloat(),
  body('buyer_instructions').optional().isString().isLength({ max: 2000 }),
  ...positiveLineValidators,
  validate,
  async (req, res, next) => {
    try {
      const po = await createBuyerPO({
        buyerId: req.body.buyer_id,
        buyerPoNo: req.body.buyer_po_no,
        poDate: req.body.po_date,
        deliveryDate: req.body.delivery_date,
        paymentTerms: req.body.payment_terms,
        tolerancePercent: req.body.dispatch_tolerance_percent,
        instructions: req.body.buyer_instructions,
        lines: req.body.lines,
        actorId: req.user._id,
        idempotencyKey: req.get('Idempotency-Key'),
      });
      res.status(po.$locals?.replayed ? 200 : 201).json({ success: true, po: poDto(po), replayed: Boolean(po.$locals?.replayed) });
    } catch (error) { next(error); }
  },
);

router.get('/:id',
  requirePermission('factory.merchandising.view'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const result = await getPOTracking(req.params.id);
      res.json({ success: true, ...result, po: poDto(result.po) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/confirm',
  requirePermission('factory.approve.management'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const po = await confirmBuyerPO({ poId: req.params.id, actorId: req.user._id });
      res.json({ success: true, po: poDto(po) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/hold',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  stripUnknown(['reason']),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const po = await transitionBuyerPO({ poId: req.params.id, status: 'ON_HOLD', actorId: req.user._id, reason: req.body.reason });
      res.json({ success: true, po: poDto(po) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/resume',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  stripUnknown(['reason']),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const po = await transitionBuyerPO({ poId: req.params.id, status: 'RESUME', actorId: req.user._id, reason: req.body.reason });
      res.json({ success: true, po: poDto(po) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/cancel',
  requirePermission('factory.po.cancel'),
  param('id').isMongoId(),
  stripUnknown(['reason', 'override_reason']),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  body('override_reason').optional().isString().trim().isLength({ max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const roles = req.user.factory_roles || [];
      const canOverride = roles.includes('management') || roles.includes('factory_admin');
      const po = await transitionBuyerPO({
        poId: req.params.id,
        status: 'CANCELLED',
        actorId: req.user._id,
        reason: req.body.reason,
        overrideReason: req.body.override_reason,
        canOverride,
      });
      res.json({ success: true, po: poDto(po) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/amend',
  requirePermission('factory.approve.management'),
  param('id').isMongoId(),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['lines', 'reason', 'expected_version']),
  ...positiveLineValidators,
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  body('expected_version').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const po = await amendBuyerPO({
        poId: req.params.id,
        lines: req.body.lines,
        reason: req.body.reason,
        actorId: req.user._id,
        idempotencyKey: req.get('Idempotency-Key'),
        expectedVersion: req.body.expected_version,
      });
      res.json({ success: true, po: poDto(po), replayed: Boolean(po.$locals?.replayed) });
    } catch (error) { next(error); }
  },
);

router.post('/:id/draft',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['lines', 'reason', 'expected_version']),
  ...positiveLineValidators,
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  body('expected_version').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const po = await amendBuyerPO({
        poId: req.params.id,
        lines: req.body.lines,
        reason: req.body.reason,
        actorId: req.user._id,
        idempotencyKey: req.get('Idempotency-Key'),
        expectedVersion: req.body.expected_version,
        draftOnly: true,
      });
      res.json({ success: true, po: poDto(po), replayed: Boolean(po.$locals?.replayed) });
    } catch (error) { next(error); }
  },
);

router.get('/:id/tracking',
  requirePermission('factory.merchandising.view'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const result = await getPOTracking(req.params.id);
      res.json({ success: true, ...result, po: poDto(result.po) });
    } catch (error) { next(error); }
  },
);

module.exports = router;
