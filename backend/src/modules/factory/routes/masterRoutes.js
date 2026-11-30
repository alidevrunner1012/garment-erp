const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const Buyer = require('../models/Buyer');
const Article = require('../models/Article');
const FactoryMaster = require('../models/FactoryMaster');

router.use(protect, requirePortal('factory'));

router.get('/buyers', async (req, res, next) => {
  try {
    res.json({ success: true, buyers: await Buyer.find({ is_deleted: false }).lean() });
  } catch (error) { next(error); }
});

router.post('/buyers',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['code', 'name', 'gstin', 'credit_days', 'default_packing_template_id', 'is_internal']),
  body('code').isString().trim().isLength({ min: 1, max: 32 }),
  body('name').isString().trim().isLength({ min: 1, max: 200 }),
  body('gstin').optional().isString().isLength({ max: 15 }),
  body('credit_days').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const buyer = await Buyer.create({ ...req.body, created_by: req.user._id, updated_by: req.user._id });
      res.status(201).json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.patch('/buyers/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  stripUnknown(['code', 'name', 'gstin', 'credit_days', 'default_packing_template_id', 'is_internal']),
  validate,
  async (req, res, next) => {
    try {
      const buyer = await Buyer.findOneAndUpdate(
        { _id: req.params.id, is_deleted: false },
        { $set: { ...req.body, updated_by: req.user._id } },
        { new: true, runValidators: true },
      );
      if (!buyer) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Buyer not found', details: {} });
      res.json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.delete('/buyers/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const buyer = await Buyer.findOneAndUpdate(
        { _id: req.params.id, is_deleted: false },
        { $set: { is_deleted: true, updated_by: req.user._id } },
        { new: true },
      );
      if (!buyer) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Buyer not found', details: {} });
      res.json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.get('/articles', async (req, res, next) => {
  try {
    res.json({ success: true, articles: await Article.find({ is_deleted: false }).lean() });
  } catch (error) { next(error); }
});

router.post('/articles',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['article_no', 'description', 'hsn', 'category', 'unit', 'warehouse_product_id']),
  body('article_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('description').isString().trim().isLength({ min: 1, max: 500 }),
  body('category').isString().trim().isLength({ min: 1, max: 100 }),
  body('unit').isString().trim().isLength({ min: 1, max: 20 }),
  validate,
  async (req, res, next) => {
    try {
      const article = await Article.create({ ...req.body, created_by: req.user._id, updated_by: req.user._id });
      res.status(201).json({ success: true, article });
    } catch (error) { next(error); }
  },
);

router.get('/:kind',
  param('kind').isIn(['supplier', 'unit', 'colour', 'size_set', 'fabric_quality', 'accessory', 'stitching_line', 'worker', 'defect', 'packing_template', 'holiday', 'contractor']),
  validate,
  async (req, res, next) => {
    try {
      res.json({ success: true, masters: await FactoryMaster.find({ kind: req.params.kind, is_deleted: false }).lean() });
    } catch (error) { next(error); }
  },
);

router.post('/:kind',
  requirePermission('factory.merchandising.manage'),
  param('kind').isIn(['supplier', 'unit', 'colour', 'size_set', 'fabric_quality', 'accessory', 'stitching_line', 'worker', 'defect', 'packing_template', 'holiday', 'contractor']),
  stripUnknown(['code', 'name', 'config']),
  body('code').isString().trim().isLength({ min: 1, max: 64 }),
  body('name').optional().isString().isLength({ max: 500 }),
  validate,
  async (req, res, next) => {
    try {
      const master = await FactoryMaster.create({
        kind: req.params.kind,
        code: req.body.code,
        name: req.body.name || '',
        config: req.body.config || {},
        created_by: req.user._id,
        updated_by: req.user._id,
      });
      res.status(201).json({ success: true, master });
    } catch (error) { next(error); }
  },
);

module.exports = router;
