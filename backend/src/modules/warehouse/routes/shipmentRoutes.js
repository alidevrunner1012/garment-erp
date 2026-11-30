const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { validate, stripUnknown } = require('../../shared/validate');
const Shipment = require('../models/Shipment');

router.use(protect, requirePortal('warehouse'));

router.post('/',
  stripUnknown(['shipment_no', 'order_id', 'lr_no', 'transporter', 'tracking_url', 'cartons', 'dispatched_date', 'delivered_date', 'status', 'lines']),
  body('shipment_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('order_id').isMongoId(),
  body('lr_no').isString().trim().notEmpty(),
  body('transporter').isString().trim().notEmpty(),
  body('lines').isArray({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const shipment = await Shipment.create({ ...req.body, created_by: req.user._id, updated_by: req.user._id });
      res.status(201).json({ success: true, shipment });
    } catch (error) { next(error); }
  },
);

router.get('/', async (req, res, next) => {
  try { res.json({ success: true, shipments: await Shipment.find().sort({ createdAt: -1 }).limit(100).lean() }); } catch (error) { next(error); }
});

router.patch('/:id/status',
  param('id').isMongoId(),
  stripUnknown(['status', 'dispatched_date', 'delivered_date']),
  body('status').isIn(['PROCESSING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'DELIVERED']),
  validate,
  async (req, res, next) => {
    try {
      const shipment = await Shipment.findByIdAndUpdate(req.params.id, { $set: { ...req.body, updated_by: req.user._id } }, { new: true, runValidators: true });
      if (!shipment) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Shipment not found', details: {} });
      res.json({ success: true, shipment });
    } catch (error) { next(error); }
  },
);

module.exports = router;
