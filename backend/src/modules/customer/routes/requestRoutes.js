const router = require('express').Router();
const { body, param } = require('express-validator');
const { validate, stripUnknown } = require('../../shared/validate');
const { requireCustomer, requireCsrf } = require('../services/authService');
const { protect, authorize } = require('../../../middleware/auth');
const CpOrderRequest = require('../models/OrderRequest');
const { submitRequest, cancelRequest, confirmRequest } = require('../services/requestService');

router.post('/',
  requireCustomer,
  requireCsrf,
  stripUnknown(['lines']),
  body('lines').isArray({ min: 1, max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const request = await submitRequest({ customerId: req.customer._id, lines: req.body.lines, idempotencyKey: req.header('Idempotency-Key'), ip: req.ip });
      res.status(201).json({ success: true, request });
    } catch (error) { next(error); }
  },
);

router.get('/',
  requireCustomer,
  async (req, res, next) => {
    try {
      res.json({ success: true, requests: await CpOrderRequest.find({ customer_id: req.customer._id }).sort({ createdAt: -1 }).lean() });
    } catch (error) { next(error); }
  },
);

router.post('/:id/cancel',
  requireCustomer,
  requireCsrf,
  param('id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const request = await cancelRequest({ requestId: req.params.id, customerId: req.customer._id });
      res.json({ success: true, request });
    } catch (error) { next(error); }
  },
);

router.get('/staff',
  protect,
  authorize('admin', 'manager', 'salesman'),
  async (req, res, next) => {
    try {
      res.json({ success: true, requests: await CpOrderRequest.find().sort({ createdAt: -1 }).limit(100).lean() });
    } catch (error) { next(error); }
  },
);

router.post('/staff/:id/confirm',
  protect,
  authorize('admin', 'salesman'),
  param('id').isMongoId(),
  stripUnknown(['confirmed_lines', 'reason']),
  body('confirmed_lines').isArray({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const request = await confirmRequest({
        requestId: req.params.id,
        confirmedLines: req.body.confirmed_lines,
        actor: req.user,
        reason: req.body.reason,
      });
      res.json({ success: true, request });
    } catch (error) { next(error); }
  },
);

module.exports = router;
