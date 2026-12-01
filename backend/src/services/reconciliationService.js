const mongoose = require('mongoose');
const Reconciliation = require('../models/Reconciliation');
const ReconciliationItem = require('../models/ReconciliationItem');
const ReconciliationScan = require('../models/ReconciliationScan');
const ReconciliationComment = require('../models/ReconciliationComment');
const ReconciliationScopeLock = require('../models/ReconciliationScopeLock');
const StockLedger = require('../models/StockLedger');
const Sequence = require('../models/Sequence');
const Variant = require('../models/Variant');
const Product = require('../models/Product');
const Rack = require('../models/Rack');
const OrderItem = require('../models/OrderItem');
const PickLog = require('../models/PickLog');
const Shortage = require('../models/Shortage');

const ACTIVE_STATUSES = ['draft', 'in_progress', 'paused', 'under_review'];
const REASONS = ['Suspected theft/loss', 'Damaged', 'Miscount/data entry error', 'Misplaced - found elsewhere', 'Supplier/inbound error', 'Sample/giveaway', 'Other'];
const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const getScopeQuery = (type, scope = {}) => {
  const query = { active: true };
  if (type === 'rack') {
    if (!scope.rack_id) throw error('A rack is required for rack scope');
    query.rack_id = scope.rack_id;
  } else if (type === 'zone') {
    if (!scope.zone) throw error('A zone is required for zone scope');
    return { ...query, rack_id: { $in: [] } };
  } else if (type === 'custom') {
    if (!Array.isArray(scope.variant_ids) || !scope.variant_ids.length) throw error('Select at least one SKU for custom scope');
    query._id = { $in: scope.variant_ids };
  }
  return query;
};

const makeProductFilter = (type, scope = {}) => {
  const filter = {};
  if (type === 'category' && scope.category) filter.category = scope.category;
  if (type === 'brand' && scope.brand) filter.brand = scope.brand;
  if (type === 'category' && !scope.category) throw error('A category is required for category scope');
  if (type === 'brand' && !scope.brand) throw error('A brand is required for brand scope');
  return filter;
};

