const router = require('express').Router();
const { getPublicPortals } = require('./featureFlags');

router.get('/portals', async (req, res, next) => {
  try {
    res.json({ success: true, portals: await getPublicPortals() });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
