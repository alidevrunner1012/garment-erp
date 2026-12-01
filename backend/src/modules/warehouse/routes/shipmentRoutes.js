const router = require('express').Router();
const { body, header, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { validate, stripUnknown } = require('../../shared/validate');
const {
  createShipment,
  getEligibleOrders,
  getShipments,
  updateShipmentStatus,
} = require('../services/shipmentService');

const shipmentDto = (shipment) => {
  const dto = shipment?.toObject ? shipment.toObject() : { ...shipment };
  delete dto.create_request_hash;
  return dto;
};

const requireShipmentRole = (req, res, next) => {
  if (!['admin', 'manager'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Only warehouse admins and managers can manage shipments',
      details: {},
    });
  }
  return next();
};

const rejectManagedFields = (fields) => (req, res, next) => {
  const field = fields.find((name) => Object.prototype.hasOwnProperty.call(req.body || {}, name));
  if (field) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: `${field} is managed by the shipment workflow`,
      details: { field },
    });
  }
  return next();
};

router.use(protect, requirePortal('warehouse'), requireShipmentRole);

router.get('/eligible-orders', async (req, res, next) => {
  try {
    res.json({ success: true, orders: await getEligibleOrders() });
  } catch (error) { next(error); }
});

router.post('/',
  rejectManagedFields(['status', 'dispatched_date', 'delivered_date']),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['shipment_no', 'order_id', 'lr_no', 'transporter', 'tracking_url', 'cartons', 'lines']),
  body('shipment_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('order_id').isMongoId(),
  body('lr_no').isString().trim().isLength({ min: 1, max: 128 }),
  body('transporter').isString().trim().isLength({ min: 1, max: 128 }),
  body('tracking_url').optional({ checkFalsy: true }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
  body('cartons').optional().isArray({ max: 500 }),
  body('cartons.*').if(body('cartons').exists()).isString().trim().isLength({ min: 1, max: 128 }),
  body('lines').isArray({ min: 1, max: 100 }),
  body('lines.*.variant_id').isMongoId(),
  body('lines.*.qty').isInt({ min: 1, max: 100000 }).toInt(),
  validate,
  async (req, res, next) => {
    try {
      const result = await createShipment({
        payload: req.body,
        actor: req.user,
        idempotencyKey: req.get('Idempotency-Key'),
      });
      res.status(result.replayed ? 200 : 201).json({ success: true, shipment: shipmentDto(result.shipment) });
    } catch (error) { next(error); }
  },
);

router.get('/', async (req, res, next) => {
  try {
    const shipments = await getShipments();
    res.json({ success: true, shipments: shipments.map(shipmentDto) });
  } catch (error) { next(error); }
});

router.patch('/:id/status',
  rejectManagedFields(['dispatched_date', 'delivered_date']),
  param('id').isMongoId(),
  header('Idempotency-Key').isUUID(),
  stripUnknown(['status']),
  body('status').isIn(['PROCESSING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'DELIVERED']),
  validate,
  async (req, res, next) => {
    try {
      const shipment = await updateShipmentStatus({
        shipmentId: req.params.id,
        status: req.body.status,
        actor: req.user,
        idempotencyKey: req.get('Idempotency-Key'),
      });
      res.json({ success: true, shipment: shipmentDto(shipment) });
    } catch (error) { next(error); }
  },
);

module.exports = router;
