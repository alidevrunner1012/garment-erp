const router = require('express').Router();
const { protect, authorize } = require('../middleware/auth');
const { scanStockIn, confirmStockInHandler, stockInHistory } = require('../controllers/stockInController');

router.use(protect, authorize('admin'));
router.post('/scan', scanStockIn);
router.post('/confirm', confirmStockInHandler);
router.get('/history', stockInHistory);

module.exports = router;