const createReconciliation = async ({ type, scope = {}, blind_count = false, freeze_picking = false, notes = '', startedBy }) => {
  const variantQuery = getScopeQuery(type, scope);
  const productFilter = makeProductFilter(type, scope);
  const snapshotTime = new Date();
  if (type === 'zone') {
    const racks = await Rack.find({ zone: scope.zone, active: true }).select('_id').lean();
    variantQuery.rack_id = { $in: racks.map((rack) => rack._id) };
  }
  if (Object.keys(productFilter).length) {
    const products = await Product.find(productFilter).select('_id').lean();
    variantQuery.product_id = { $in: products.map((product) => product._id) };
  }
  const variants = await Variant.find(variantQuery).select('_id product_id rack_id stock stock_revision reserved_stock').lean();
  if (!variants.length) throw error('The selected scope contains no active SKUs');

  const activeAudits = await Reconciliation.find({ status: { $in: ACTIVE_STATUSES } }).select('_id').lean();
  const overlapping = await ReconciliationItem.exists({
    reconciliation_id: { $in: activeAudits.map((audit) => audit._id) },
    variant_id: { $in: variants.map((variant) => variant._id) },
  });
  if (overlapping) throw error('This scope overlaps an active reconciliation');

  const pendingOrderItems = await OrderItem.find({
    variant_id: { $in: variants.map((variant) => variant._id) },
  }).populate({ path: 'order_id', match: { status: { $in: ['pending', 'picking'] } }, select: 'order_number status' }).select('order_id').lean();
  const affectedOrders = [...new Set(pendingOrderItems.filter((item) => item.order_id).map((item) => String(item.order_id._id)))];

  const date = snapshotTime;
  const yymmdd = date.toISOString().slice(2, 10).replace(/-/g, '');
  const seq = await Sequence.findOneAndUpdate(
    { _id: `reconciliation-${yymmdd}` },
    { $inc: { value: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [audit] = await Reconciliation.create([{
      audit_number: `REC-${yymmdd}-${String(seq.value).padStart(3, '0')}`,
      type,
      scope,
      status: 'in_progress',
      blind_count,
      freeze_picking,
      started_by: startedBy,
      started_at: date,
      notes,
      summary: { sku_count: variants.length },
    }], { session });
    const rows = variants.map((variant) => ({
      reconciliation_id: audit._id,
      variant_id: variant._id,
      product_id: variant.product_id,
      rack_id: variant.rack_id,
      snapshot_stock: variant.stock,
      snapshot_revision: variant.stock_revision || 0,
      snapshot_reserved: variant.reserved_stock,
      expected_qty: variant.stock,
    }));
    for (let offset = 0; offset < rows.length; offset += 1000) {
      const chunk = rows.slice(offset, offset + 1000);
      await ReconciliationScopeLock.insertMany(chunk.map((item) => ({
        variant_id: item.variant_id,
        reconciliation_id: audit._id,
      })), { ordered: true, session });
      await ReconciliationItem.insertMany(chunk, { ordered: true, session });
    }
    await session.commitTransaction();
    return { audit, pending_order_count: affectedOrders.length };
  } catch (err) {
    await session.abortTransaction();
    if (err.code === 11000) throw error('This scope overlaps an active reconciliation', 409);
    if (err.code === 112 || err.code === 251 || err.hasErrorLabel?.('TransientTransactionError')) {
      const activeAuditIds = await Reconciliation.find({ status: { $in: ACTIVE_STATUSES } }).distinct('_id');
      const overlappingAudit = await ReconciliationItem.exists({
        reconciliation_id: { $in: activeAuditIds },
        variant_id: { $in: variants.map((variant) => variant._id) },
      });
      if (overlappingAudit) throw error('This scope overlaps an active reconciliation', 409);
    }
    throw err;
  } finally { await session.endSession(); }
};

const cancelReconciliation = async (auditId) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const audit = await Reconciliation.findOneAndUpdate(
      { _id: auditId, status: { $in: ['draft', 'in_progress', 'paused', 'under_review'] } },
      { $set: { status: 'cancelled' } },
      { new: true, session },
    );
    if (!audit) throw error('Audit cannot be cancelled', 409);
    await ReconciliationScopeLock.deleteMany({ reconciliation_id: auditId }, { session });
    await session.commitTransaction();
    return audit;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally { await session.endSession(); }
};

const appendScan = async ({ auditId, scan, userId, rackCode = '' }) => {
  const audit = await Reconciliation.findById(auditId).select('status').lean();
  if (!audit) throw error('Reconciliation not found', 404);
  if (audit.status !== 'in_progress') throw error('Scanning is available only while the audit is in progress');
  const barcode = String(scan.barcode || '').trim();
  if (!barcode) throw error('Barcode is required');
  const rack = await Rack.findOne({ rack_code: barcode.toUpperCase(), active: true }).select('rack_code').lean();
  if (rack) return { rack_context: rack.rack_code, barcode };
  const variant = await Variant.findOne({ barcode, active: true })
    .select('_id product_id rack_id color size barcode stock_revision')
    .populate('product_id', 'style_code style_name brand category')
    .populate('rack_id', 'rack_code zone')
    .lean();
  const item = variant ? await ReconciliationItem.findOne({
    reconciliation_id: auditId,
    variant_id: variant._id,
  }).select('_id round rack_id snapshot_stock snapshot_revision').lean() : null;
  const row = {
    reconciliation_id: auditId,
    variant_id: variant?._id || null,
    barcode,
    qty: Number(scan.qty ?? 1),
    stock_revision: variant?.stock_revision || 0,
    round: item?.round || 1,
    rack_code_context: rackCode || '',
    scan_id: scan.scan_id,
    source: scan.source || 'scanner',
    scanned_by: userId,
  };
  if (!item) {
    try {
      await ReconciliationScan.create(row);
    } catch (err) {
      if (err.code === 11000) return { duplicate: true, barcode };
      throw err;
    }
    return variant
      ? { out_of_scope: true, barcode, scan_id: scan.scan_id, variant }
      : { unknown: true, barcode, scan_id: scan.scan_id };
  }
  const movement = await StockLedger.aggregate([
    {
      $match: {
        variant_id: variant._id,
        revision: { $gt: item.snapshot_revision, $lte: variant.stock_revision || 0 },
      },
    },
    { $group: { _id: null, qty: { $sum: '$qty_change' } } },
  ]);
  const expectedQty = item.snapshot_stock + (movement[0]?.qty || 0);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    await ReconciliationScan.create([row], { session });
    const counted = await ReconciliationItem.findOneAndUpdate(
      { _id: item._id, reconciliation_id: auditId, round: item.round },
      { $inc: { counted_qty: row.qty }, $set: { scanned: true } },
      { new: true, select: 'counted_qty round', session },
    );
    if (!counted) throw error('Audit item changed while recording the scan; retry with the same scan id', 409);
    if (rackCode && item.rack_id && variant.rack_id && variant.rack_id.rack_code !== rackCode) {
      await ReconciliationItem.updateOne({ _id: item._id }, { $addToSet: { flags: 'MISPLACED' } }, { session });
    }
    await session.commitTransaction();
    return {
      barcode,
      variant_id: variant._id,
      item_id: item._id,
      counted_qty: counted.counted_qty,
      expected_qty: expectedQty,
      round: counted.round,
      scan_id: scan.scan_id,
      variant,
    };
  } catch (err) {
    await session.abortTransaction();
    if (err.code === 11000) return { duplicate: true, barcode };
    throw err;
  } finally { await session.endSession(); }
};

