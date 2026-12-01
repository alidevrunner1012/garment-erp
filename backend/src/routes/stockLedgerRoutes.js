const router = require('express').Router();
const { query, validationResult } = require('express-validator');
const { protect, authorize } = require('../middleware/auth');
const { listLedger } = require('../controllers/stockLedgerController');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};

router.use(protect, authorize('admin', 'manager'));
router.get('/', query('variant_id').optional().isMongoId(), query('user_id').optional().isMongoId(), query('type').optional().isIn(['OPENING_BALANCE', 'PICK_DEDUCT', 'MANUAL_ADJUST', 'RECON_ADJUST', 'INBOUND']), query('from').optional().isISO8601(), query('to').optional().isISO8601(), query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 200 }), validate, listLedger);

module.exports = router;
