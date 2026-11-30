const Counter = require('./counter');

/**
 * Atomically allocates a document or block sequence inside the caller's MongoDB session.
 */
const allocateNumber = async ({ key, width = 4, prefix = '', session }) => {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, session },
  );
  return `${prefix}${String(counter.sequence).padStart(width, '0')}`;
};

const reserveBlock = async ({ key, count, session }) => {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Count must be a positive integer');
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { sequence: count } },
    { new: true, upsert: true, session },
  );
  return {
    start: counter.sequence - count + 1,
    end: counter.sequence,
  };
};

module.exports = { allocateNumber, reserveBlock };
