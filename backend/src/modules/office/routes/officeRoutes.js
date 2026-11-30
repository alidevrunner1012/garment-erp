const router = require('express').Router();
const { body, param } = require('express-validator');
const { validate, stripUnknown } = require('../../shared/validate');
const { officeLogin, requireOffice } = require('../services/authService');
const { getDashboard } = require('../services/reportingLayer');
const { ReconNote, SavedFilter, OfficeAccessLog } = require('../models/Office');

router.post('/auth/login',
  stripUnknown(['username', 'password']),
  body('username').isString().trim().isLength({ min: 3, max: 30 }),
  body('password').isString().isLength({ min: 4, max: 200 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await officeLogin({ username: req.body.username, password: req.body.password, ip: req.ip, userAgent: req.headers['user-agent'] });
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

router.use(requireOffice);

router.get('/overview', async (req, res, next) => {
  try { res.json({ success: true, sources: await getDashboard() }); } catch (error) { next(error); }
});

router.get('/activity',
  async (req, res, next) => {
    try {
      const page = Math.max(Number(req.query.page || 1), 1);
      const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 100);
      const AuditLog = require('../../shared/audit/auditLog');
      const query = {};
      if (req.query.module) query.module = String(req.query.module).slice(0, 50);
      if (req.query.action) query.action = String(req.query.action).slice(0, 100);
      const [items, total] = await Promise.all([
        AuditLog.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        AuditLog.countDocuments(query),
      ]);
      res.json({ success: true, items, total, page, limit });
    } catch (error) { next(error); }
  },
);

router.get('/access-log', async (req, res, next) => {
  try {
    res.json({ success: true, items: await OfficeAccessLog.find().sort({ createdAt: -1 }).limit(100).lean() });
  } catch (error) { next(error); }
});

router.post('/reconciliation/notes',
  stripUnknown(['key', 'note']),
  body('key').isString().trim().isLength({ min: 1, max: 200 }),
  body('note').isString().trim().isLength({ min: 1, max: 2000 }),
  validate,
  async (req, res, next) => {
    try {
      const note = await ReconNote.create({ key: req.body.key, note: req.body.note, created_by: req.user._id });
      res.status(201).json({ success: true, note });
    } catch (error) { next(error); }
  },
);

router.get('/reconciliation', async (req, res, next) => {
  try {
    const mongoose = require('mongoose');
    const db = mongoose.connection.db;
    const dispatches = await db.collection('fac_dispatches').find({ dispatch_type: 'WAREHOUSE_TRANSFER' }).toArray();
    const grns = await db.collection('wh_grns').find({}).toArray();
    const grnKeys = new Set(grns.map((grn) => grn.challan_no));
    const rows = dispatches.map((dispatch) => ({
      challan_no: dispatch.challan_no,
      status: grnKeys.has(dispatch.challan_no) ? 'PENDING_REVIEW' : 'PENDING_RECEIPT',
      dispatch_quantity: dispatch.total_quantity,
    }));
    res.json({ success: true, rows });
  } catch (error) { next(error); }
});

router.post('/saved-filters',
  stripUnknown(['name', 'module', 'filters']),
  body('name').isString().trim().isLength({ min: 1, max: 100 }),
  body('module').isString().trim().isLength({ min: 1, max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const filter = await SavedFilter.create({ name: req.body.name, module: req.body.module, filters: req.body.filters || {}, created_by: req.user._id });
      res.status(201).json({ success: true, filter });
    } catch (error) { next(error); }
  },
);

module.exports = router;
