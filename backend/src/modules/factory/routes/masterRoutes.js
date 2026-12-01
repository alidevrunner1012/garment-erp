const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const FactoryMaster = require('../models/FactoryMaster');
const {
  MASTER_KINDS,
  archiveArticle,
  archiveBuyer,
  archiveFactoryMaster,
  createArticle,
  createBuyer,
  createFactoryMaster,
  getHistory,
  importFactoryRecords,
  importFactoryMasters,
  isValidGstin,
  listArticles,
  listBuyers,
  listMasters,
  updateArticle,
  updateBuyer,
  updateFactoryMaster,
} = require('../services/masterService');

const listValidators = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('search').optional().isString().isLength({ max: 100 }),
  validate,
];

const versionValidator = body('expected_version').optional().isInt({ min: 0 }).toInt();
const buyerFields = ['code', 'name', 'gstin', 'credit_days', 'default_packing_template_id', 'is_internal'];
const articleFields = ['article_no', 'description', 'hsn', 'category', 'unit', 'warehouse_product_id'];

router.use(protect, requirePortal('factory'));

router.get('/buyers', requirePermission('factory.merchandising.view'), ...listValidators, async (req, res, next) => {
  try {
    const result = await listBuyers(req.query);
    res.json({ success: true, buyers: result.items, ...result });
  } catch (error) { next(error); }
});

router.post('/buyers/import',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['rows', 'dry_run']),
  body('rows').isArray({ min: 1, max: 500 }),
  body('rows.*.code').isString().trim().isLength({ min: 1, max: 32 }),
  body('rows.*.name').isString().trim().isLength({ min: 1, max: 200 }),
  body('rows.*.gstin').optional({ checkFalsy: true }).custom(isValidGstin).withMessage('Enter a valid GSTIN including its check character'),
  body('rows.*.credit_days').optional({ checkFalsy: true }).isInt({ min: 0, max: 3650 }),
  body('rows.*.is_internal').optional().isBoolean(),
  body('dry_run').optional().isBoolean().toBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const result = await importFactoryRecords({ kind: 'buyer', rows: req.body.rows, actorId: req.user._id, dryRun: req.body.dry_run !== false });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/buyers',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(buyerFields),
  body('code').isString().trim().isLength({ min: 1, max: 32 }),
  body('name').isString().trim().isLength({ min: 1, max: 200 }),
  body('gstin').optional({ checkFalsy: true }).custom(isValidGstin).withMessage('Enter a valid GSTIN including its check character'),
  body('credit_days').optional().isInt({ min: 0, max: 3650 }).toInt(),
  body('default_packing_template_id').optional({ nullable: true, checkFalsy: true }).isMongoId(),
  body('is_internal').optional().isBoolean().toBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const buyer = await createBuyer({ payload: req.body, actorId: req.user._id });
      res.status(201).json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.patch('/buyers/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  stripUnknown([...buyerFields, 'expected_version']),
  versionValidator,
  body('code').optional().isString().trim().isLength({ min: 1, max: 32 }),
  body('name').optional().isString().trim().isLength({ min: 1, max: 200 }),
  body('gstin').optional({ checkFalsy: true }).custom(isValidGstin).withMessage('Enter a valid GSTIN including its check character'),
  body('credit_days').optional().isInt({ min: 0, max: 3650 }).toInt(),
  body('default_packing_template_id').optional({ nullable: true, checkFalsy: true }).isMongoId(),
  body('is_internal').optional().isBoolean().toBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const { expected_version, ...payload } = req.body;
      const buyer = await updateBuyer({ id: req.params.id, payload, actorId: req.user._id, expectedVersion: expected_version });
      res.json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.delete('/buyers/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  body('expected_version').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const buyer = await archiveBuyer({ id: req.params.id, actorId: req.user._id, expectedVersion: req.body.expected_version });
      res.json({ success: true, buyer });
    } catch (error) { next(error); }
  },
);

router.get('/articles', requirePermission('factory.merchandising.view'), ...listValidators, async (req, res, next) => {
  try {
    const result = await listArticles(req.query);
    res.json({ success: true, articles: result.items, ...result });
  } catch (error) { next(error); }
});

router.post('/articles/import',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(['rows', 'dry_run']),
  body('rows').isArray({ min: 1, max: 500 }),
  body('rows.*.article_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('rows.*.description').isString().trim().isLength({ min: 1, max: 500 }),
  body('rows.*.hsn').optional().isString().trim().isLength({ max: 16 }),
  body('rows.*.category').isString().trim().isLength({ min: 1, max: 100 }),
  body('rows.*.unit').isString().trim().isLength({ min: 1, max: 20 }),
  body('dry_run').optional().isBoolean().toBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const result = await importFactoryRecords({ kind: 'article', rows: req.body.rows, actorId: req.user._id, dryRun: req.body.dry_run !== false });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/articles',
  requirePermission('factory.merchandising.manage'),
  stripUnknown(articleFields),
  body('article_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('description').isString().trim().isLength({ min: 1, max: 500 }),
  body('hsn').optional().isString().trim().isLength({ max: 16 }),
  body('category').isString().trim().isLength({ min: 1, max: 100 }),
  body('unit').isString().trim().isLength({ min: 1, max: 20 }),
  body('warehouse_product_id').optional({ nullable: true, checkFalsy: true }).isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const article = await createArticle({ payload: req.body, actorId: req.user._id });
      res.status(201).json({ success: true, article });
    } catch (error) { next(error); }
  },
);

