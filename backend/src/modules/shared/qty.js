const toBaseQty = (value, scale) => {
  if (!Number.isSafeInteger(scale) || scale < 1) throw new TypeError('Scale must be a positive integer');
  if (typeof value !== 'number' && typeof value !== 'string') throw new TypeError('Quantity must be numeric');
  const qty = Math.round(Number(value) * scale);
  if (!Number.isSafeInteger(qty) || qty < 0) throw new RangeError('Quantity is outside integer base-unit range');
  return qty;
};

const fromBaseQty = (value, scale) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Base quantity must be a non-negative integer');
  if (!Number.isSafeInteger(scale) || scale < 1) throw new TypeError('Scale must be a positive integer');
  return value / scale;
};

const ensureAtMost = (actual, eligible) => {
  if (!Number.isSafeInteger(actual) || !Number.isSafeInteger(eligible)) throw new TypeError('Quantities must be integers');
  if (actual > eligible) {
    const error = new Error('Quantity exceeds eligible quantity');
    error.statusCode = 409;
    error.code = 'QTY_EXCEEDS_ELIGIBLE';
    throw error;
  }
};

module.exports = { toBaseQty, fromBaseQty, ensureAtMost };
