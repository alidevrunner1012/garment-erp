const toPaise = (amount) => {
  if (typeof amount !== 'number' && typeof amount !== 'string') throw new TypeError('Amount must be numeric');
  const paise = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(paise)) throw new RangeError('Amount exceeds safe paise range');
  return paise;
};

const fromPaise = (paise) => {
  if (!Number.isSafeInteger(paise)) throw new TypeError('Paise must be a safe integer');
  return paise / 100;
};

const addPaise = (...amounts) => {
  if (!amounts.every(Number.isSafeInteger)) throw new TypeError('All amounts must be integer paise');
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (!Number.isSafeInteger(total)) throw new RangeError('Paise total exceeds safe range');
  return total;
};

module.exports = { toPaise, fromPaise, addPaise };
