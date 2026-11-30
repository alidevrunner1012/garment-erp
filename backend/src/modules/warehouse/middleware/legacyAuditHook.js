const { recordAudit } = require('../../shared/audit/auditService');

const SENSITIVE_KEYS = /password|pin|token|secret|authorization|cookie/i;

const legacyAuditHook = (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    setImmediate(async () => {
      try {
        const bodyKeys = req.body && typeof req.body === 'object'
          ? Object.keys(req.body).filter((key) => !SENSITIVE_KEYS.test(key))
          : [];
        await recordAudit({
          actor: req.user?._id || null,
          module: 'warehouse',
          action: 'LEGACY_MUTATION',
          entity: 'LegacyRoute',
          entityId: req.user?._id || null,
          before: null,
          after: {
            method: req.method,
            routePattern: req.route?.path || req.originalUrl.split('?')[0],
            outcomeStatus: res.statusCode,
            bodyKeys,
          },
        });
      } catch (_error) {
        // Audit failure is deliberately non-blocking.
      }
    });
  });
  next();
};

module.exports = legacyAuditHook;
