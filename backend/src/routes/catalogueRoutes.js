const router = require('express').Router();
const { query, validationResult } = require('express-validator');
const { getCatalogue } = require('../controllers/catalogueController');
const { protect, authorize } = require('../middleware/auth');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg });
  next();
};

router.use(protect, authorize('salesman', 'admin'));
router.get(
  '/',
  query('search').optional().isString().isLength({ max: 100 }),
  query('category').optional().isString().isLength({ max: 100 }),
  query('brand').optional().isString().isLength({ max: 100 }),
  query('color').optional().isString().isLength({ max: 100 }),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate,
  getCatalogue,
);

module.exports = router;
