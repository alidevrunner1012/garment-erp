const router = require('express').Router();
const { getShortages, getShortageSummary, resolveShortage, getShortageStats } = require('../controllers/shortageController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/summary', getShortageSummary);
router.get('/stats', getShortageStats);
router.get('/', getShortages);
router.patch('/:id/resolve', authorize('admin', 'manager'), resolveShortage);

module.exports = router;
