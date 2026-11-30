// Shared identity facade for the legacy users collection.
// Both Warehouse and Factory read this one collection; no portal owns the model.
module.exports = require('../../../models/User');
