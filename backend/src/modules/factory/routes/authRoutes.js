const router = require('express').Router();
const { body } = require('express-validator');
const { protect, requirePortal } = require('../../shared/auth/guards');
const { validate, stripUnknown } = require('../../shared/validate');
const { factoryLogin, getFactoryMe } = require('../controllers/authController');

router.post('/login',
  stripUnknown(['username', 'password']),
  body('username').isString().trim().isLength({ min: 3, max: 30 }),
  body('password').isString().isLength({ min: 4, max: 200 }),
  validate,
  factoryLogin,
);
router.get('/me', protect, requirePortal('factory'), getFactoryMe);

module.exports = router;
