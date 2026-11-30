const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { validate, stripUnknown } = require('../../shared/validate');
const GRN = require('../models/GRN');
const { createGRN, submitGRN, postGRNToStock } = require('../services/grnService');

router.use(protect, requirePortal('warehouse'));

router.post('/',
  stripUnknown(['challan_no', 'dispatch_id', 'lines']),
  body('challan_no').isString().trim().isLength({ min: 1, max: 16 }),
  body('lines').isArray({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const grn = await createGRN({ challanNo: req.body.challan_no, dispatchId: req.body.dispatch_id, lines: req.body.lines, actorId: req.user._id });
      res.status(201).json({ success: true, grn });
    } catch (error) { next(error); }
  },
);

router.get('/', async (req, res, next) => {
  try { res.json({ success: true, grns: await GRN.find().sort({ createdAt: -1 }).limit(100).lean() }); } catch (error) { next(error); }
});

router.post('/:id/submit',
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const grn = await submitGRN({ grnId: req.params.id, actorId: req.user._id });
      res.json({ success: true, grn });
    } catch (error) { next(error); }
  },
);

router.post('/:id/post-stock',
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const grn = await postGRNToStock({ grnId: req.params.id, actorId: req.user._id });
      res.json({ success: true, grn });
    } catch (error) { next(error); }
  },
);

router.post('/:id/amend',
  param('id').isMongoId(),
  stripUnknown(['reason']),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const grn = await GRN.findById(req.params.id);
      if (!grn) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'GRN not found', details: {} });
      if (grn.status !== 'SUBMITTED') return res.status(409).json({ success: false, code: 'CONFLICT', message: 'Only submitted GRNs support corrections', details: {} });
      grn.amendments.push({ reason: req.body.reason, snapshot: grn.toObject(), actor_id: req.user._id });
      await grn.save();
      res.json({ success: true, grn });
    } catch (error) { next(error); }
  },
);

module.exports = router;
