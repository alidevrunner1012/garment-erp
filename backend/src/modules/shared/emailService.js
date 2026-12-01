const mongoose = require('mongoose');
const { parseLocalMongoUri } = require('../../../../scripts/localConfig');

const sendEmail = async ({ to, subject, text, category = 'general', metadata = {}, isDemo = false }) => {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Email delivery is not configured outside local development');
  }
  parseLocalMongoUri(process.env.MONGODB_URI);
  if (mongoose.connection.readyState !== 1) throw new Error('Local email outbox requires a connected database');
  if (!to || !subject || !text) throw new Error('Email recipient, subject and text are required');

  const result = await mongoose.connection.db.collection('dev_outbox').insertOne({
    to,
    subject,
    text,
    category,
    metadata,
    delivery: 'dev_outbox',
    is_demo: isDemo,
    created_at: new Date(),
  });
  return { id: result.insertedId, delivery: 'dev_outbox' };
};

module.exports = { sendEmail };
