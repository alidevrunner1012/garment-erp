const router = require('express').Router();
const { query } = require('express-validator');
const { validate } = require('../../shared/validate');
const { requireCustomer } = require('../services/authService');
const { getSaleableCatalogue } = require('../services/catalogueService');

router.use(requireCustomer);

router.get('/',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isString().isLength({ max: 100 }),
  query('category').optional().isString().isLength({ max: 100 }),
  query('brand').optional().isString().isLength({ max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const catalogue = await getSaleableCatalogue({
        page: Number(req.query.page || 1),
        limit: Number(req.query.limit || 20),
        search: req.query.search || '',
        category: req.query.category || '',
        brand: req.query.brand || '',
        customer: req.customer,
      });
      res.json({ success: true, ...catalogue });
    } catch (error) { next(error); }
  },
);

module.exports = router;
