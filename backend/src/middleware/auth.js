const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }
  if (!token) return res.status(401).json({ success: false, message: 'Not authorized - no token' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.active) return res.status(401).json({ success: false, message: 'User not found or deactivated' });
    if ((decoded.token_version || 0) !== (user.token_version || 0)) {
      return res.status(401).json({ success: false, code: 'TOKEN_REVOKED', message: 'Token has been revoked' });
    }
    if (req.baseUrl?.startsWith('/api/') && !req.baseUrl.startsWith('/api/v1/factory') &&
      decoded.aud && decoded.aud !== 'warehouse') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Token audience is not valid for Warehouse',
      });
    }
    if (req.baseUrl?.startsWith('/api/') && !req.baseUrl.startsWith('/api/v1/factory') &&
      !req.baseUrl.startsWith('/api/public')) {
      const portals = Array.isArray(user.portals) && user.portals.length ? user.portals : ['warehouse'];
      if (!portals.includes('warehouse')) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Warehouse portal access is not enabled',
        });
      }
    }
    req.user = user;
    req.tokenAudience = decoded.aud;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Token invalid or expired' });
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: `Role '${req.user.role}' not authorized` });
  }
  next();
};

const requirePortal = (portal) => (req, res, next) => {
  const portals = Array.isArray(req.user?.portals) && req.user.portals.length
    ? req.user.portals
    : ['warehouse'];

  if (!portals.includes(portal)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: `Portal access '${portal}' is not enabled`,
    });
  }

  if (req.tokenAudience && req.tokenAudience !== 'warehouse' && req.tokenAudience !== portal) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Token audience is not valid for this portal',
    });
  }
  next();
};

module.exports = { protect, authorize, requirePortal };
