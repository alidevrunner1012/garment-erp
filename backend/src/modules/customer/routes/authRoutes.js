const router = require('express').Router();
const { body } = require('express-validator');
const { validate, stripUnknown } = require('../../shared/validate');
const CpUser = require('../models/Customer');
const { registerCustomer, loginCustomer, requireCustomer, requireCsrf } = require('../services/authService');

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

router.post('/forgot', requireCsrf, (req, res) => res.status(202).json({ success: true, message: 'If configured, reset instructions may be sent.' }));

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
