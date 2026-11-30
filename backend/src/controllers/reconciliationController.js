const Reconciliation = require('../models/Reconciliation');
const ReconciliationItem = require('../models/ReconciliationItem');
const ReconciliationScan = require('../models/ReconciliationScan');
const ReconciliationComment = require('../models/ReconciliationComment');
const service = require('../services/reconciliationService');

const list = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 20);
    const query = {};
    if (req.query.status) query.status = req.query.status;
    const [total, reconciliations] = await Promise.all([
      Reconciliation.countDocuments(query),
      Reconciliation.find(query).populate('started_by', 'name').populate('approved_by', 'name')
        .sort({ started_at: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);
    const auditIds = reconciliations.map((audit) => audit._id);
    if (auditIds.length) {
      const [progress, unknown] = await Promise.all([
        ReconciliationItem.aggregate([
          { $match: { reconciliation_id: { $in: auditIds } } },
          { $group: { _id: '$reconciliation_id', counted_units: { $sum: '$counted_qty' }, counted_skus: { $sum: { $cond: ['$scanned', 1, 0] } } } },
        ]),
        ReconciliationScan.aggregate([
          { $match: { reconciliation_id: { $in: auditIds }, variant_id: null, voided: false } },
          { $group: { _id: '$reconciliation_id', unknown_barcodes: { $sum: 1 } } },
        ]),
      ]);
      const progressMap = new Map(progress.map((entry) => [String(entry._id), entry]));
      const unknownMap = new Map(unknown.map((entry) => [String(entry._id), entry.unknown_barcodes]));
      reconciliations.forEach((audit) => {
        const values = progressMap.get(String(audit._id)) || {};
        audit.live_progress = {
          counted_units: values.counted_units || 0,
          counted_skus: values.counted_skus || 0,
          unknown_barcodes: unknownMap.get(String(audit._id)) || 0,
        };
      });
    }
    res.json({ success: true, total, page, limit, reconciliations });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const result = await service.createReconciliation({
      ...req.body,
      startedBy: req.user._id,
    });
    res.status(201).json({ success: true, ...result });
  } catch (err) { next(err); }
};

const detail = async (req, res, next) => {
  try {
    const audit = await Reconciliation.findById(req.params.id)
      .populate('started_by', 'name').populate('approved_by', 'name').lean();
    if (!audit) return res.status(404).json({ success: false, message: 'Reconciliation not found' });
    const [scans, comments, racks, progress, unknownBarcodes, unknownScans] = await Promise.all([
      ReconciliationScan.find({ reconciliation_id: audit._id, voided: false }).sort({ scanned_at: -1 }).limit(20)
        .populate('variant_id', 'barcode color size').populate('scanned_by', 'name').lean(),
      ReconciliationComment.find({ reconciliation_id: audit._id }).sort({ created_at: -1 }).populate('user_id', 'name role').lean(),
      ReconciliationItem.aggregate([
        { $match: { reconciliation_id: audit._id } },
        { $group: { _id: '$rack_id', sku_count: { $sum: 1 }, counted: { $sum: { $cond: ['$scanned', 1, 0] } }, variance_value: { $sum: '$variance_value' } } },
        { $lookup: { from: 'racks', localField: '_id', foreignField: '_id', as: 'rack' } },
        { $unwind: { path: '$rack', preserveNullAndEmptyArrays: true } },
        { $project: { rack_code: '$rack.rack_code', sku_count: 1, counted: 1, variance_value: 1 } },
      ]),
      ReconciliationItem.aggregate([
        { $match: { reconciliation_id: audit._id } },
        { $group: { _id: null, counted_units: { $sum: '$counted_qty' }, counted_skus: { $sum: { $cond: ['$scanned', 1, 0] } } } },
      ]),
      ReconciliationScan.countDocuments({ reconciliation_id: audit._id, variant_id: null, voided: false }),
      ReconciliationScan.find({ reconciliation_id: audit._id, variant_id: null, voided: false }).sort({ scanned_at: -1 }).limit(100).populate('scanned_by', 'name').lean(),
    ]);
    audit.live_progress = {
      counted_units: progress[0]?.counted_units || 0,
      counted_skus: progress[0]?.counted_skus || 0,
      unknown_barcodes: unknownBarcodes,
    };
    res.json({ success: true, audit, scans, comments, racks, unknown_scans: unknownScans });
  } catch (err) { next(err); }
};

const items = async (req, res, next) => {
  try {
    const result = await service.getReconciliationItems(req.params.id, req.query);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const scan = async (req, res, next) => {
  try {
    const scans = req.body.scans || [{
      barcode: req.body.barcode,
      scan_id: req.body.scan_id,
      qty: req.body.qty || 1,
      rack_code_context: req.body.rack_code_context,
      source: req.body.source || 'scanner',
    }];
    const result = await service.submitScans({ auditId: req.params.id, scans, userId: req.user._id });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const undo = async (req, res, next) => {
  try {
    const result = await service.undoLastScan({ auditId: req.params.id, userId: req.user._id });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const count = async (req, res, next) => {
  try {
    const item = await service.setManualCount({ auditId: req.params.id, itemId: req.params.itemId, qty: req.body.qty, userId: req.user._id });
    res.json({ success: true, item });
  } catch (err) { next(err); }
};

const pause = async (req, res, next) => {
  try {
    const audit = await Reconciliation.findOneAndUpdate(
      { _id: req.params.id, status: 'in_progress' }, { $set: { status: 'paused' } }, { new: true },
    );
    if (!audit) return res.status(409).json({ success: false, message: 'Audit is not currently in progress' });
    res.json({ success: true, audit });
  } catch (err) { next(err); }
};

const resume = async (req, res, next) => {
  try {
    const audit = await Reconciliation.findOneAndUpdate(
      { _id: req.params.id, status: 'paused' }, { $set: { status: 'in_progress' } }, { new: true },
    );
    if (!audit) return res.status(409).json({ success: false, message: 'Audit is not paused' });
    res.json({ success: true, audit });
  } catch (err) { next(err); }
};

const recount = async (req, res, next) => {
  try {
    const result = await service.recount({ auditId: req.params.id, itemIds: req.body.item_ids });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const submit = async (req, res, next) => {
  try {
    const audit = await service.submitForReview(req.params.id);
    res.json({ success: true, audit });
  } catch (err) { next(err); }
};

const apply = async (req, res, next) => {
  try {
    const result = await service.applyAdjustments({ auditId: req.params.id, lines: req.body.lines, userId: req.user._id });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

const cancel = async (req, res, next) => {
  try {
    const audit = await service.cancelReconciliation(req.params.id);
    res.json({ success: true, audit });
  } catch (err) { next(err); }
};

const evidence = async (req, res, next) => {
  try {
    res.json({ success: true, ...(await service.getEvidence(req.params.id, req.params.itemId)) });
  } catch (err) { next(err); }
};

const comment = async (req, res, next) => {
  try {
    const audit = await Reconciliation.exists({ _id: req.params.id });
    if (!audit) return res.status(404).json({ success: false, message: 'Reconciliation not found' });
    if (req.body.item_id && !await ReconciliationItem.exists({ _id: req.body.item_id, reconciliation_id: req.params.id })) {
      return res.status(404).json({ success: false, message: 'Audit item not found' });
    }
    const saved = await ReconciliationComment.create({
      reconciliation_id: req.params.id,
      item_id: req.body.item_id || null,
      user_id: req.user._id,
      text: req.body.text,
    });
    await saved.populate('user_id', 'name role');
    res.status(201).json({ success: true, comment: saved });
  } catch (err) { next(err); }
};

const exportCsv = async (req, res, next) => {
  try {
    const audit = await Reconciliation.findById(req.params.id).select('audit_number');
    if (!audit) return res.status(404).json({ success: false, message: 'Reconciliation not found' });
    const items = await ReconciliationItem.find({ reconciliation_id: req.params.id })
      .populate('variant_id', 'barcode color size').populate('product_id', 'style_code style_name brand category')
      .populate('rack_id', 'rack_code').sort({ variance_value: -1 }).lean();
    const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Audit', 'Style', 'Name', 'Barcode', 'Color', 'Size', 'Rack', 'Expected', 'Counted', 'Variance', 'Value', 'Status', 'Severity', 'Reason', 'Remarks'],
      ...items.map((item) => [
        audit.audit_number, item.product_id?.style_code, item.product_id?.style_name, item.variant_id?.barcode,
        item.variant_id?.color, item.variant_id?.size, item.rack_id?.rack_code, item.expected_qty,
        item.counted_qty, item.variance_qty, item.variance_value, item.status, item.severity, item.reason_code, item.remarks,
      ]),
    ];
    res.type('text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${audit.audit_number}.csv"`);
    res.send(rows.map((row) => row.map(quote).join(',')).join('\r\n'));
  } catch (err) { next(err); }
};

const analytics = async (req, res, next) => {
  try { res.json({ success: true, ...(await service.getAnalytics()) }); }
  catch (err) { next(err); }
};

const pickerFreeze = async (req, res, next) => {
  try {
    const audits = await Reconciliation.find({ status: { $in: ['in_progress', 'paused', 'under_review'] }, freeze_picking: true }).select('_id audit_number').lean();
    const blocked = audits.length
      ? await ReconciliationItem.find({ reconciliation_id: { $in: audits.map((audit) => audit._id) } }).distinct('variant_id')
      : [];
    res.json({ success: true, freeze_picking: blocked.length > 0, audits: audits.map(({ audit_number }) => audit_number) });
  } catch (err) { next(err); }
};

module.exports = {
  list, create, detail, items, scan, undo, count, pause, resume, recount, submit,
  apply, cancel, evidence, comment, exportCsv, analytics, pickerFreeze,
};
