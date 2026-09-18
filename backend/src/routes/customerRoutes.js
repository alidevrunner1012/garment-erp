const router = require('express').Router();
const { getCustomers, getCustomer, createCustomer, updateCustomer, getCustomerOrders } = require('../controllers/customerController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/', getCustomers);
router.get('/:id', getCustomer);
router.get('/:id/orders', getCustomerOrders);
router.post('/', authorize('admin', 'manager', 'salesman'), createCustomer);
router.patch('/:id', authorize('admin', 'manager'), updateCustomer);

module.exports = router;
