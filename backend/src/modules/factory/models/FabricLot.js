const mongoose = require('mongoose');

const fabricLotSchema = new mongoose.Schema({
  lot_no: { type: String, required: true, unique: true, trim: true },
  supplier_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFactoryMaster', required: true, index: true },
  fabric_quality_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFactoryMaster', required: true, index: true },
  lab_status: { type: String, enum: ['ARRIVED', 'INWARD_ENTERED', 'SAMPLE_REQUESTED', 'SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST'], default: 'ARRIVED', index: true },
  bulk_released: { type: Boolean, default: false, index: true },
  balance_base: { type: Number, default: 0, min: 0 },
  is_deleted: { type: Boolean, default: false },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_fabric_lots', timestamps: true, optimisticConcurrency: true });

module.exports = mongoose.model('FacFabricLot', fabricLotSchema);
