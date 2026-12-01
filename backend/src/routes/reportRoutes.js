const router = require('express').Router();
const { getDayEndReport, getDashboardStats, getSalesmanPerformance, getInventorySnapshot } = require('../controllers/reportController');
const { getStockIntegrity } = require('../controllers/stockIntegrityController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('admin', 'manager'));
router.get('/dashboard', getDashboardStats);
router.get('/day-end', getDayEndReport);
router.get('/salesman-performance', getSalesmanPerformance);
router.get('/inventory-snapshot', getInventorySnapshot);
router.get('/stock-integrity', authorize('admin'), getStockIntegrity);

module.exports = router;
