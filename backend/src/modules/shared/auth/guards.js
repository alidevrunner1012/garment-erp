const jwt = require('jsonwebtoken');
const User = require('../identity/user');

const protect = async (req, res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Not authorized - no token', details: {} });
  }
  try {
    const token = authorization.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.active) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'User not found or deactivated', details: {} });
    }
    if ((decoded.token_version || 0) !== (user.token_version || 0)) {
      return res.status(401).json({ success: false, code: 'TOKEN_REVOKED', message: 'Token has been revoked', details: {} });
    }
    req.user = user;
    req.tokenAudience = decoded.aud;
    return next();
  } catch (error) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Token invalid or expired', details: {} });
  }
};

const requirePortal = (portal) => (req, res, next) => {
  const portals = Array.isArray(req.user?.portals) && req.user.portals.length
    ? req.user.portals
    : ['warehouse'];
  if (!portals.includes(portal)) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: `Portal access '${portal}' is not enabled`, details: {} });
  }
  if (req.tokenAudience && req.tokenAudience !== portal) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Token audience is not valid for this portal', details: {} });
  }
  return next();
};

module.exports = { protect, requirePortal };
