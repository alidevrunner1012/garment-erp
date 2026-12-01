const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const reportUpload = require('../middleware/reportUpload');
const { getSignedFile, createSignedViewUrl, attachLabReport } = require('../services/labFileService');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const LabRequest = require('../models/LabRequest');
const Article = require('../models/Article');
const FactoryMaster = require('../models/FactoryMaster');
const {
  requestLabSample, decideLab, bulkReleaseLot, issueFabricToCutting, issueAccessory, receiveAccessory,
  createFabricInward, inspectFabricRoll, listFabricLots, listFabricRolls, listLabRequests,
  listAccessories, listFabricMovements, listAccessoryMovements, supplierFabricLedger, createAccessory,
} = require('../services/materialsService');

router.get('/files/:id/view',
  param('id').isMongoId(),
  query('expires').isInt({ min: 1 }),
  query('signature').isHexadecimal().isLength({ min: 64, max: 64 }),
  validate,
  async (req, res, next) => {
    try {
      const { file, path: filePath } = await getSignedFile({
        fileId: req.params.id,
        expiresAt: req.query.expires,
        signature: req.query.signature,
      });
      res.set({
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `inline; filename="${file.original_name.replace(/["\\]/g, '_')}"`,
        'X-Content-Type-Options': 'nosniff',
      });
      res.type(file.mime_type);
      res.sendFile(filePath, (error) => { if (error && !res.headersSent) next(error); });
    } catch (error) { next(error); }
  },
);

router.use(protect, requirePortal('factory'));

const pageValidators = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('search').optional().isString().isLength({ max: 100 }),
  query('supplier_id').optional().isMongoId(),
  query('lot_id').optional().isMongoId(),
  query('roll_id').optional().isMongoId(),
  query('accessory_id').optional().isMongoId(),
  query('status').optional().isString().isLength({ max: 40 }),
  query('shade_band').optional().isString().isLength({ max: 64 }),
  query('low_stock').optional().isBoolean(),
  validate,
];

router.get('/references', requirePermission('factory.materials.view'), async (req, res, next) => {
  try {
    const [suppliers, fabric_qualities, articles] = await Promise.all([
      FactoryMaster.find({ kind: 'supplier', is_deleted: { $ne: true } }).select('_id code name').sort({ code: 1 }).lean(),
      FactoryMaster.find({ kind: 'fabric_quality', is_deleted: { $ne: true } }).select('_id code name config').sort({ code: 1 }).lean(),
      Article.find({ is_deleted: { $ne: true } }).select('_id article_no description').sort({ article_no: 1 }).lean(),
    ]);
    res.json({ success: true, suppliers, fabric_qualities, articles });
  } catch (error) { next(error); }
});

router.get('/lots', requirePermission('factory.materials.view'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listFabricLots(req.query)) }); } catch (error) { next(error); }
});

router.get('/rolls', requirePermission('factory.materials.view'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listFabricRolls(req.query)) }); } catch (error) { next(error); }
});

router.get('/accessories', requirePermission('factory.materials.view'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listAccessories(req.query)) }); } catch (error) { next(error); }
});

router.get('/accessories/movements', requirePermission('factory.materials.view'), ...pageValidators, async (req, res, next) => {
  try { res.json({ success: true, ...(await listAccessoryMovements(req.query)) }); } catch (error) { next(error); }
});

router.get('/suppliers/:id/fabric-ledger',
  requirePermission('factory.materials.view'),
  param('id').isMongoId(),
  ...pageValidators,
  async (req, res, next) => {
    try { res.json({ success: true, ...(await supplierFabricLedger({ supplierId: req.params.id, ...req.query })) }); } catch (error) { next(error); }
  },
);

