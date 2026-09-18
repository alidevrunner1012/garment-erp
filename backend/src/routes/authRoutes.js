const router = require('express').Router();
const { login, getMe, createUser, getUsers, updateUser } = require('../controllers/authController');
const { protect, authorize } = require('../middleware/auth');

router.post('/login', login);
router.get('/me', protect, getMe);
router.post('/users', protect, authorize('admin'), createUser);
router.get('/users', protect, authorize('admin'), getUsers);
router.patch('/users/:id', protect, authorize('admin'), updateUser);

module.exports = router;
