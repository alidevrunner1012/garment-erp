const jwt = require('jsonwebtoken');
const User = require('../../shared/identity/user');
const { isLocked, recordFailure, clearFailures } = require('../../shared/loginLockout');

const signFactoryToken = (user) => jwt.sign({
  id: user._id,
  aud: 'factory',
  token_version: user.token_version || 0,
}, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const factoryLogin = async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (isLocked(req, username)) {
      return res.status(423).json({
        success: false,
        code: 'LOGIN_LOCKED',
        message: 'Too many failed login attempts. Try again in 15 minutes.',
        details: {},
      });
    }

    const user = await User.findOne({ username }).select('+password');
    if (!user || !user.active) {
      recordFailure(req, username);
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Invalid credentials', details: {} });
    }
    if (!await user.matchPassword(password)) {
      recordFailure(req, username);
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Invalid credentials', details: {} });
    }

    const portals = Array.isArray(user.portals) && user.portals.length ? user.portals : ['warehouse'];
    if (!portals.includes('factory')) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Factory portal access is not enabled',
        details: {},
      });
    }

    clearFailures(req, username);
    const token = signFactoryToken(user);
    const userObj = user.toObject();
    delete userObj.password;
    return res.json({ success: true, token, user: userObj });
  } catch (error) {
    return next(error);
  }
};

const getFactoryMe = (req, res) => res.json({ success: true, user: req.user });

module.exports = { factoryLogin, getFactoryMe };
