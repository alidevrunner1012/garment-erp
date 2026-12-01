const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const localEnvPath = path.join(root, '.env.local');
const localEnvExamplePath = path.join(root, '.env.local.example');
const frontendEnvPath = path.join(root, 'frontend', '.env.local');
const frontendEnvExamplePath = path.join(root, 'frontend', '.env.example');
const runtimePath = path.join(root, '.local', 'runtime.json');

const parseEnv = (content) => Object.fromEntries(
  content.split(/\r?\n/).flatMap((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return [];
    const separator = trimmed.indexOf('=');
    if (separator < 1) return [];
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return [[key, value]];
  }),
);

const loadConfig = () => {
  const defaults = fs.existsSync(localEnvExamplePath)
    ? parseEnv(fs.readFileSync(localEnvExamplePath, 'utf8'))
    : {};
  const fileValues = fs.existsSync(localEnvPath)
    ? parseEnv(fs.readFileSync(localEnvPath, 'utf8'))
    : defaults;
  return { ...defaults, ...fileValues, ...process.env };
};

const ensureLocalFiles = () => {
  if (!fs.existsSync(localEnvPath)) {
    fs.copyFileSync(localEnvExamplePath, localEnvPath, fs.constants.COPYFILE_EXCL);
  }
  if (!fs.existsSync(frontendEnvPath)) {
    fs.copyFileSync(frontendEnvExamplePath, frontendEnvPath, fs.constants.COPYFILE_EXCL);
  }
};

const parseLocalMongoUri = (uri) => {
  if (!uri) throw new Error('MONGODB_URI is required in .env.local');
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGODB_URI must be a valid local MongoDB URI');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'mongodb:' ||
    !['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error('Local commands refuse non-local or credentialed MongoDB URIs');
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (!database || database.includes('/')) throw new Error('MONGODB_URI must name one local database');
  return { database, port: Number(parsed.port) || 27017 };
};

const makeLocalMongoUri = (port, database) => `mongodb://127.0.0.1:${port}/${encodeURIComponent(database)}?replicaSet=rs0`;

const readRuntime = () => {
  try {
    return JSON.parse(fs.readFileSync(runtimePath, 'utf8'));
  } catch {
    return null;
  }
};

const writeRuntime = (runtime) => {
  fs.mkdirSync(path.dirname(runtimePath), { recursive: true });
  fs.writeFileSync(runtimePath, `${JSON.stringify(runtime, null, 2)}\n`, { mode: 0o600 });
};

module.exports = {
  root,
  localEnvPath,
  frontendEnvPath,
  runtimePath,
  ensureLocalFiles,
  loadConfig,
  makeLocalMongoUri,
  parseLocalMongoUri,
  readRuntime,
  writeRuntime,
};
