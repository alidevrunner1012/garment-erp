const router = require('express').Router();
const { submitPickHandler, getPickHistory, getOrderPickLogs, getPickerPerformance } = require('../controllers/pickController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/performance', authorize('admin', 'manager'), getPickerPerformance);
router.get('/history', authorize('admin', 'manager', 'picker'), getPickHistory);
router.get('/order/:orderId/logs', getOrderPickLogs);
router.post('/:orderId', authorize('admin', 'picker'), submitPickHandler);

module.exports = router;
