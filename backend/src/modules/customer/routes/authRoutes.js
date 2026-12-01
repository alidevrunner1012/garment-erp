const router = require('express').Router();
const { body, param } = require('express-validator');
const { validate, stripUnknown } = require('../../shared/validate');
const CpUser = require('../models/Customer');
const User = require('../../../models/User');
const {
  registerCustomer,
  loginCustomer,
  requestPasswordReset,
  resetPassword,
  approveCustomer,
  assignCustomerOwner,
  requireCustomer,
  requireCsrf,
} = require('../services/authService');
const { protect, authorize } = require('../../../middleware/auth');

const csrfCookie = (res, token) => {
  res.cookie?.('cp_csrf', token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
};

router.get('/csrf', (req, res) => {
  const crypto = require('crypto');
  const token = crypto.randomBytes(32).toString('hex');
  csrfCookie(res, token);
  res.json({ success: true, csrfToken: token });
});

router.post('/register',
  requireCsrf,
  stripUnknown(['company_name', 'contact_person', 'mobile', 'email', 'billing_address', 'shipping_address', 'gst', 'password']),
  body('company_name').isString().trim().isLength({ min: 2, max: 200 }),
  body('contact_person').isString().trim().isLength({ min: 2, max: 100 }),
  body('mobile').isString().trim().matches(/^[6-9]\d{9}$/),
  body('email').isEmail().normalizeEmail(),
  body('billing_address').isString().trim().isLength({ min: 5, max: 1000 }),
  body('shipping_address').isString().trim().isLength({ min: 5, max: 1000 }),
  body('gst').optional().isString().isLength({ max: 15 }),
  body('password').isString().isLength({ min: 10, max: 200 }),
  validate,
  async (req, res, next) => {
    try {
      const customer = await registerCustomer(req.body);
      res.status(201).json({ success: true, status: customer.status, user: { _id: customer._id, company_name: customer.company_name } });
    } catch (error) { next(error); }
  },
);

router.post('/login',
  requireCsrf,
  stripUnknown(['email_or_mobile', 'password']),
  body('email_or_mobile').isString().trim().isLength({ min: 3, max: 200 }),
  body('password').isString().isLength({ min: 10, max: 200 }),
  validate,
  async (req, res, next) => {
    try {
      const result = await loginCustomer({ emailOrMobile: req.body.email_or_mobile, password: req.body.password, ip: req.ip });
      const secure = process.env.NODE_ENV === 'production';
      res.setHeader('Set-Cookie', `cp_session=${result.token}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Lax; Path=/; Max-Age=${12 * 60 * 60}`);
      res.json({ success: true, user: result.customer });
    } catch (error) { next(error); }
  },
);

router.post('/logout', requireCustomer, requireCsrf, (req, res) => {
  res.setHeader('Set-Cookie', 'cp_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ success: true });
});

router.get('/me', requireCustomer, (req, res) => {
  res.json({ success: true, user: {
    _id: req.customer._id,
    company_name: req.customer.company_name,
    contact_person: req.customer.contact_person,
    mobile: req.customer.mobile,
    email: req.customer.email,
    billing_address: req.customer.billing_address,
    shipping_address: req.customer.shipping_address,
    gst: req.customer.gst,
    status: req.customer.status,
  } });
});

router.post('/forgot',
  requireCsrf,
  stripUnknown(['email_or_mobile']),
  body('email_or_mobile').isString().trim().isLength({ min: 3, max: 200 }),
  validate,
  async (req, res, next) => {
    try {
      await requestPasswordReset({ emailOrMobile: req.body.email_or_mobile });
      res.status(202).json({ success: true, message: 'If the account is active, reset instructions have been sent.' });
    } catch (error) { next(error); }
  },
);

router.post('/reset',
  requireCsrf,
  stripUnknown(['token', 'password']),
  body('token').isString().isLength({ min: 32, max: 200 }),
  body('password').isString().isLength({ min: 10, max: 200 }),
  validate,
  async (req, res, next) => {
    try {
      await resetPassword({ token: req.body.token, password: req.body.password });
      res.json({ success: true });
    } catch (error) { next(error); }
  },
);

router.get('/staff/pending',
  protect,
  authorize('admin', 'manager', 'salesman'),
  async (req, res, next) => {
    try {
      const filter = { status: 'PENDING' };
      if (req.user.role === 'salesman') filter.account_owner_salesman_id = req.user._id;
      const customers = await CpUser.find(filter)
        .select('company_name contact_person mobile email gst account_owner_salesman_id createdAt')
        .populate('account_owner_salesman_id', 'name username')
        .sort({ createdAt: 1 }).limit(100).lean();
      res.json({ success: true, customers });
    } catch (error) { next(error); }
  },
);

router.get('/staff/salesmen',
  protect,
  authorize('admin'),
  async (req, res, next) => {
    try {
      const salesmen = await User.find({ role: 'salesman', active: true })
        .select('name username')
        .sort({ name: 1 })
        .lean();
      res.json({ success: true, salesmen });
    } catch (error) { next(error); }
  },
);

router.patch('/staff/:id/owner',
  protect,
  authorize('admin'),
  param('id').isMongoId(),
  stripUnknown(['account_owner_salesman_id']),
  body('account_owner_salesman_id').isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const customer = await assignCustomerOwner({
        customerId: req.params.id,
        accountOwnerSalesmanId: req.body.account_owner_salesman_id,
        actor: req.user,
      });
      res.json({ success: true, customer: {
        _id: customer._id,
        company_name: customer.company_name,
        account_owner_salesman_id: customer.account_owner_salesman_id,
      } });
    } catch (error) { next(error); }
  },
);

router.post('/staff/:id/approve',
  protect,
  authorize('admin', 'salesman'),
  param('id').isMongoId(),
  stripUnknown(['can_view_prices', 'warehouse_customer_id', 'account_owner_salesman_id']),
  body('can_view_prices').optional().isBoolean(),
  body('warehouse_customer_id').optional({ nullable: true }).isMongoId(),
  body('account_owner_salesman_id').optional({ nullable: true }).isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      const customer = await approveCustomer({
        customerId: req.params.id,
        canViewPrices: req.body.can_view_prices === true,
        warehouseCustomerId: req.body.warehouse_customer_id || null,
        accountOwnerSalesmanId: req.body.account_owner_salesman_id || null,
        actor: req.user,
      });
      res.json({ success: true, customer: {
        _id: customer._id,
        company_name: customer.company_name,
        email: customer.email,
        status: customer.status,
        can_view_prices: customer.can_view_prices,
      } });
    } catch (error) { next(error); }
  },
);

router.patch('/profile',
  requireCustomer,
  requireCsrf,
  stripUnknown(['company_name', 'contact_person', 'billing_address', 'shipping_address']),
  body('company_name').optional().isString().trim().isLength({ min: 2, max: 200 }),
  body('contact_person').optional().isString().trim().isLength({ min: 2, max: 100 }),
  body('billing_address').optional().isString().trim().isLength({ min: 5, max: 1000 }),
  body('shipping_address').optional().isString().trim().isLength({ min: 5, max: 1000 }),
  validate,
  async (req, res, next) => {
    try {
      for (const [key, value] of Object.entries(req.body)) req.customer[key] = value;
      await req.customer.save();
      res.json({ success: true, user: { _id: req.customer._id, company_name: req.customer.company_name } });
    } catch (error) { next(error); }
  },
);

module.exports = router;
