const router = require('express').Router();
const { body, header, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const BOM = require('../models/BOM');
const { calculateRequirements, createBOM, listBOMs } = require('../services/bomService');
const { buildPlan, getUpcomingAndDelayed, getStageFunnel, savePOPlan } = require('../services/planningService');

router.use(protect, requirePortal('factory'));

router.post('/boms',
  requirePermission('factory.merchandising.manage'),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['article_id', 'version', 'fabric_consumption', 'accessories']),
  body('article_id').isMongoId(),
  body('version').isInt({ min: 1 }),
  body('fabric_consumption').optional().isArray(),
  body('fabric_consumption.*.fabric_quality_id').if(body('fabric_consumption').exists()).isMongoId(),
  body('fabric_consumption.*.wastage_percent').if(body('fabric_consumption').exists()).isFloat({ min: 0, max: 100 }),
  body('fabric_consumption.*.consumption_by_size').if(body('fabric_consumption').exists()).isArray({ min: 1 }),
  body('fabric_consumption.*.consumption_by_size.*.size').if(body('fabric_consumption').exists()).isString().trim().notEmpty(),
  body('fabric_consumption.*.consumption_by_size.*.quantity_base').if(body('fabric_consumption').exists()).isFloat({ min: 0.000001 }),
  body('accessories').optional().isArray(),
  body('accessories.*.accessory_item_id').if(body('accessories').exists()).isMongoId(),
  body('accessories.*.quantity_per_piece_base').if(body('accessories').exists()).isFloat({ min: 0.000001 }),
  validate,
  async (req, res, next) => {
    try {
      const bom = await createBOM({
        payload: req.body,
        actorId: req.user._id,
        idempotencyKey: req.get('Idempotency-Key'),
      });
      res.status(bom.$locals?.replayed ? 200 : 201).json({ success: true, bom, replayed: Boolean(bom.$locals?.replayed) });
    } catch (error) { next(error); }
  },
);

router.get('/boms',
  requirePermission('factory.merchandising.view'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('article_id').optional().isMongoId(),
  query('search').optional().isString().trim().isLength({ max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await listBOMs(req.query);
      const { items, ...pageInfo } = result;
      res.json({ success: true, boms: items, ...pageInfo });
    } catch (error) { next(error); }
  },
);

router.get('/boms/:articleId',
  requirePermission('factory.merchandising.view'),
  param('articleId').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const boms = await BOM.find({ article_id: req.params.articleId, is_deleted: false }).sort({ version: -1 }).lean();
      res.json({ success: true, boms });
    } catch (error) { next(error); }
  },
);

router.get('/boms/:bomId/history',
  requirePermission('factory.merchandising.view'),
  param('bomId').isMongoId(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const { getHistory } = require('../services/masterService');
      res.json({ success: true, ...(await getHistory({ entity: 'FacBOM', id: req.params.bomId, ...req.query })) });
    } catch (error) { next(error); }
  },
);

router.get('/requirements/:poId',
  requirePermission('factory.merchandising.view'),
  param('poId').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, ...(await calculateRequirements({ poId: req.params.poId })) });
    } catch (error) { next(error); }
  },
);

router.post('/plan',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['po_id', 'delivery_date', 'lead_days']),
  body('po_id').optional().isMongoId(),
  body('delivery_date').if(body('po_id').not().exists()).isISO8601(),
  body('lead_days').optional().isObject(),
  body('lead_days').custom((value) => Object.keys(value || {}).every((key) => ['fabric_in', 'lab_approval', 'cutting', 'stitching', 'finishing', 'packing', 'dispatch'].includes(key))),
  body('lead_days.*').optional().isInt({ min: 0, max: 365 }),
  validate,
  async (req, res, next) => {
    try {
      if (req.body.po_id) {
        const po = await savePOPlan({ poId: req.body.po_id, leadDays: req.body.lead_days, actorId: req.user._id });
        return res.json({ success: true, po, plan: po.planned_milestones });
      }
      res.json({ success: true, plan: buildPlan({ deliveryDate: req.body.delivery_date, leadDays: req.body.lead_days }) });
    } catch (error) { next(error); }
  },
);

router.get('/deadline-widgets',
  requirePermission('factory.merchandising.view'),
  async (req, res, next) => {
    try {
      res.json({ success: true, ...(await getUpcomingAndDelayed()) });
    } catch (error) { next(error); }
  },
);

router.get('/funnel/:poId',
  requirePermission('factory.merchandising.view'),
  param('poId').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, funnel: await getStageFunnel(req.params.poId) });
    } catch (error) { next(error); }
  },
);

module.exports = router;
