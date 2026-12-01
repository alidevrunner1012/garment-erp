const router = require('express').Router();
const { body } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { validate, stripUnknown } = require('../../shared/validate');
const WhSetting = require('../models/Setting');

router.use(protect, requirePortal('warehouse'));

router.get('/', async (req, res, next) => {
  try { res.json({ success: true, settings: await WhSetting.find().lean() }); } catch (error) { next(error); }
});

router.put('/',
  stripUnknown(['saleable_source', 'display_mode', 'order_approval_rules', 'max_line_qty', 'grn_overdue_days', 'eway_bill_threshold_paise']),
  body('saleable_source').optional().isIn(['warehouse_available']),
  body('display_mode').optional().isIn(['exact', 'band']),
  body('max_line_qty').optional().isInt({ min: 1, max: 100000 }),
  body('grn_overdue_days').optional().isInt({ min: 1 }),
  body('eway_bill_threshold_paise').optional().isInt({ min: 0 }),
  validate,
  async (req, res, next) => {
    try {
      const entries = [];
      for (const [key, value] of Object.entries(req.body)) {
        entries.push(await WhSetting.findOneAndUpdate({ key }, { $set: { value, updated_by: req.user._id } }, { new: true, upsert: true }));
      }
      res.json({ success: true, settings: entries });
    } catch (error) { next(error); }
  },
);

module.exports = router;
