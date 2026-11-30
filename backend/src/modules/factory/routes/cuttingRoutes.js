const router = require('express').Router();
const { body } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const { cutAndBundle } = require('../services/cuttingService');

router.use(protect, requirePortal('factory'));

router.post('/cut',
  requirePermission('factory.cutting.manage'),
  stripUnknown(['po_id', 'po_item_id', 'article_id', 'colour', 'size', 'quantity', 'layers', 'ratio', 'roll_ids', 'fabric_used_base', 'end_bits_base', 'returned_base', 'bundle_size']),
  body('po_id').isMongoId(),
  body('po_item_id').isMongoId(),
  body('article_id').isMongoId(),
  body('colour').isString().trim().notEmpty(),
  body('size').isString().trim().notEmpty(),
  body('quantity').isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await cutAndBundle({
        ...req.body,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.status(201).json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

module.exports = router;
