const mongoose = require('mongoose');

const accessLogSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  username: { type: String, trim: true, default: '' },
  success: { type: Boolean, required: true },
  ip: { type: String, default: '' },
  user_agent: { type: String, default: '' },
  reason: { type: String, default: '' },
}, { collection: 'office_access_logs', timestamps: true });

const reconNoteSchema = new mongoose.Schema({
  key: { type: String, required: true, index: true },
  note: { type: String, required: true, maxlength: 2000 },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'rpt_recon_notes', timestamps: true });

const savedFilterSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  module: { type: String, required: true, trim: true },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'rpt_saved_filters', timestamps: true });

const snapshotSchema = new mongoose.Schema({
  date: { type: String, required: true },
  source: { type: String, required: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
}, { collection: 'rpt_daily_snapshots', timestamps: true });
snapshotSchema.index({ date: 1, source: 1 }, { unique: true });

module.exports = {
  OfficeAccessLog: mongoose.model('OfficeAccessLog', accessLogSchema),
  ReconNote: mongoose.model('RptReconNote', reconNoteSchema),
  SavedFilter: mongoose.model('RptSavedFilter', savedFilterSchema),
  DailySnapshot: mongoose.model('RptDailySnapshot', snapshotSchema),
};
