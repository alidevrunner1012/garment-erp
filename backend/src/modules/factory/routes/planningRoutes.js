const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const BOM = require('../models/BOM');
const { calculateRequirements } = require('../services/bomService');
const { buildPlan, getUpcomingAndDelayed, getStageFunnel } = require('../services/planningService');

router.use(protect, requirePortal('factory'));

router.post('/boms',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['article_id', 'version', 'fabric_consumption', 'accessories']),
  body('article_id').isMongoId(),
  body('version').isInt({ min: 1 }),
  body('fabric_consumption').optional().isArray(),
  body('accessories').optional().isArray(),
  validate,
  async (req, res, next) => {
    try {
      const bom = await BOM.findOneAndUpdate(
        { article_id: req.body.article_id, version: req.body.version },
        { $set: { ...req.body, created_by: req.user._id } },
        { new: true, upsert: true, runValidators: true },
      );
      res.status(201).json({ success: true, bom });
    } catch (error) { next(error); }
  },
);

router.get('/boms/:articleId',
  param('articleId').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const boms = await BOM.find({ article_id: req.params.articleId, is_deleted: false }).sort({ version: -1 }).lean();
      res.json({ success: true, boms });
    } catch (error) { next(error); }
  },
);

router.get('/requirements/:poId',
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
  stripUnknown(['delivery_date', 'lead_days']),
  body('delivery_date').isISO8601(),
  body('lead_days').optional().isObject(),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, plan: buildPlan({ deliveryDate: req.body.delivery_date, leadDays: req.body.lead_days }) });
    } catch (error) { next(error); }
  },
);

router.get('/deadline-widgets',
  async (req, res, next) => {
    try {
      res.json({ success: true, ...(await getUpcomingAndDelayed()) });
    } catch (error) { next(error); }
  },
);

router.get('/funnel/:poId',
  param('poId').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, funnel: await getStageFunnel(req.params.poId) });
    } catch (error) { next(error); }
  },
);

module.exports = router;
