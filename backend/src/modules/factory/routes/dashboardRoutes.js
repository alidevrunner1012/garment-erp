const router = require('express').Router();
const { protect, requirePortal } = require('../../shared/auth/guards');
const { requirePermission } = require('../../shared/permissions');
const { getFactoryDashboard } = require('../controllers/dashboardController');

router.get('/',
  protect,
  requirePortal('factory'),
  requirePermission('factory.dashboard.view'),
  getFactoryDashboard,
);

module.exports = router;
