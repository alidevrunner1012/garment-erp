const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const FabricMovement = require('../models/FabricMovement');
const LabRequest = require('../models/LabRequest');
const Accessory = require('../models/Accessory');
const { requestLabSample, decideLab, bulkReleaseLot, issueFabricToCutting, issueAccessory } = require('../services/materialsService');

router.use(protect, requirePortal('factory'));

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
  stripUnknown(['status']),
  body('status').isIn(['APPROVED', 'REJECTED', 'HOLD']),
  validate,
  async (req, res, next) => {
    try {
      const roll = await FabricRoll.findByIdAndUpdate(req.params.id, { $set: { inspection_status: req.body.status } }, { new: true, runValidators: true });
      if (!roll) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Roll not found', details: {} });
      res.json({ success: true, roll });
    } catch (error) { next(error); }
  },
);

router.post('/labs/:lotId/sample',
  requirePermission('factory.lab.enter'),
  param('lotId').isMongoId(),
  stripUnknown(['article_id', 'lab_id', 'quantity_base']),
  body('article_id').isMongoId(),
  body('lab_id').isMongoId(),
  body('quantity_base').optional().isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const lab = await requestLabSample({
        lotId: req.params.lotId,
        articleId: req.body.article_id,
        labId: req.body.lab_id,
        quantityBase: req.body.quantity_base ?? 2000,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.json({ success: true, lab });
    } catch (error) { next(error); }
  },
);

router.post('/labs/:id/decision',
  requirePermission('factory.lab.approve'),
  param('id').isMongoId(),
  stripUnknown(['status', 'reason', 'report']),
  body('status').isIn(['SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST']),
  body('reason').optional().isString().isLength({ max: 2000 }),
  body('report').optional().isObject(),
  validate,
  async (req, res, next) => {
    try {
      const lab = await decideLab({ labId: req.params.id, status: req.body.status, reason: req.body.reason, report: req.body.report, actorId: req.user._id });
      res.json({ success: true, lab });
    } catch (error) { next(error); }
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
  body('unit_scale').optional().isInt({ min: 1 }),
  body('unit_name').isString().trim().isLength({ min: 1, max: 20 }),
  body('balance_base').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const accessory = await Accessory.create({ ...req.body, unit_scale: req.body.unit_scale || 1, reorder_level_base: req.body.reorder_level_base || 0 });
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

router.get('/movements',
  async (req, res, next) => {
    try {
      res.json({ success: true, movements: await FabricMovement.find().sort({ createdAt: -1 }).limit(100).lean() });
    } catch (error) { next(error); }
  },
);

router.get('/labs',
  async (req, res, next) => {
    try {
      res.json({ success: true, labs: await LabRequest.find().sort({ createdAt: -1 }).lean() });
    } catch (error) { next(error); }
  },
);

module.exports = router;
