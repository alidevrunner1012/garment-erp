const mongoose = require('mongoose');

module.exports = mongoose.model('Sequence', new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 },
}));