const submitScans = async ({ auditId, scans, userId }) => {
  if (!Array.isArray(scans) || !scans.length) throw error('At least one scan is required');
  if (scans.length > 200) throw error('A scan batch cannot exceed 200 entries');
  const results = [];
  let rackCode = scans[0]?.rack_code_context || '';
  for (const scan of scans) {
    const result = await appendScan({ auditId, scan, userId, rackCode: scan.rack_code_context || rackCode });
    if (result.rack_context) rackCode = result.rack_context;
    results.push(result);
  }
  return { results, rack_context: rackCode };
};

const undoLastScan = async ({ auditId, userId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const audit = await Reconciliation.findById(auditId).select('status').session(session).lean();
    if (!audit || audit.status !== 'in_progress') throw error('Audit is not open for scanning');
    const scan = await ReconciliationScan.findOneAndUpdate(
      { reconciliation_id: auditId, voided: false },
      { $set: { voided: true, voided_by: userId, voided_at: new Date() } },
      { sort: { scanned_at: -1, _id: -1 }, new: true, session },
    );
    if (!scan) throw error('There is no scan to undo', 404);
    if (scan.variant_id) {
      const itemExists = await ReconciliationItem.exists({
        reconciliation_id: auditId,
        variant_id: scan.variant_id,
        round: scan.round,
      }).session(session);
      if (itemExists) {
        const filter = { reconciliation_id: auditId, variant_id: scan.variant_id, round: scan.round };
        const update = scan.source === 'manual'
          ? { $set: { counted_qty: scan.count_before ?? 0 } }
          : { $inc: { counted_qty: -scan.qty } };
        if (scan.source !== 'manual') filter.counted_qty = { $gte: scan.qty };
        else filter.counted_qty = scan.count_after;
        const updated = await ReconciliationItem.findOneAndUpdate(filter, update, { new: true, session });
        if (!updated) throw error('This scan can no longer be undone because its count has changed', 409);
        if (!await ReconciliationScan.exists({
          reconciliation_id: auditId,
          variant_id: scan.variant_id,
          round: scan.round,
          voided: false,
        }).session(session)) {
          await ReconciliationItem.updateOne({ _id: updated._id }, { $set: { scanned: false } }, { session });
        }
      }
    }
    await session.commitTransaction();
    return { scan };
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally { await session.endSession(); }
};

const setManualCount = async ({ auditId, itemId, qty, userId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const audit = await Reconciliation.findById(auditId).select('status').session(session).lean();
    if (!audit || audit.status !== 'in_progress') throw error('Audit is not open for counting');
    const item = await ReconciliationItem.findOne({ _id: itemId, reconciliation_id: auditId }).session(session);
    if (!item) throw error('Audit item not found', 404);
    const countBefore = item.counted_qty;
    item.counted_qty = qty;
    item.scanned = true;
    await item.save({ session });
    const variant = await Variant.findById(item.variant_id).select('barcode stock_revision').session(session).lean();
    if (!variant) throw error('Variant not found', 404);
    await ReconciliationScan.create([{
      reconciliation_id: auditId,
      variant_id: item.variant_id,
      barcode: variant.barcode,
      qty,
      stock_revision: variant.stock_revision || 0,
      count_before: countBefore,
      count_after: qty,
      round: item.round,
      scan_id: `manual-${new mongoose.Types.ObjectId()}`,
      source: 'manual',
      scanned_by: userId,
    }], { session });
    await session.commitTransaction();
    return item;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally { await session.endSession(); }
};

const summarizeAudit = async (audit) => {
  const items = await ReconciliationItem.find({ reconciliation_id: audit._id }).select('expected_qty counted_qty variance_qty variance_value status severity scanned').lean();
  const unknown = await ReconciliationScan.countDocuments({ reconciliation_id: audit._id, variant_id: null, voided: false });
  const summary = items.reduce((sum, item) => {
    sum.expected_units += item.expected_qty;
    sum.counted_units += item.counted_qty;
    sum.variance_units += item.variance_qty;
    sum.variance_value += item.variance_value;
    if (item.scanned) sum.counted_skus += 1;
    if (item.status === 'matched') sum.matched_skus += 1;
    if (item.status === 'short') sum.short_skus += 1;
    if (item.status === 'short' || item.status === 'not_counted') sum.loss_value += Math.abs(Math.min(0, item.variance_value));
    if (item.status === 'excess') sum.excess_skus += 1;
    if (item.status === 'not_counted') sum.not_counted += 1;
    if (item.severity === 'critical') sum.critical_variances += 1;
    return sum;
  }, { sku_count: items.length, counted_skus: 0, expected_units: 0, counted_units: 0, matched_skus: 0, short_skus: 0, excess_skus: 0, not_counted: 0, unknown_barcodes: unknown, variance_units: 0, variance_value: 0, loss_value: 0, critical_variances: 0 });
  summary.accuracy = summary.sku_count ? summary.matched_skus / summary.sku_count * 100 : 0;
  audit.summary = summary;
  return audit.save();
};

const submitForReview = async (auditId) => {
  const audit = await Reconciliation.findById(auditId);
  if (!audit) throw error('Reconciliation not found', 404);
  if (!['in_progress', 'paused'].includes(audit.status)) throw error('Audit cannot be submitted from its current status');
  const submittedAt = new Date();
  audit.submitted_at = submittedAt;
  const items = await ReconciliationItem.find({ reconciliation_id: auditId });
  const variantIds = items.map((item) => item.variant_id);
  const [scanTimes, ledger, products, completedAudits, currentVariants] = await Promise.all([
    ReconciliationScan.aggregate([
      { $match: { reconciliation_id: audit._id, voided: false } },
      { $sort: { scanned_at: -1, _id: -1 } },
      { $group: { _id: { variant_id: '$variant_id', round: '$round' }, scanned_at: { $first: '$scanned_at' }, stock_revision: { $first: '$stock_revision' } } },
    ]),
    StockLedger.find({
      variant_id: { $in: variantIds },
      created_at: { $gte: audit.started_at, $lte: submittedAt },
    }).select('variant_id qty_change revision created_at').lean(),
    Product.find({ _id: { $in: items.map((item) => item.product_id) } }).select('mrp cost_price').lean(),
    Reconciliation.find({ status: 'completed' }).select('_id').lean(),
    Variant.find({ _id: { $in: variantIds } }).select('_id stock_revision').lean(),
  ]);
  const scanRevisionMap = new Map(scanTimes.map((entry) => [`${entry._id.variant_id}:${entry._id.round}`, entry.stock_revision || 0]));
  const currentRevisionMap = new Map(currentVariants.map((variant) => [String(variant._id), variant.stock_revision || 0]));
  const ledgerMap = new Map();
  for (const movement of ledger) {
    const key = String(movement.variant_id);
    if (!ledgerMap.has(key)) ledgerMap.set(key, []);
    ledgerMap.get(key).push(movement);
  }
  const productMap = new Map(products.map((product) => [String(product._id), product]));
  const [previousVariance, rackVariance] = await Promise.all([
    ReconciliationItem.aggregate([
      { $match: { variant_id: { $in: variantIds }, reconciliation_id: { $in: completedAudits.map((entry) => entry._id) }, status: { $in: ['short', 'excess'] } } },
      { $sort: { updatedAt: -1 } },
      { $group: { _id: '$variant_id', audits: { $push: '$reconciliation_id' } } },
      { $project: { recentAudits: { $slice: ['$audits', 3] } } },
    ]),
    completedAudits.length ? ReconciliationItem.aggregate([
      { $match: { rack_id: { $ne: null }, reconciliation_id: { $in: completedAudits.map((entry) => entry._id) }, status: { $in: ['short', 'excess'] }, updatedAt: { $gte: new Date(submittedAt.getTime() - 90 * 86400000) } } },
      { $group: { _id: '$rack_id', count: { $sum: 1 } } },
    ]) : [],
  ]);
  const repeatSet = new Set(previousVariance.filter((entry) => new Set(entry.recentAudits.map(String)).size >= 2).map((entry) => String(entry._id)));
  const hotspotSet = new Set(rackVariance.filter((entry) => entry.count >= 3).map((entry) => String(entry._id)));
  const toleranceQty = Number(process.env.RECON_TOLERANCE_QTY || 0);
  const tolerancePct = Number(process.env.RECON_TOLERANCE_PERCENT || 0);
  const bands = [
    ['critical', Number(process.env.RECON_SEVERITY_CRITICAL || 20000)],
    ['high', Number(process.env.RECON_SEVERITY_HIGH || 5000)],
    ['medium', Number(process.env.RECON_SEVERITY_MEDIUM || 1000)],
  ];
  const operations = items.map((item) => {
    const scanKey = `${item.variant_id}:${item.round}`;
    const hasScan = scanRevisionMap.has(scanKey);
    const throughRevision = hasScan ? scanRevisionMap.get(scanKey) : currentRevisionMap.get(String(item.variant_id)) || 0;
    const movementQty = (ledgerMap.get(String(item.variant_id)) || [])
      .filter((movement) => movement.revision > item.snapshot_revision && movement.revision <= throughRevision)
      .reduce((sum, movement) => sum + movement.qty_change, 0);
    const expected = item.snapshot_stock + movementQty;
    const variance = item.counted_qty - expected;
    const product = productMap.get(String(item.product_id));
    const varianceValue = variance * (product?.cost_price ?? product?.mrp ?? 0);
    const withinTolerance = Math.abs(variance) <= toleranceQty ||
      (expected > 0 && Math.abs(variance / expected) * 100 <= tolerancePct);
    const status = !hasScan ? 'not_counted' : withinTolerance ? 'matched' : variance < 0 ? 'short' : variance > 0 ? 'excess' : 'matched';
    const flags = new Set(item.flags || []);
    if (Math.abs(varianceValue) >= Number(process.env.RECON_HIGH_VALUE_FLAG || 5000)) flags.add('HIGH_VALUE');
    if (repeatSet.has(String(item.variant_id))) flags.add('REPEAT_VARIANCE');
    if (item.rack_id && hotspotSet.has(String(item.rack_id))) flags.add('RACK_HOTSPOT');
    return {
      updateOne: {
        filter: { _id: item._id, reconciliation_id: audit._id },
        update: { $set: { expected_qty: expected, variance_qty: variance, variance_value: varianceValue, status, severity: bands.find(([, threshold]) => Math.abs(varianceValue) >= threshold)?.[0] || 'low', flags: [...flags] } },
      },
    };
  });
  for (let offset = 0; offset < operations.length; offset += 1000) {
    await ReconciliationItem.bulkWrite(operations.slice(offset, offset + 1000), { ordered: true });
  }
  audit.status = 'under_review';
  await summarizeAudit(audit);
  return audit;
};

const recount = async ({ auditId, itemIds }) => {
  const audit = await Reconciliation.findById(auditId);
  if (!audit || audit.status !== 'under_review') throw error('Only an audit under review can be recounted');
  const query = { reconciliation_id: auditId };
  if (itemIds?.length) query._id = { $in: itemIds };
  else query.status = { $in: ['short', 'excess', 'not_counted'] };
  const items = await ReconciliationItem.find(query);
  if (!items.length) throw error('No eligible items selected for recount');
  for (const item of items) {
    item.round += 1;
    item.counted_qty = 0;
    item.scanned = false;
    item.expected_qty = item.snapshot_stock;
    item.variance_qty = 0;
    item.variance_value = 0;
    item.status = 'not_counted';
    await item.save();
  }
  audit.status = 'in_progress';
  audit.submitted_at = null;
  await audit.save();
  return { audit, recount_count: items.length };
};

const applyAdjustments = async ({ auditId, lines, userId }) => {
  if (!Array.isArray(lines)) throw error('Variance decisions must be an array');
  const audit = await Reconciliation.findById(auditId);
  if (!audit || audit.status !== 'under_review') throw error('Audit is not under review');
  const results = [];
  for (let offset = 0; offset < lines.length; offset += 200) {
    const chunk = lines.slice(offset, offset + 200);
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      for (const line of chunk) {
        if (!REASONS.includes(line.reason_code)) throw error('A valid reason code is required for every selected line');
        if (!['adjust', 'ignore'].includes(line.decision)) throw error('Each selected line must be adjusted or ignored');
        const item = await ReconciliationItem.findOne({
          _id: line.item_id,
          reconciliation_id: auditId,
          adjusted: false,
          status: { $in: ['short', 'excess', 'not_counted'] },
        }).session(session);
        if (!item) {
          results.push({ item_id: line.item_id, already_done: true });
          continue;
        }
        if (line.decision === 'adjust') {
          const before = await Variant.findById(item.variant_id).session(session);
          if (!before) throw error(`Variant ${item.variant_id} no longer exists`, 404);
          const after = await Variant.findOneAndUpdate({
            _id: item.variant_id,
            stock: { $gte: Math.max(0, -item.variance_qty) },
            $expr: { $gte: [{ $add: ['$stock', item.variance_qty] }, '$reserved_stock'] },
          }, { $inc: { stock: item.variance_qty, stock_revision: 1 } }, { new: true, session });
          if (!after) {
            const pending = await OrderItem.find({ variant_id: item.variant_id, status: { $in: ['pending', 'picking'] } })
              .populate('order_id', 'order_number status').session(session).lean();
            throw error(`Adjustment for ${item.variant_id} would reduce stock below reserved or zero. Resolve pending orders: ${pending.map((x) => x.order_id?.order_number).filter(Boolean).join(', ') || 'none'}`);
          }
          await StockLedger.create([{
            variant_id: item.variant_id,
            type: 'RECON_ADJUST',
            qty_change: item.variance_qty,
            stock_before: before.stock,
            stock_after: after.stock,
            revision: after.stock_revision,
            ref_type: 'Reconciliation',
            ref_id: audit._id,
            reason: `${line.reason_code}${line.remarks ? `: ${line.remarks}` : ''}`,
            user_id: userId,
          }], { session });
        }
        item.adjusted = true;
        item.adjustment_decision = line.decision;
        item.reason_code = line.reason_code;
        item.remarks = String(line.remarks || '');
        item.adjusted_by = userId;
        item.adjusted_at = new Date();
        await item.save({ session });
        results.push({ item_id: item._id, decision: line.decision });
      }
      await session.commitTransaction();
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  }
  audit.approved_by = userId;
  const remaining = await ReconciliationItem.exists({
    reconciliation_id: auditId,
    status: { $in: ['short', 'excess', 'not_counted'] },
    adjusted: false,
  });
  if (!remaining) {
    audit.status = 'completed';
    audit.completed_at = new Date();
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      await audit.save({ session });
      await ReconciliationScopeLock.deleteMany({ reconciliation_id: auditId }, { session });
      await session.commitTransaction();
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally { await session.endSession(); }
  } else {
    await audit.save();
  }
  return { audit, results, completed: !remaining };
};

const getReconciliationItems = async (auditId, filters = {}) => {
  const query = { reconciliation_id: new mongoose.Types.ObjectId(auditId) };
  if (filters.status) query.status = filters.status;
  if (filters.severity) query.severity = filters.severity;
  if (filters.rack_id) query.rack_id = new mongoose.Types.ObjectId(filters.rack_id);
  if (filters.brand || filters.category) {
    const productQuery = {};
    if (filters.brand) productQuery.brand = filters.brand;
    if (filters.category) productQuery.category = filters.category;
    query.product_id = { $in: await Product.find(productQuery).distinct('_id') };
  }
  if (filters.search) {
    const search = String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const products = await Product.find({ $or: [
      { style_code: new RegExp(search, 'i') },
      { style_name: new RegExp(search, 'i') },
    ] }).distinct('_id');
    const variants = await Variant.find({ $or: [
      { barcode: new RegExp(search, 'i') },
      { color: new RegExp(search, 'i') },
      { size: new RegExp(search, 'i') },
    ] }).distinct('_id');
    query.$or = [{ product_id: { $in: products } }, { variant_id: { $in: variants } }];
  }
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 50));
  const [total, result] = await Promise.all([
    ReconciliationItem.countDocuments(query),
    ReconciliationItem.aggregate([
      { $match: query },
      ...(filters.sort === 'variance' ? [{ $addFields: { absolute_variance_value: { $abs: '$variance_value' } } }, { $sort: { absolute_variance_value: -1, _id: 1 } }] : [{ $sort: { updatedAt: -1, _id: 1 } }]),
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ]),
  ]);
  const items = await ReconciliationItem.populate(result, [
    { path: 'variant_id', select: 'barcode color size' },
    { path: 'product_id', select: 'style_code style_name brand category mrp cost_price' },
    { path: 'rack_id', select: 'rack_code zone' },
    { path: 'adjusted_by', select: 'name' },
  ]);
  return { total, page, limit, items };
};

