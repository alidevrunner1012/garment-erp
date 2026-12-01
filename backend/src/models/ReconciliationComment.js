const mongoose = require('mongoose');

const reconciliationCommentSchema = new mongoose.Schema({
  reconciliation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reconciliation', required: true, index: true },
  item_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ReconciliationItem', default: null, index: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  created_at: { type: Date, default: Date.now },
});

module.exports = mongoose.model('ReconciliationComment', reconciliationCommentSchema);
