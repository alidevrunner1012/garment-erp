const router = require('express').Router();
const { getOrders, getOrder, placeOrder, cancelOrderHandler, assignPicker, getPickerQueue } = require('../controllers/orderController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/picker-queue', authorize('admin', 'manager', 'picker'), getPickerQueue);
router.get('/', getOrders);
router.get('/:id', getOrder);
router.post('/', authorize('admin', 'salesman'), placeOrder);
router.patch('/:id/cancel', authorize('admin', 'manager'), cancelOrderHandler);
router.patch('/:id/assign-picker', authorize('admin', 'manager'), assignPicker);

module.exports = router;
