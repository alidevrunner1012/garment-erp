const mongoose = require('mongoose');

const dispatchSchema = new mongoose.Schema({
  dispatch_no: { type: String, required: true, unique: true },
  challan_no: { type: String, default: null, maxlength: 16 },
  dispatch_type: { type: String, enum: ['BUYER', 'WAREHOUSE_TRANSFER'], required: true, index: true },
  buyer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyer', default: null },
  po_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacBuyerPO', required: true, index: true },
  status: { type: String, enum: ['DRAFT', 'LOADED', 'DISPATCHED', 'DELIVERED'], default: 'DRAFT', index: true },
  dispatch_date: { type: String, required: true },
  invoice_no: { type: String, default: '' },
  eway_bill_no: { type: String, default: '' },
  transporter: { type: String, default: '' },
  lr_no: { type: String, default: '' },
  vehicle_no: { type: String, default: '' },
  carton_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FacCarton' }],
  total_quantity: { type: Number, required: true, min: 0 },
  received_by: { type: String, default: '' },
  delivered_at: { type: String, default: null },
  pod_file_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_dispatches', timestamps: true, optimisticConcurrency: true });

dispatchSchema.index({ po_id: 1, status: 1 });
module.exports = mongoose.model('FacDispatch', dispatchSchema);
