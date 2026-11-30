const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

const keyFor = (req, username) => `${String(username || '').trim().toLowerCase()}|${req.ip || 'unknown'}`;

const isLocked = (req, username) => {
  const key = keyFor(req, username);
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.startedAt > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
};

const recordFailure = (req, username) => {
  const key = keyFor(req, username);
  const entry = failures.get(key);
  if (!entry || Date.now() - entry.startedAt > WINDOW_MS) {
    failures.set(key, { count: 1, startedAt: Date.now() });
  } else {
    entry.count += 1;
  }
};

const clearFailures = (req, username) => failures.delete(keyFor(req, username));
const clearLoginLockouts = () => failures.clear();

module.exports = { isLocked, recordFailure, clearFailures, clearLoginLockouts };
