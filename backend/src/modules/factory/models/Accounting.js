const mongoose = require('mongoose');

const base = {
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
};

const supplierBillSchema = new mongoose.Schema({
  bill_no: { type: String, required: true, unique: true, maxlength: 32 },
  supplier_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', default: null, index: true },
  inward_id: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  received_quantity_base: { type: Number, required: true, min: 0 },
  billed_quantity_base: { type: Number, required: true, min: 0 },
  rate_per_unit_paise: { type: Number, required: true, min: 0 },
  subtotal_paise: { type: Number, required: true, min: 0 },
  tax_paise: { type: Number, required: true, min: 0 },
  total_paise: { type: Number, required: true, min: 0 },
  paid_paise: { type: Number, default: 0, min: 0 },
  outstanding_paise: { type: Number, required: true, min: 0 },
  due_date: { type: String, required: true },
  status: { type: String, enum: ['DRAFT', 'POSTED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'], default: 'DRAFT', index: true },
  ...base,
}, { collection: 'fac_supplier_bills', timestamps: true, optimisticConcurrency: true });

const invoiceSchema = new mongoose.Schema({
  invoice_no: { type: String, required: true, unique: true, maxlength: 16 },
  dispatch_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacDispatch', required: true, index: true },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  buyer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyer', required: true, index: true },
  place_of_supply: { type: String, required: true },
  hsn_splits: [{
    hsn: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
    rate_per_piece_paise: { type: Number, required: true, min: 0 },
    taxable_paise: { type: Number, required: true, min: 0 },
    gst_paise: { type: Number, required: true, min: 0 },
  }],
  subtotal_paise: { type: Number, required: true, min: 0 },
  gst_paise: { type: Number, required: true, min: 0 },
  total_paise: { type: Number, required: true, min: 0 },
  paid_paise: { type: Number, default: 0, min: 0 },
  outstanding_paise: { type: Number, required: true, min: 0 },
  due_date: { type: String, required: true },
  status: { type: String, enum: ['POSTED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'], default: 'POSTED', immutable: true, index: true },
  ...base,
}, { collection: 'fac_invoices', timestamps: true, immutable: true });

const creditDebitSchema = new mongoose.Schema({
  note_no: { type: String, required: true, unique: true, maxlength: 16 },
  type: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
  reference_type: { type: String, enum: ['SUPPLIER_BILL', 'INVOICE'], required: true },
  reference_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amount_paise: { type: Number, required: true, min: 1 },
  reason: { type: String, required: true, maxlength: 2000 },
  posted: { type: Boolean, default: true, immutable: true },
  ...base,
}, { collection: 'fac_credit_debit_notes', timestamps: true, immutable: true });

const paymentSchema = new mongoose.Schema({
  type: { type: String, enum: ['PAYMENT', 'RECEIPT'], required: true, index: true },
  party_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  mode: { type: String, enum: ['CASH', 'BANK', 'UPI', 'CHEQUE', 'OTHER'], required: true },
  reference: { type: String, trim: true, maxlength: 100, default: '' },
  date: { type: String, required: true },
  amount_paise: { type: Number, required: true, min: 1 },
  allocations: [{
    document_type: { type: String, enum: ['SUPPLIER_BILL', 'INVOICE'], required: true },
    document_id: { type: mongoose.Schema.Types.ObjectId, required: true },
    amount_paise: { type: Number, required: true, min: 1 },
  }],
  posted: { type: Boolean, default: true, immutable: true },
  ...base,
}, { collection: 'fac_payments_receipts', timestamps: true, immutable: true });

const costSnapshotSchema = new mongoose.Schema({
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true, index: true },
  components: {
    fabric_paise: { type: Number, required: true, min: 0 },
    accessories_paise: { type: Number, required: true, min: 0 },
    stitching_paise: { type: Number, required: true, min: 0 },
    overhead_paise: { type: Number, required: true, min: 0 },
  },
  total_cost_paise: { type: Number, required: true, min: 0 },
  po_rate_paise: { type: Number, required: true, min: 0 },
  margin_paise: { type: Number, required: true },
  bom_variance_paise: { type: Number, required: true },
  frozen: { type: Boolean, default: false, immutable: true },
  ...base,
}, { collection: 'fac_cost_snapshots', timestamps: true, immutable: true });

module.exports = {
  SupplierBill: mongoose.model('FacSupplierBill', supplierBillSchema),
  Invoice: mongoose.model('FacInvoice', invoiceSchema),
  CreditDebitNote: mongoose.model('FacCreditDebitNote', creditDebitSchema),
  PaymentReceipt: mongoose.model('FacPaymentReceipt', paymentSchema),
  CostSnapshot: mongoose.model('FacCostSnapshot', costSnapshotSchema),
};
