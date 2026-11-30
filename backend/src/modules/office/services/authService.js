const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../../../models/User');
const { OfficeAccessLog } = require('../models/Office');

const officeLogin = async ({ username, password, ip, userAgent }) => {
  const normalized = String(username || '').trim().toLowerCase();
  const user = await User.findOne({ username: normalized }).select('+password');
  if (!user) {
    await OfficeAccessLog.create({ username: normalized, success: false, ip, user_agent: userAgent, reason: 'invalid_credentials' });
    throw Object.assign(new Error('Login unavailable'), { statusCode: 401, code: 'UNAUTHORIZED' });
  }
  const matched = await bcrypt.compare(String(password || ''), user.password);
  const portals = Array.isArray(user.portals) && user.portals.length ? user.portals : ['warehouse'];
  if (!matched) {
    await OfficeAccessLog.create({ user_id: user._id, username: normalized, success: false, ip, user_agent: userAgent, reason: 'invalid_credentials' });
    throw Object.assign(new Error('Login unavailable'), { statusCode: 401, code: 'UNAUTHORIZED' });
  }
  if (!user.active || user.role !== 'manager' || !portals.includes('office')) {
    await OfficeAccessLog.create({ user_id: user._id, username: normalized, success: false, ip, user_agent: userAgent, reason: 'not_authorized' });
    throw Object.assign(new Error('Office access is not enabled'), { statusCode: 403, code: 'FORBIDDEN' });
  }
  await OfficeAccessLog.create({ user_id: user._id, username: normalized, success: true, ip, user_agent: userAgent });
  const token = jwt.sign({
    id: user._id,
    aud: 'office',
    token_version: user.token_version || 0,
  }, process.env.JWT_SECRET, { expiresIn: '8h' });
  const dto = user.toObject();
  delete dto.password;
  return { token, user: dto };
};

const requireOffice = async (req, res, next) => {
  let token;
  if (req.headers.authorization?.startsWith('Bearer ')) token = req.headers.authorization.slice(7);
  if (!token) return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'No token', details: {} });
  try {
    const jwt = require('jsonwebtoken');
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.aud !== 'office') return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Office token required', details: {} });
    const user = await User.findById(decoded.id).select('-password');
    const portals = Array.isArray(user?.portals) && user.portals.length ? user.portals : ['warehouse'];
    if (!user || !user.active || user.role !== 'manager' || !portals.includes('office')) {
      return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Office access is not enabled', details: {} });
    }
    if ((decoded.token_version || 0) !== (user.token_version || 0)) return res.status(401).json({ success: false, code: 'TOKEN_REVOKED', message: 'Token revoked', details: {} });
    req.user = user;
    next();
  } catch (_error) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Invalid token', details: {} });
  }
};

module.exports = { officeLogin, requireOffice };
