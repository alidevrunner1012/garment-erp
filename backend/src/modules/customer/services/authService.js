const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../../../models/User');
const { recordAudit } = require('../../shared/audit/auditService');
const CpUser = require('../models/Customer');
const { sendEmail } = require('../../shared/emailService');

const failures = new Map();
const signCustomerToken = (customer) => jwt.sign({
  id: customer._id,
  aud: 'customer',
  kind: 'customer',
  token_version: customer.token_version || 0,
}, process.env.JWT_SECRET, { expiresIn: '12h' });

const registerCustomer = async (payload, { notify = true } = {}) => {
  const existing = await CpUser.findOne({ $or: [{ email: payload.email }, { mobile: payload.mobile }] }).select('_id');
  if (existing) throw Object.assign(new Error('Registration could not be completed'), { statusCode: 409, code: 'REGISTRATION_PENDING_APPROVAL' });
  const password = await bcrypt.hash(payload.password, 12);
  const customer = await CpUser.create({ ...payload, password, status: 'PENDING' });
  if (notify) {
    await sendEmail({
      to: customer.email,
      subject: 'G.I.E-INV registration received',
      text: 'Your customer account request is pending staff approval. We will notify you when its status changes.',
      category: 'customer-status',
      metadata: { customer_id: String(customer._id), status: customer.status },
    });
  }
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

const requestPasswordReset = async ({ emailOrMobile }) => {
  const normalized = String(emailOrMobile || '').trim();
  const customer = await CpUser.findOne({
    status: 'ACTIVE',
    $or: [{ email: normalized.toLowerCase() }, { mobile: normalized }],
  }).select('+reset_token_hash +reset_token_expires');
  if (!customer) return;

  const token = crypto.randomBytes(32).toString('hex');
  customer.reset_token_hash = crypto.createHash('sha256').update(token).digest('hex');
  customer.reset_token_expires = new Date(Date.now() + 30 * 60 * 1000);
  await customer.save();
  const resetBase = process.env.CUSTOMER_RESET_URL;
  if (!resetBase) throw new Error('CUSTOMER_RESET_URL must be configured for password reset email');
  const resetUrl = `${resetBase}?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to: customer.email,
    subject: 'G.I.E-INV password reset',
    text: `Use this one-time link within 30 minutes to reset your password:\n${resetUrl}`,
    category: 'customer-password-reset',
    metadata: { customer_id: String(customer._id) },
  });
};

const resetPassword = async ({ token, password }) => {
  const tokenHash = crypto.createHash('sha256').update(String(token || '')).digest('hex');
  const customer = await CpUser.findOne({
    status: 'ACTIVE',
    reset_token_hash: tokenHash,
    reset_token_expires: { $gt: new Date() },
  }).select('+reset_token_hash +reset_token_expires');
  if (!customer) {
    throw Object.assign(new Error('Reset link is invalid or expired'), { statusCode: 400, code: 'INVALID_RESET_TOKEN' });
  }
  customer.password = password;
  customer.reset_token_hash = null;
  customer.reset_token_expires = null;
  customer.token_version = (customer.token_version || 0) + 1;
  await customer.save();
};

const approveCustomer = async ({
  customerId,
  canViewPrices = false,
  warehouseCustomerId = null,
  accountOwnerSalesmanId = null,
  actor = null,
  isDemo = false,
}) => {
  const session = await CpUser.startSession();
  let customer;
  try {
    await session.withTransaction(async () => {
      customer = await CpUser.findOne({ _id: customerId, status: 'PENDING' }).session(session);
      if (!customer) throw Object.assign(new Error('Pending customer not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (actor && !['admin', 'salesman'].includes(actor.role)) {
        throw Object.assign(new Error('Role is not authorized to approve customer accounts'), { statusCode: 403, code: 'FORBIDDEN' });
      }
      if (actor?.role === 'salesman' && String(customer.account_owner_salesman_id) !== String(actor._id)) {
        throw Object.assign(new Error('Pending customer not found'), { statusCode: 404, code: 'NOT_FOUND' });
      }

      const ownerId = accountOwnerSalesmanId || customer.account_owner_salesman_id;
      if (ownerId) {
        const owner = await User.findOne({ _id: ownerId, role: 'salesman', active: true }).session(session);
        if (!owner) {
          throw Object.assign(new Error('Account owner must be an active salesman'), {
            statusCode: 422,
            code: 'INVALID_ACCOUNT_OWNER',
          });
        }
      }

      const before = {
        status: customer.status,
        can_view_prices: customer.can_view_prices,
        account_owner_salesman_id: customer.account_owner_salesman_id,
      };
      customer.status = 'ACTIVE';
      customer.can_view_prices = canViewPrices;
      customer.warehouse_customer_id = warehouseCustomerId;
      customer.account_owner_salesman_id = ownerId || null;
      await customer.save({ session });
      await recordAudit({
        actor: actor?._id || null,
        module: 'customer',
        action: 'CUSTOMER_ACCOUNT_APPROVED',
        entity: 'CpUser',
        entityId: customer._id,
        before,
        after: {
          status: customer.status,
          can_view_prices: customer.can_view_prices,
          account_owner_salesman_id: customer.account_owner_salesman_id,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  await sendEmail({
    to: customer.email,
    subject: 'G.I.E-INV account status updated',
    text: 'Your customer account is now active. You can sign in to view the catalogue and submit order requests.',
    category: 'customer-status',
    metadata: { customer_id: String(customer._id), status: customer.status },
    isDemo,
  });
  return customer;
};

const assignCustomerOwner = async ({ customerId, accountOwnerSalesmanId, actor }) => {
  if (actor?.role !== 'admin') {
    throw Object.assign(new Error('Only admins can assign customer account owners'), { statusCode: 403, code: 'FORBIDDEN' });
  }
  const session = await CpUser.startSession();
  let customer;
  try {
    await session.withTransaction(async () => {
      const owner = await User.findOne({
        _id: accountOwnerSalesmanId,
        role: 'salesman',
        active: true,
      }).session(session);
      if (!owner) {
        throw Object.assign(new Error('Account owner must be an active salesman'), {
          statusCode: 422,
          code: 'INVALID_ACCOUNT_OWNER',
        });
      }
      customer = await CpUser.findOne({ _id: customerId, status: 'PENDING' }).session(session);
      if (!customer) throw Object.assign(new Error('Pending customer not found'), { statusCode: 404, code: 'NOT_FOUND' });
      const previousOwnerId = customer.account_owner_salesman_id;
      customer.account_owner_salesman_id = owner._id;
      await customer.save({ session });
      await recordAudit({
        actor: actor._id,
        module: 'customer',
        action: 'CUSTOMER_ACCOUNT_OWNER_ASSIGNED',
        entity: 'CpUser',
        entityId: customer._id,
        before: { account_owner_salesman_id: previousOwnerId },
        after: { account_owner_salesman_id: owner._id },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  return customer;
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
    if (!customer || customer.status !== 'ACTIVE' || decoded.token_version !== (customer.token_version || 0)) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Login required', details: {} });
    }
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

module.exports = {
  registerCustomer,
  loginCustomer,
  requestPasswordReset,
  resetPassword,
  approveCustomer,
  assignCustomerOwner,
  requireCustomer,
  requireCsrf,
  signCustomerToken,
};