const getEvidence = async (auditId, itemId) => {
  const item = await ReconciliationItem.findOne({ _id: itemId, reconciliation_id: auditId })
    .populate('variant_id', 'barcode color size')
    .populate('product_id', 'style_code style_name brand category')
    .populate('rack_id', 'rack_code')
    .populate('adjusted_by', 'name')
    .lean();
  if (!item) throw error('Audit item not found', 404);
  const since = new Date(Date.now() - 90 * 86400000);
  const [ledger, picks, shortages, previousAudits] = await Promise.all([
    StockLedger.find({ variant_id: item.variant_id._id, created_at: { $gte: since } }).sort({ created_at: -1 }).populate('user_id', 'name').lean(),
    PickLog.find({ variant_id: item.variant_id._id, timestamp: { $gte: since } }).sort({ timestamp: -1 }).populate('picker_id', 'name').populate('order_id', 'order_number').lean(),
    Shortage.find({ variant_id: item.variant_id._id }).sort({ createdAt: -1 }).limit(20).lean(),
    ReconciliationItem.find({ variant_id: item.variant_id._id, reconciliation_id: { $ne: auditId }, status: { $in: ['short', 'excess'] } })
      .sort({ updatedAt: -1 }).limit(10).populate('reconciliation_id', 'audit_number completed_at').lean(),
  ]);
  return { item, ledger, picks, shortages, previousAudits };
};