router.patch('/articles/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  stripUnknown([...articleFields, 'expected_version']),
  versionValidator,
  body('article_no').optional().isString().trim().isLength({ min: 1, max: 64 }),
  body('description').optional().isString().trim().isLength({ min: 1, max: 500 }),
  body('hsn').optional().isString().trim().isLength({ max: 16 }),
  body('category').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('unit').optional().isString().trim().isLength({ min: 1, max: 20 }),
  body('warehouse_product_id').optional({ nullable: true, checkFalsy: true }).isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const { expected_version, ...payload } = req.body;
      const article = await updateArticle({ id: req.params.id, payload, actorId: req.user._id, expectedVersion: expected_version });
      res.json({ success: true, article });
    } catch (error) { next(error); }
  },
);

router.delete('/articles/:id',
  requirePermission('factory.merchandising.manage'),
  param('id').isMongoId(),
  body('expected_version').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const article = await archiveArticle({ id: req.params.id, actorId: req.user._id, expectedVersion: req.body.expected_version });
      res.json({ success: true, article });
    } catch (error) { next(error); }
  },
);

router.post('/:kind/import',
  requirePermission('factory.merchandising.manage'),
  param('kind').isIn(MASTER_KINDS),
  stripUnknown(['rows', 'dry_run']),
  body('rows').isArray({ min: 1, max: 500 }),
  body('rows.*.code').isString().trim().isLength({ min: 1, max: 64 }),
  body('rows.*.name').optional().isString().trim().isLength({ max: 500 }),
  body('rows.*.config').optional().isObject(),
  body('dry_run').optional().isBoolean().toBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const result = await importFactoryMasters({
        kind: req.params.kind,
        rows: req.body.rows,
        actorId: req.user._id,
        dryRun: req.body.dry_run !== false,
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.get('/history/:entity/:id',
  requirePermission('factory.merchandising.view'),
  param('entity').isIn(['FacBuyer', 'FacArticle', 'FacFactoryMaster', 'FacBuyerPO', 'FacBOM']),
  param('id').isMongoId(),
  ...listValidators,
  async (req, res, next) => {
    try {
      res.json({ success: true, ...(await getHistory({ entity: req.params.entity, id: req.params.id, ...req.query })) });
    } catch (error) { next(error); }
  },
);

router.get('/:kind/:id',
  requirePermission('factory.merchandising.view'),
  param('kind').isIn(MASTER_KINDS),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const master = await FactoryMaster.findOne({ _id: req.params.id, kind: req.params.kind, is_deleted: false }).lean();
      if (!master) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Factory master not found', details: {} });
      res.json({ success: true, master });
    } catch (error) { next(error); }
  },
);

router.patch('/:kind/:id',
  requirePermission('factory.merchandising.manage'),
  param('kind').isIn(MASTER_KINDS),
  param('id').isMongoId(),
  stripUnknown(['code', 'name', 'config', 'expected_version']),
  body('code').isString().trim().isLength({ min: 1, max: 64 }),
  body('name').optional().isString().trim().isLength({ max: 500 }),
  body('config').optional().isObject(),
  body('expected_version').isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const { expected_version, ...payload } = req.body;
      const master = await updateFactoryMaster({
        kind: req.params.kind,
        id: req.params.id,
        payload,
        actorId: req.user._id,
        expectedVersion: expected_version,
      });
      res.json({ success: true, master });
    } catch (error) { next(error); }
  },
);

router.delete('/:kind/:id',
  requirePermission('factory.merchandising.manage'),
  param('kind').isIn(MASTER_KINDS),
  param('id').isMongoId(),
  body('expected_version').isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const master = await archiveFactoryMaster({
        kind: req.params.kind,
        id: req.params.id,
        actorId: req.user._id,
        expectedVersion: req.body.expected_version,
      });
      res.json({ success: true, master });
    } catch (error) { next(error); }
  },
);

router.get('/:kind', requirePermission('factory.merchandising.view'), param('kind').isIn(MASTER_KINDS), ...listValidators, async (req, res, next) => {
  try {
    const result = await listMasters({ kind: req.params.kind, ...req.query });
    res.json({ success: true, masters: result.items, ...result });
  } catch (error) { next(error); }
});

router.post('/:kind',
  requirePermission('factory.merchandising.manage'),
  param('kind').isIn(MASTER_KINDS),
  stripUnknown(['code', 'name', 'config']),
  body('code').isString().trim().isLength({ min: 1, max: 64 }),
  body('name').optional().isString().trim().isLength({ max: 500 }),
  body('config').optional().isObject(),
  validate,
  async (req, res, next) => {
    try {
      const master = await createFactoryMaster({ kind: req.params.kind, payload: req.body, actorId: req.user._id });
      res.status(201).json({ success: true, master });
    } catch (error) { next(error); }
  },
);

module.exports = router;
