const mongoose = require('mongoose');
const CuttingLay = require('../models/CuttingLay');
const CuttingBundle = require('../models/CuttingBundle');
const StageBalance = require('../models/StageBalance');
const StageLedger = require('../models/StageLedger');
const { reserveBlock } = require('../../shared/counters/allocate');
const { recordAudit } = require('../../shared/audit/auditService');

/**
 * Records a cutting lay and generates unique bundles atomically.
 */
const cutAndBundle = async ({ poId, poItemId, articleId, colour, size, quantity, layers, ratio, rollIds, fabricUsedBase, endBitsBase, returnedBase, bundleSize = 20, actorId, idempotencyKey }) => {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Object.assign(new Error('Cut quantity must be positive'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [lay] = await CuttingLay.create([{
      lay_no: `LAY-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
      po_id: poId,
      po_item_id: poItemId,
      roll_ids: rollIds || [],
      layers,
      ratio,
      fabric_used_base: fabricUsedBase || 0,
      end_bits_base: endBitsBase || 0,
      returned_base: returnedBase || 0,
      created_by: actorId,
    }], { session });
    const block = await reserveBlock({ key: 'BUNDLE', count: Math.ceil(quantity / bundleSize), session });
    const bundles = [];
    let remaining = quantity;
    for (let index = block.start; remaining > 0; index++) {
      const bundleQty = Math.min(bundleSize, remaining);
      bundles.push({
        bundle_number: `BND-${String(index).padStart(8, '0')}`,
        po_id: poId,
        po_item_id: poItemId,
        article_id: articleId,
        colour,
        size,
        quantity: bundleQty,
        roll_ids: rollIds || [],
        created_by: actorId,
      });
      remaining -= bundleQty;
    }
    await CuttingBundle.insertMany(bundles, { session });
    const balance = await StageBalance.findOne({ po_item_id: poItemId }).session(session);
    if (!balance) throw Object.assign(new Error('Stage balance not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const limit = balance.ordered + Math.floor(balance.ordered * 3 / 100);
    if (balance.cut_ok + quantity > limit) throw Object.assign(new Error('Cut quantity exceeds PO over-cut tolerance'), { statusCode: 409, code: 'QTY_EXCEEDS_ELIGIBLE' });
    const updated = await StageBalance.findOneAndUpdate(
      { _id: balance._id, cut_ok: { $lte: limit - quantity } },
      { $inc: { cut_ok: quantity } },
      { new: true, session },
    );
    if (!updated) throw Object.assign(new Error('Cut quantity changed concurrently'), { statusCode: 409, code: 'CONFLICT' });
    await StageLedger.create([{
      po_item_id: poItemId,
      po_id: poId,
      stage: 'CUT_OK',
      quantity,
      bundle_id: bundles[0]?._id || null,
      reason: 'Cutting and bundle generation',
      idempotency_key: idempotencyKey || null,
      created_by: actorId,
    }], { session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'STAGE_CUT_OK', entity: 'FacStageBalance', entityId: balance._id, qtyDelta: quantity, reason: 'Cutting and bundle generation', session });
    await session.commitTransaction();
    return { lay, bundles };
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

module.exports = { cutAndBundle };
