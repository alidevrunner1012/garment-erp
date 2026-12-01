const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const {
  cutAndBundle,
  rejectCuttingBundle,
  listCuttingOrders,
  listCuttingLays,
  listCuttingBundles,
  getCuttingLay,
  getCuttingBundle,
  getRollCuttingTrace,
} = require('../services/cuttingService');
const { createCuttingChallanPdf, createBundleTicketPdf } = require('../services/cuttingDocumentService');

router.use(protect, requirePortal('factory'));

const pageValidators = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('search').optional().isString().isLength({ max: 100 }),
  query('po_id').optional().isMongoId(),
  query('po_item_id').optional().isMongoId(),
  query('roll_id').optional().isMongoId(),
  query('status').optional().isIn(['CONFIRMED', 'IN_PRODUCTION', 'OPEN', 'PARTIALLY_REJECTED', 'REJECTED']),
  validate,
];

router.get('/orders', requirePermission('factory.cutting.manage'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listCuttingOrders(req.query)) }); } catch (error) { next(error); }
});

router.get('/lays', requirePermission('factory.cutting.manage'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listCuttingLays(req.query)) }); } catch (error) { next(error); }
});

router.get('/lays/:id', requirePermission('factory.cutting.manage'), param('id').isMongoId(), validate, async (req, res, next) => {
  try { res.json({ success: true, ...(await getCuttingLay(req.params.id)) }); } catch (error) { next(error); }
});

router.get('/lays/:id/challan.pdf', requirePermission('factory.cutting.manage'), param('id').isMongoId(), validate, async (req, res, next) => {
  try {
    const pdf = await createCuttingChallanPdf(req.params.id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="cutting-${req.params.id}.pdf"` });
    res.send(pdf);
  } catch (error) { next(error); }
});

router.get('/bundles', requirePermission('factory.cutting.manage'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listCuttingBundles(req.query)) }); } catch (error) { next(error); }
});

router.get('/bundles/:id', requirePermission('factory.cutting.manage'), param('id').isMongoId(), validate, async (req, res, next) => {
  try { res.json({ success: true, ...(await getCuttingBundle(req.params.id)) }); } catch (error) { next(error); }
});

router.get('/bundles/:id/ticket.pdf', requirePermission('factory.cutting.manage'), param('id').isMongoId(), validate, async (req, res, next) => {
  try {
    const pdf = await createBundleTicketPdf(req.params.id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="bundle-${req.params.id}.pdf"` });
    res.send(pdf);
  } catch (error) { next(error); }
});

router.get('/rolls/:rollId/trace', requirePermission('factory.cutting.manage'), param('rollId').isMongoId(), validate, async (req, res, next) => {
  try { res.json({ success: true, ...(await getRollCuttingTrace(req.params.rollId)) }); } catch (error) { next(error); }
});

router.post('/cut',
  requirePermission('factory.cutting.manage'),
  stripUnknown([
    'po_id', 'po_item_id', 'article_id', 'colour', 'size', 'quantity', 'rejected_quantity',
    'layers', 'ratio', 'roll_ids', 'marker_no', 'marker_length_cm', 'marker_width_cm',
    'fabric_used_base', 'end_bits_base', 'returned_base', 'bundle_size',
  ]),
  body('po_id').isMongoId(),
  body('po_item_id').isMongoId(),
  body('article_id').isMongoId(),
  body('colour').isString().trim().notEmpty(),
  body('size').isString().trim().notEmpty(),
  body('quantity').isInt({ min: 1 }).toInt(),
  body('rejected_quantity').optional().isInt({ min: 0 }).toInt(),
  body('layers').isInt({ min: 1 }).toInt(),
  body('ratio').optional().isObject(),
  body('roll_ids').isArray({ min: 1, max: 1 }),
  body('roll_ids.*').isMongoId(),
  body('marker_no').optional().isString().trim().isLength({ max: 64 }),
  body('marker_length_cm').optional().isFloat({ min: 0.01 }).toFloat(),
  body('marker_width_cm').optional().isFloat({ min: 0.01 }).toFloat(),
  body('fabric_used_base').isInt({ min: 1 }).toInt(),
  body('end_bits_base').optional().isInt({ min: 0 }).toInt(),
  body('returned_base').optional().isInt({ min: 0 }).toInt(),
  body('bundle_size').optional().isInt({ min: 1, max: 1000 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const result = await cutAndBundle({
        poId: req.body.po_id,
        poItemId: req.body.po_item_id,
        articleId: req.body.article_id,
        colour: req.body.colour,
        size: req.body.size,
        quantity: req.body.quantity,
        rejectedQuantity: req.body.rejected_quantity ?? 0,
        layers: req.body.layers,
        ratio: req.body.ratio || {},
        rollIds: req.body.roll_ids,
        markerNo: req.body.marker_no || '',
        markerLengthCm: req.body.marker_length_cm,
        markerWidthCm: req.body.marker_width_cm,
        fabricUsedBase: req.body.fabric_used_base,
        endBitsBase: req.body.end_bits_base ?? 0,
        returnedBase: req.body.returned_base ?? 0,
        bundleSize: req.body.bundle_size ?? 20,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.status(201).json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/bundles/:id/reject',
  requirePermission('factory.cutting.manage'),
  param('id').isMongoId(),
  stripUnknown(['quantity', 'reason']),
  body('quantity').isInt({ min: 1 }).toInt(),
  body('reason').isString().trim().isLength({ min: 1, max: 500 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await rejectCuttingBundle({
        bundleId: req.params.id,
        quantity: req.body.quantity,
        reason: req.body.reason,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

module.exports = router;
