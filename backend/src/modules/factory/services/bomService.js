const mongoose = require('mongoose');
const BOM = require('../models/BOM');
const BuyerPO = require('../models/BuyerPO');

/**
 * Calculates gross/net requirements for a PO using the latest article BOM.
 */
const calculateRequirements = async ({ poId, approvedStock = {}, openSupplierPos = {} }) => {
  const po = await BuyerPO.findById(poId).lean();
  if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const fabric = new Map();
  const accessories = new Map();
  for (const line of po.lines) {
    const bom = await BOM.findOne({ article_id: line.article_id, is_deleted: false }).sort({ version: -1 }).lean();
    if (!bom) continue;
    for (const fabricEntry of bom.fabric_consumption || []) {
      const key = String(fabricEntry.fabric_quality_id);
      let quantityBase = 0;
      for (const sizeEntry of fabricEntry.consumption_by_size || []) {
        const ordered = line.matrix
          .filter((matrix) => matrix.size === sizeEntry.size)
          .reduce((sum, matrix) => sum + matrix.quantity, 0);
        quantityBase += ordered * sizeEntry.quantity_base;
      }
      const gross = quantityBase * (1 + (fabricEntry.wastage_percent || 0) / 100);
      fabric.set(key, (fabric.get(key) || 0) + Math.ceil(gross));
    }
    for (const accessory of bom.accessories || []) {
      const key = String(accessory.accessory_item_id);
      accessories.set(key, (accessories.get(key) || 0) + line.ordered_quantity * accessory.quantity_per_piece_base);
    }
  }
  const shortfalls = [];
  for (const [itemId, required] of [...fabric, ...[]]) {
    const available = (approvedStock[itemId] || 0) + (openSupplierPos[itemId] || 0);
    if (available < required) shortfalls.push({ item_id: itemId, type: 'fabric', required, available, shortfall: required - available });
  }
  for (const [itemId, required] of accessories) {
    const available = (approvedStock[itemId] || 0) + (openSupplierPos[itemId] || 0);
    if (available < required) shortfalls.push({ item_id: itemId, type: 'accessory', required, available, shortfall: required - available });
  }
  return {
    fabric: Object.fromEntries(fabric),
    accessories: Object.fromEntries(accessories),
    shortfalls,
  };
};

module.exports = { calculateRequirements };