router.post('/inward',
  requirePermission('factory.store.manage'),
  stripUnknown(['lot_no', 'supplier_id', 'fabric_quality_id', 'rolls']),
  body('lot_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('supplier_id').isMongoId(),
  body('fabric_quality_id').isMongoId(),
  body('rolls').isArray({ min: 1, max: 500 }),
  body('rolls.*.roll_id').isString().trim().isLength({ min: 1, max: 64 }),
  body('rolls.*.supplier_roll_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('rolls.*.quantity_base').isInt({ min: 1 }).toInt(),
  body('rolls.*.width_cm').isFloat({ min: 1 }).toFloat(),
  body('rolls.*.gsm').isFloat({ min: 1 }).toFloat(),
  body('rolls.*.shade_band').optional().isString().trim().isLength({ max: 64 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await createFabricInward({
        lotNo: req.body.lot_no,
        supplierId: req.body.supplier_id,
        fabricQualityId: req.body.fabric_quality_id,
        rolls: req.body.rolls,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.status(201).json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/lots',
  requirePermission('factory.store.manage'),
  stripUnknown(['lot_no', 'supplier_id', 'fabric_quality_id', 'balance_base']),
  body('lot_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('supplier_id').isMongoId(),
  body('fabric_quality_id').isMongoId(),
  body('balance_base').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const lot = await FabricLot.create({ ...req.body, lab_status: 'INWARD_ENTERED', created_by: req.user._id });
      res.status(201).json({ success: true, lot });
    } catch (error) { next(error); }
  },
);

router.post('/rolls',
  requirePermission('factory.store.manage'),
  stripUnknown(['roll_id', 'supplier_roll_no', 'lot_id', 'supplier_id', 'quantity_base', 'balance_base', 'width_cm', 'gsm', 'shade_band']),
  body('roll_id').isString().trim().isLength({ min: 1, max: 64 }),
  body('supplier_roll_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('lot_id').isMongoId(),
  body('supplier_id').isMongoId(),
  body('quantity_base').isInt({ min: 0 }),
  body('balance_base').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const roll = await FabricRoll.create({
        ...req.body,
        balance_base: req.body.balance_base ?? req.body.quantity_base,
        created_by: req.user._id,
      });
      res.status(201).json({ success: true, roll });
    } catch (error) { next(error); }
  },
);

router.patch('/rolls/:id/inspection',
  requirePermission('factory.quality.manage'),
  param('id').isMongoId(),
  stripUnknown(['inspection_points', 'inspection_notes', 'shade_band', 'expected_version']),
  body('inspection_points').isArray({ max: 500 }),
  body('inspection_points.*').isInt({ min: 1, max: 4 }).toInt(),
  body('inspection_notes').optional().isString().isLength({ max: 1000 }),
  body('shade_band').optional().isString().trim().isLength({ max: 64 }),
  body('expected_version').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const roll = await inspectFabricRoll({
        rollId: req.params.id,
        points: req.body.inspection_points,
        notes: req.body.inspection_notes,
        shadeBand: req.body.shade_band,
        expectedVersion: req.body.expected_version,
        actorId: req.user._id,
      });
      res.json({ success: true, roll });
    } catch (error) { next(error); }
  },
);

router.post('/labs/:lotId/sample',
  requirePermission('factory.lab.enter'),
  param('lotId').isMongoId(),
  stripUnknown(['roll_id', 'article_id', 'lab_id', 'quantity_base']),
  body('roll_id').isMongoId(),
  body('article_id').isMongoId(),
  body('lab_id').isMongoId(),
  body('quantity_base').optional().isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const lab = await requestLabSample({
        lotId: req.params.lotId,
        rollId: req.body.roll_id,
        articleId: req.body.article_id,
        labId: req.body.lab_id,
        quantityBase: req.body.quantity_base ?? 2000,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      const lot = await FabricLot.findById(req.params.lotId).select('balance_base lab_status bulk_released').lean();
      res.json({ success: true, lab, lot });
    } catch (error) { next(error); }
  },
);

router.post('/labs/:id/decision',
  param('id').isMongoId(),
  stripUnknown(['status', 'reason', 'report']),
  body('status').isIn(['SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST']),
  body('reason').optional().isString().isLength({ max: 2000 }),
  body('report').optional().isObject(),
  validate,
  (req, res, next) => {
    const approvalActions = ['QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST'];
    const permission = approvalActions.includes(req.body.status) ? 'factory.lab.approve' : 'factory.lab.enter';
    return requirePermission(permission)(req, res, next);
  },
  async (req, res, next) => {
    try {
      const lab = await decideLab({ labId: req.params.id, status: req.body.status, reason: req.body.reason, report: req.body.report, actorId: req.user._id });
      res.json({ success: true, lab });
    } catch (error) { next(error); }
  },
);

router.post('/labs/:id/report-file',
  requirePermission('factory.lab.enter'),
  param('id').isMongoId(),
  validate,
  reportUpload,
  async (req, res, next) => {
    try {
      if (!req.file) throw Object.assign(new Error('Choose a PDF lab report to upload.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
      const result = await attachLabReport({
        labId: req.params.id,
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        actorId: req.user._id,
      });
      res.status(201).json({ success: true, file: { id: result.file._id, original_name: result.file.original_name }, lab: result.lab });
    } catch (error) { next(error); }
  },
);

router.get('/files/:id/signed-url',
  requirePermission('factory.lab.view'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try { res.json({ success: true, ...(await createSignedViewUrl(req.params.id)) }); } catch (error) { next(error); }
  },
);

router.post('/lots/:id/release',
  requirePermission('factory.fabric.approve'),
  param('id').isMongoId(),
  stripUnknown(['reason']),
  validate,
  async (req, res, next) => {
    try {
      const lot = await bulkReleaseLot({ lotId: req.params.id, actorId: req.user._id, reason: req.body.reason });
      res.json({ success: true, lot });
    } catch (error) { next(error); }
  },
);

router.post('/cutting/issues',
  requirePermission('factory.cutting.manage'),
  stripUnknown(['lot_id', 'roll_id', 'quantity_base', 'po_id', 'lay_id']),
  body('lot_id').isMongoId(),
  body('roll_id').isMongoId(),
  body('quantity_base').isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await issueFabricToCutting({
        lotId: req.body.lot_id,
        rollId: req.body.roll_id,
        quantityBase: req.body.quantity_base,
        poId: req.body.po_id,
        layId: req.body.lay_id,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/accessories',
  requirePermission('factory.store.manage'),
  stripUnknown(['item_code', 'name', 'unit_scale', 'unit_name', 'reorder_level_base', 'balance_base']),
  body('item_code').isString().trim().isLength({ min: 1, max: 64 }),
  body('name').isString().trim().isLength({ min: 1, max: 200 }),
  body('unit_scale').optional().isInt({ min: 1 }).toInt(),
  body('unit_name').isString().trim().isLength({ min: 1, max: 20 }),
  body('reorder_level_base').optional().isInt({ min: 0 }).toInt(),
  body('balance_base').optional().isInt({ min: 0 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const accessory = await createAccessory({ payload: req.body, actorId: req.user._id });
      res.status(201).json({ success: true, accessory });
    } catch (error) { next(error); }
  },
);

router.post('/accessories/issues',
  requirePermission('factory.store.manage'),
  stripUnknown(['accessory_id', 'quantity_base', 'po_id', 'department', 'reason']),
  body('accessory_id').isMongoId(),
  body('quantity_base').isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await issueAccessory({
        accessoryId: req.body.accessory_id,
        quantityBase: req.body.quantity_base,
        poId: req.body.po_id,
        department: req.body.department,
        reason: req.body.reason,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/accessories/:id/inward',
  requirePermission('factory.store.manage'),
  param('id').isMongoId(),
  stripUnknown(['quantity_base', 'reason']),
  body('quantity_base').isInt({ min: 1 }).toInt(),
  body('reason').optional().isString().isLength({ max: 500 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await receiveAccessory({
        accessoryId: req.params.id,
        quantityBase: req.body.quantity_base,
        actorId: req.user._id,
        reason: req.body.reason,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.post('/accessories/:id/returns',
  requirePermission('factory.store.manage'),
  param('id').isMongoId(),
  stripUnknown(['quantity_base', 'reason']),
  body('quantity_base').isInt({ min: 1 }).toInt(),
  body('reason').isString().trim().isLength({ min: 1, max: 500 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await receiveAccessory({
        accessoryId: req.params.id,
        quantityBase: req.body.quantity_base,
        actorId: req.user._id,
        movementType: 'RETURN',
        reason: req.body.reason,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.get('/movements',
  requirePermission('factory.materials.view'),
  ...pageValidators,
  async (req, res, next) => {
    try {
      const result = await listFabricMovements(req.query);
      res.json({ success: true, movements: result.items, ...result });
    } catch (error) { next(error); }
  },
);

router.get('/labs',
  requirePermission('factory.lab.view'),
  ...pageValidators,
  async (req, res, next) => {
    try {
      const result = await listLabRequests(req.query);
      res.json({ success: true, labs: result.items, ...result });
    } catch (error) { next(error); }
  },
);

router.get('/labs/:id',
  requirePermission('factory.lab.view'),
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const lab = await LabRequest.findById(req.params.id)
        .populate({ path: 'lot_id', select: 'lot_no lab_status bulk_released balance_base fabric_quality_id', populate: { path: 'fabric_quality_id', select: 'code name config' } })
        .populate('roll_id', 'roll_id supplier_roll_no shade_band balance_base inspection_status')
        .populate('article_id', 'article_no description')
        .populate('lab_id', 'username name')
        .lean();
      if (!lab) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Lab request not found', details: {} });
      res.json({ success: true, lab });
    } catch (error) { next(error); }
  },
);

module.exports = router;
