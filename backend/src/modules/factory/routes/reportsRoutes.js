const router = require('express').Router();
const { protect, requirePortal } = require('../../shared/auth/guards');
const reportRegistry = require('../reports/registry');
const { getPoPipeline, getDelayedPOs } = require('../services/metrics.service');

router.use(protect, requirePortal('factory'));

router.get('/registry', (req, res) => {
  res.json({ success: true, reports: reportRegistry });
});

router.get('/pipeline', async (req, res, next) => {
  try {
    res.json({
      success: true,
      pipeline: await getPoPipeline(),
      delayedPos: await getDelayedPOs(),
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
