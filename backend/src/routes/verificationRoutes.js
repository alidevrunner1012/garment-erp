const router = require('express').Router();
const { protect, authorize } = require('../middleware/auth');
const { verifyOrderHandler } = require('../controllers/verificationController');
router.use(protect, authorize('admin'));
router.post('/:orderId', verifyOrderHandler);
module.exports = router;