const getAnalytics = async () => {
  const [audits, openAudits, completedAudits, criticalVariances, losses] = await Promise.all([
    Reconciliation.find({ status: 'completed' }).sort({ completed_at: -1 }).limit(12).select('audit_number completed_at summary').lean(),
    Reconciliation.find({ status: { $in: ACTIVE_STATUSES } }).sort({ started_at: -1 }).select('audit_number status started_at summary').lean(),
    Reconciliation.find({ status: 'completed' }).distinct('_id'),
    ReconciliationItem.countDocuments({ status: { $in: ['short', 'excess', 'not_counted'] }, severity: 'critical' }),
    ReconciliationItem.aggregate([
      { $match: { status: { $in: ['short', 'not_counted'] }, updatedAt: { $gte: new Date(Date.now() - 30 * 86400000) } } },
      { $group: { _id: null, value: { $sum: { $abs: '$variance_value' } } } },
    ]),
  ]);
  const [repeatVariance, rackHotspots, liveProgress] = await Promise.all([
    ReconciliationItem.aggregate([
      { $match: { status: { $in: ['short', 'excess'] } } },
      { $group: { _id: { variant_id: '$variant_id', reconciliation_id: '$reconciliation_id' } } },
      { $group: { _id: '$_id.variant_id', audit_count: { $sum: 1 } } },
      { $match: { audit_count: { $gte: 2 } } },
      { $sort: { audit_count: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'variants', localField: '_id', foreignField: '_id', as: 'variant' } },
      { $unwind: '$variant' },
      { $lookup: { from: 'products', localField: 'variant.product_id', foreignField: '_id', as: 'product' } },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      { $project: { audit_count: 1, variant: 1, product: 1 } },
    ]),
    completedAudits.length ? ReconciliationItem.aggregate([
      { $match: { reconciliation_id: { $in: completedAudits }, rack_id: { $ne: null }, status: { $in: ['short', 'excess'] }, updatedAt: { $gte: new Date(Date.now() - 90 * 86400000) } } },
      { $group: { _id: '$rack_id', variance_count: { $sum: 1 } } },
      { $match: { variance_count: { $gte: 3 } } },
      { $sort: { variance_count: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'racks', localField: '_id', foreignField: '_id', as: 'rack' } },
      { $unwind: '$rack' },
      { $project: { rack_code: '$rack.rack_code', variance_count: 1 } },
    ]) : [],
    ReconciliationItem.aggregate([
      { $match: { reconciliation_id: { $in: openAudits.map((audit) => audit._id) } } },
      { $group: { _id: '$reconciliation_id', counted_units: { $sum: '$counted_qty' }, counted_skus: { $sum: { $cond: ['$scanned', 1, 0] } } } },
    ]),
  ]);
  const liveMap = new Map(liveProgress.map((entry) => [String(entry._id), entry]));
  openAudits.forEach((audit) => {
    const progress = liveMap.get(String(audit._id)) || {};
    audit.live_progress = { counted_units: progress.counted_units || 0, counted_skus: progress.counted_skus || 0 };
  });
  return {
    trend: audits.slice().reverse().map((audit) => ({ audit_number: audit.audit_number, date: audit.completed_at, accuracy: audit.summary.accuracy })),
    open_audits: openAudits,
    last_audit: audits[0] || null,
    critical_variances: criticalVariances,
    loss_value_30d: losses[0]?.value || 0,
    repeat_variance_skus: repeatVariance.map((entry) => ({ item: { variant_id: entry.variant, product_id: entry.product }, audit_count: entry.audit_count })),
    rack_hotspots: rackHotspots,
  };
};

module.exports = {
  ACTIVE_STATUSES, createReconciliation, cancelReconciliation, submitScans, undoLastScan, setManualCount,
  submitForReview, recount, applyAdjustments, getReconciliationItems, getEvidence,
  getAnalytics, summarizeAudit, REASONS, error,
};
