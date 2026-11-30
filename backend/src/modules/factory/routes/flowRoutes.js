const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const { issueJobWork, receiveJobWork, receiveFinishing, recordQC, packCarton, createDispatch } = require('../services/productionFlowService');

router.use(protect, requirePortal('factory'));

router.post('/job-work/issues',
  requirePermission('factory.jobwork.manage'),
  stripUnknown(['challan_no', 'contractor_id', 'po_id', 'bundle_ids', 'issued_quantity', 'rate_per_piece_paise', 'expected_return_date']),
  body('challan_no').isString().trim().isLength({ min: 1, max: 64 }),
  body('contractor_id').isMongoId(),
  body('po_id').isMongoId(),
  body('issued_quantity').isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const challan = await issueJobWork({
        challanNo: req.body.challan_no,
        contractorId: req.body.contractor_id,
        poId: req.body.po_id,
        bundleIds: req.body.bundle_ids,
        issuedQuantity: req.body.issued_quantity,
        ratePaise: req.body.rate_per_piece_paise,
        expectedReturnDate: req.body.expected_return_date,
        actorId: req.user._id,
      });
      res.status(201).json({ success: true, challan });
    } catch (error) { next(error); }
  },
);

router.post('/job-work/:id/receipts',
  requirePermission('factory.jobwork.manage'),
  param('id').isMongoId(),
  stripUnknown(['po_item_id', 'ok_quantity', 'rejected_quantity', 'approved_short_quantity']),
  body('po_item_id').isMongoId(),
  body('ok_quantity').optional().isInt({ min: 0 }),
  body('rejected_quantity').optional().isInt({ min: 0 }),
  body('approved_short_quantity').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const challan = await receiveJobWork({
        challanId: req.params.id,
        poItemId: req.body.po_item_id,
        okQuantity: req.body.ok_quantity || 0,
        rejectedQuantity: req.body.rejected_quantity || 0,
        approvedShortQuantity: req.body.approved_short_quantity || 0,
        actorId: req.user._id,
      });
      res.json({ success: true, challan });
    } catch (error) { next(error); }
  },
);

router.post('/finishing',
  requirePermission('factory.finishing.manage'),
  stripUnknown(['po_id', 'po_item_id', 'received_quantity', 'passed_quantity', 'rejected_quantity', 'checkpoints']),
  body('po_id').isMongoId(),
  body('po_item_id').isMongoId(),
  body('received_quantity').isInt({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const record = await receiveFinishing({ ...req.body, actorId: req.user._id });
      res.status(201).json({ success: true, record });
    } catch (error) { next(error); }
  },
);

router.post('/qc',
  requirePermission('factory.quality.manage'),
  stripUnknown(['po_id', 'po_item_id', 'decision', 'quantity', 'defects', 'rework_quantity', 'inspection_date']),
  body('po_id').isMongoId(),
  body('po_item_id').isMongoId(),
  body('decision').isIn(['PASS', 'REJECT', 'REWORK']),
  body('quantity').isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const record = await recordQC({ ...req.body, actorId: req.user._id });
      res.status(201).json({ success: true, record });
    } catch (error) { next(error); }
  },
);

router.post('/packing/cartons',
  requirePermission('factory.packing.manage'),
  stripUnknown(['po_id', 'po_item_id', 'quantity', 'carton_number']),
  body('po_id').isMongoId(),
  body('po_item_id').isMongoId(),
  body('quantity').isInt({ min: 1 }),
  body('carton_number').isString().trim().isLength({ min: 1, max: 64 }),
  validate,
  async (req, res, next) => {
    try {
      const carton = await packCarton({
        poId: req.body.po_id,
        poItemId: req.body.po_item_id,
        quantity: req.body.quantity,
        cartonNumber: req.body.carton_number,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.status(201).json({ success: true, carton });
    } catch (error) { next(error); }
  },
);

router.post('/dispatch',
  requirePermission('factory.dispatch.manage'),
  stripUnknown(['po_id', 'dispatch_type', 'dispatch_date', 'carton_ids', 'invoice_no', 'eway_bill_no', 'transporter', 'lr_no', 'vehicle_no']),
  body('po_id').isMongoId(),
  body('dispatch_type').optional().isIn(['BUYER', 'WAREHOUSE_TRANSFER']),
  body('dispatch_date').isISO8601(),
  body('carton_ids').isArray({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const dispatch = await createDispatch({
        poId: req.body.po_id,
        dispatchType: req.body.dispatch_type,
        dispatchDate: req.body.dispatch_date,
        cartonIds: req.body.carton_ids,
        invoiceNo: req.body.invoice_no,
        ewayBillNo: req.body.eway_bill_no,
        transporter: req.body.transporter,
        lrNo: req.body.lr_no,
        vehicleNo: req.body.vehicle_no,
        actorId: req.user._id,
        idempotencyKey: req.header('Idempotency-Key'),
      });
      res.status(201).json({ success: true, dispatch });
    } catch (error) { next(error); }
  },
);

module.exports = router;
