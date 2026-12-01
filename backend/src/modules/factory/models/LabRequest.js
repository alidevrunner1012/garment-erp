const mongoose = require('mongoose');

const labRequestSchema = new mongoose.Schema({
  lot_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricLot', required: true, index: true },
  roll_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacFabricRoll', default: null, index: true },
  article_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FacArticle', required: true },
  lab_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sample_quantity_base: { type: Number, required: true, min: 0 },
  submission_date: { type: String, default: null },
  report_date: { type: String, default: null },
  report: {
    shrinkage_warp_percent: { type: Number, default: null },
    shrinkage_weft_percent: { type: Number, default: null },
    wash_fastness: { type: Number, default: null },
    rubbing_dry: { type: Number, default: null },
    rubbing_wet: { type: Number, default: null },
    perspiration: { type: Number, default: null },
    light: { type: Number, default: null },
    gsm_actual: { type: Number, default: null },
  },
  advisory: { type: String, enum: ['MEETS', 'DOES_NOT_MEET', 'INCOMPLETE', 'NOT_CONFIGURED'], default: 'NOT_CONFIGURED' },
  file_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  status: { type: String, enum: ['ARRIVED', 'INWARD_ENTERED', 'SAMPLE_REQUESTED', 'SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST'], default: 'ARRIVED', index: true },
  approval_history: [{
    status: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  }],
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_lab_requests', timestamps: true, optimisticConcurrency: true });

labRequestSchema.index({ lot_id: 1, createdAt: -1 });
module.exports = mongoose.model('FacLabRequest', labRequestSchema);
