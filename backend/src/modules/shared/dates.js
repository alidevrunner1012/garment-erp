const APP_TZ = process.env.APP_TZ || 'Asia/Kolkata';

const toDateOnly = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError('Invalid date');
  return date.toISOString().slice(0, 10);
};

const startOfBusinessDayUtc = (dateOnly) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) throw new TypeError('Business date must use YYYY-MM-DD');
  return new Date(`${dateOnly}T00:00:00.000Z`);
};

const businessDayBoundsUtc = (dateOnly) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) throw new TypeError('Business date must use YYYY-MM-DD');
  const start = new Date(`${dateOnly}T18:30:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 1);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
};

const financialYear = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TZ,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year').value);
  const month = Number(parts.find((part) => part.type === 'month').value);
  const start = month >= 4 ? year : year - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};

module.exports = { APP_TZ, toDateOnly, startOfBusinessDayUtc, businessDayBoundsUtc, financialYear };
