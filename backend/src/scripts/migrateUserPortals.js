require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');
const User = require('../models/User');

const apply = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;

const migrate = async () => {
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  try {
    const missingPortals = await User.countDocuments({ portals: { $exists: false } });
    const missingFactoryRoles = await User.countDocuments({ factory_roles: { $exists: false } });
    const missingTokenVersion = await User.countDocuments({ token_version: { $exists: false } });

    console.log(JSON.stringify({
      mode: apply ? 'apply' : 'dry-run',
      missingPortals,
      missingFactoryRoles,
      missingTokenVersion,
      reminder: 'Back up the database before running with --apply.',
    }));

    if (apply) {
      await User.updateMany(
        { portals: { $exists: false } },
        { $set: { portals: ['warehouse'] } },
      );
      await User.updateMany(
        { factory_roles: { $exists: false } },
        { $set: { factory_roles: [] } },
      );
      await User.updateMany(
        { token_version: { $exists: false } },
        { $set: { token_version: 0 } },
      );
    }
  } finally {
    await mongoose.disconnect();
  }
};

migrate().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
