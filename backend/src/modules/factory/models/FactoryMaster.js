const mongoose = require('mongoose');

const factoryMasterSchema = new mongoose.Schema({
  kind: { type: String, required: true, index: true },
  code: { type: String, required: true, trim: true, uppercase: true },
  name: { type: String, trim: true, default: '' },
  config: { type: mongoose.Schema.Types.Mixed, default: {} },
  is_deleted: { type: Boolean, default: false, index: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { collection: 'fac_masters', timestamps: true, optimisticConcurrency: true });

factoryMasterSchema.index({ kind: 1, code: 1 }, { unique: true });
module.exports = mongoose.model('FacFactoryMaster', factoryMasterSchema);
