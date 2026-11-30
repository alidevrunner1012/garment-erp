const router = require('express').Router();
const { body, param } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { validate, stripUnknown } = require('../../shared/validate');
const { SupplierBill, Invoice, CreditDebitNote, PaymentReceipt, CostSnapshot } = require('../models/Accounting');
const { postSupplierBill, postBuyerInvoice, postPaymentOrReceipt, createCostSnapshot } = require('../services/accountingService');

router.use(protect, requirePortal('factory'));

router.post('/supplier-bills',
  requirePermission('factory.accounts.manage'),
  stripUnknown(['bill_no', 'supplier_id', 'po_id', 'inward_id', 'received_quantity_base', 'billed_quantity_base', 'rate_per_unit_paise', 'tax_paise', 'due_date']),
  body('bill_no').isString().trim().isLength({ min: 1, max: 32 }),
  body('supplier_id').isMongoId(),
  body('received_quantity_base').isInt({ min: 0 }),
  body('billed_quantity_base').isInt({ min: 0 }),
  body('rate_per_unit_paise').isInt({ min: 0 }),
  body('tax_paise').isInt({ min: 0 }),
  body('due_date').isISO8601(),
  validate,
  async (req, res, next) => {
    try {
      const bill = await postSupplierBill({ ...req.body, supplierId: req.body.supplier_id, receivedQuantityBase: req.body.received_quantity_base, billedQuantityBase: req.body.billed_quantity_base, ratePerUnitPaise: req.body.rate_per_unit_paise, taxPaise: req.body.tax_paise, actorId: req.user._id });
      res.status(201).json({ success: true, bill });
    } catch (error) { next(error); }
  },
);

router.get('/supplier-bills', requirePermission('factory.accounts.manage'), async (req, res, next) => {
  try { res.json({ success: true, bills: await SupplierBill.find().sort({ createdAt: -1 }).limit(100).lean() }); } catch (error) { next(error); }
});

router.post('/invoices',
  requirePermission('factory.accounts.manage'),
  stripUnknown(['dispatch_id', 'po_id', 'buyer_id', 'place_of_supply', 'hsn_splits', 'due_date']),
  body('dispatch_id').isMongoId(),
  body('po_id').isMongoId(),
  body('buyer_id').isMongoId(),
  body('place_of_supply').isString().trim().notEmpty(),
  body('hsn_splits').isArray({ min: 1 }),
  body('due_date').isISO8601(),
  validate,
  async (req, res, next) => {
    try {
      const invoice = await postBuyerInvoice({ dispatchId: req.body.dispatch_id, poId: req.body.po_id, buyerId: req.body.buyer_id, placeOfSupply: req.body.place_of_supply, hsnSplits: req.body.hsn_splits, dueDate: req.body.due_date, actorId: req.user._id });
      res.status(201).json({ success: true, invoice });
    } catch (error) { next(error); }
  },
);

router.get('/invoices', requirePermission('factory.accounts.manage'), async (req, res, next) => {
  try { res.json({ success: true, invoices: await Invoice.find().sort({ createdAt: -1 }).limit(100).lean() }); } catch (error) { next(error); }
});

router.post('/payments',
  requirePermission('factory.accounts.manage'),
  stripUnknown(['type', 'party_id', 'mode', 'reference', 'date', 'amount_paise', 'allocations']),
  body('type').isIn(['PAYMENT', 'RECEIPT']),
  body('party_id').isMongoId(),
  body('mode').isIn(['CASH', 'BANK', 'UPI', 'CHEQUE', 'OTHER']),
  body('date').isISO8601(),
  body('amount_paise').isInt({ min: 1 }),
  body('allocations').isArray({ min: 1 }),
  validate,
  async (req, res, next) => {
    try {
      const entry = await postPaymentOrReceipt({ type: req.body.type, partyId: req.body.party_id, mode: req.body.mode, reference: req.body.reference, date: req.body.date, amountPaise: req.body.amount_paise, allocations: req.body.allocations, actorId: req.user._id });
      res.status(201).json({ success: true, entry });
    } catch (error) { next(error); }
  },
);

router.get('/payments', requirePermission('factory.accounts.manage'), async (req, res, next) => {
  try { res.json({ success: true, entries: await PaymentReceipt.find().sort({ createdAt: -1 }).limit(100).lean() }); } catch (error) { next(error); }
});

router.post('/costs',
  requirePermission('factory.accounts.manage'),
  stripUnknown(['po_id', 'article_id', 'fabric_paise', 'accessories_paise', 'stitching_paise', 'overhead_paise', 'po_rate_paise', 'bom_variance_paise']),
  body('po_id').isMongoId(),
  body('article_id').isMongoId(),
  body('fabric_paise').isInt({ min: 0 }),
  body('accessories_paise').isInt({ min: 0 }),
  body('stitching_paise').isInt({ min: 0 }),
  body('overhead_paise').isInt({ min: 0 }),
  body('po_rate_paise').isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const snapshot = await createCostSnapshot({ poId: req.body.po_id, articleId: req.body.article_id, fabricPaise: req.body.fabric_paise, accessoriesPaise: req.body.accessories_paise, stitchingPaise: req.body.stitching_paise, overheadPaise: req.body.overhead_paise, poRatePaise: req.body.po_rate_paise, bomVariancePaise: req.body.bom_variance_paise || 0, actorId: req.user._id });
      res.status(201).json({ success: true, snapshot });
    } catch (error) { next(error); }
  },
);

router.post('/credit-debit-notes',
  requirePermission('factory.accounts.manage'),
  stripUnknown(['note_no', 'type', 'reference_type', 'reference_id', 'amount_paise', 'reason']),
  body('note_no').isString().trim().isLength({ min: 1, max: 16 }),
  body('type').isIn(['CREDIT', 'DEBIT']),
  body('reference_type').isIn(['SUPPLIER_BILL', 'INVOICE']),
  body('reference_id').isMongoId(),
  body('amount_paise').isInt({ min: 1 }),
  body('reason').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const note = await CreditDebitNote.create({ ...req.body, created_by: req.user._id });
      res.status(201).json({ success: true, note });
    } catch (error) { next(error); }
  },
);

router.get('/costs/:poId',
  param('poId').isMongoId(),
  validate,
  async (req, res, next) => {
    try { res.json({ success: true, snapshots: await CostSnapshot.find({ po_id: req.params.poId }).lean() }); } catch (error) { next(error); }
  },
);

module.exports = router;
