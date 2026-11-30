const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const { createBuyerPO, confirmBuyerPO, amendBuyerPO, getPOTracking } = require('../services/poService');

router.use(protect, requirePortal('factory'));

router.post('/',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['buyer_id', 'buyer_po_no', 'po_date', 'delivery_date', 'payment_terms', 'dispatch_tolerance_percent', 'buyer_instructions', 'lines']),
  body('buyer_id').isMongoId(),
  body('buyer_po_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('po_date').isISO8601(),
  body('delivery_date').isISO8601(),
  body('payment_terms').optional().isString().isLength({ max: 500 }),
  body('dispatch_tolerance_percent').optional().isFloat({ min: 0, max: 100 }),
  body('buyer_instructions').optional().isString().isLength({ max: 2000 }),
  body('lines').isArray({ min: 1 }),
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
      });
      res.status(201).json({ success: true, po });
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
      res.json({ success: true, po });
    } catch (error) { next(error); }
  },
);

router.post('/:id/amend',
  requirePermission('factory.approve.management'),
  param('id').isMongoId(),
  stripUnknown(['lines', 'reason']),
  body('lines').isArray({ min: 1 }),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const po = await amendBuyerPO({
        poId: req.params.id,
        lines: req.body.lines,
        reason: req.body.reason,
        actorId: req.user._id,
      });
      res.json({ success: true, po });
    } catch (error) { next(error); }
  },
);

router.get('/:id/tracking',
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, ...(await getPOTracking(req.params.id)) });
    } catch (error) { next(error); }
  },
);

module.exports = router;
