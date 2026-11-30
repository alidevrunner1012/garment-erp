const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const CpUser = require('../models/Customer');

const failures = new Map();
const signCustomerToken = (customer) => jwt.sign({
  id: customer._id,
  aud: 'customer',
  kind: 'customer',
}, process.env.JWT_SECRET, { expiresIn: '12h' });

const registerCustomer = async (payload) => {
  const existing = await CpUser.findOne({ $or: [{ email: payload.email }, { mobile: payload.mobile }] }).select('_id');
  if (existing) throw Object.assign(new Error('Registration could not be completed'), { statusCode: 409, code: 'REGISTRATION_PENDING_APPROVAL' });
  const password = await bcrypt.hash(payload.password, 12);
  const customer = await CpUser.create({ ...payload, password, status: 'PENDING' });
  const dto = customer.toObject();
  delete dto.password;
  delete dto.reset_token_hash;
  delete dto.reset_token_expires;
  return dto;
};

const loginCustomer = async ({ emailOrMobile, password, ip }) => {
  const key = `${String(emailOrMobile).toLowerCase()}|${ip || 'unknown'}`;
  const failure = failures.get(key);
  if (failure && failure.count >= 5 && Date.now() - failure.startedAt < 15 * 60 * 1000) {
    throw Object.assign(new Error('Login unavailable'), { statusCode: 423, code: 'LOGIN_LOCKED' });
  }
  const customer = await CpUser.findOne({
    status: 'ACTIVE',
    $or: [{ email: String(emailOrMobile).toLowerCase() }, { mobile: String(emailOrMobile).trim() }],
  }).select('+password');
  if (!customer || !await bcrypt.compare(password, customer.password)) {
    const count = (failure?.count || 0) + 1;
    failures.set(key, { count, startedAt: failure?.startedAt || Date.now() });
    throw Object.assign(new Error('Login unavailable'), { statusCode: 401, code: 'UNAUTHORIZED' });
  }
  failures.delete(key);
  return { token: signCustomerToken(customer), customer: { _id: customer._id, company_name: customer.company_name, email: customer.email, status: customer.status } };
};

const requireCustomer = async (req, res, next) => {
  let token;
  const cookie = req.headers.cookie || '';
  const match = cookie.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith('cp_session='));
  if (match) token = match.split('=')[1];
  if (!token) token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
  if (!token) return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Login required', details: {} });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.aud !== 'customer') return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Not a customer token', details: {} });
    const customer = await CpUser.findById(decoded.id);
    if (!customer || customer.status !== 'ACTIVE') return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Login required', details: {} });
    req.customer = customer;
    next();
  } catch (_error) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Login required', details: {} });
  }
};

const requireCsrf = (req, res, next) => {
  const cookie = req.headers.cookie || '';
  const csrfCookie = cookie.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith('cp_csrf='));
  const cookieToken = csrfCookie?.slice('cp_csrf='.length);
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'CSRF validation failed', details: {} });
  }
  next();
};

module.exports = { registerCustomer, loginCustomer, requireCustomer, requireCsrf, signCustomerToken };
