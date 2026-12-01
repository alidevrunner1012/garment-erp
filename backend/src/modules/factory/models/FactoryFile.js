const mongoose = require('mongoose');

const factoryFileSchema = new mongoose.Schema({
  original_name: { type: String, required: true, trim: true },
  mime_type: { type: String, required: true, enum: ['application/pdf'] },
  size_bytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true },
  storage_key: { type: String, required: true, unique: true },
  purpose: { type: String, required: true, enum: ['lab_report'] },
  entity_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  uploaded_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { collection: 'fac_files', timestamps: true, immutable: true });

module.exports = mongoose.model('FacFile', factoryFileSchema);
