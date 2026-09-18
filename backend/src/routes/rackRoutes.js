const router = require('express').Router();
const { getRacks, createRack, updateRack, deleteRack, getRackVariants } = require('../controllers/rackController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/', getRacks);
router.get('/:id/variants', getRackVariants);
router.post('/', authorize('admin'), createRack);
router.patch('/:id', authorize('admin'), updateRack);
router.delete('/:id', authorize('admin'), deleteRack);

module.exports = router;
