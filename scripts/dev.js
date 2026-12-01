const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { root, ensureLocalFiles, loadConfig, readRuntime, writeRuntime } = require('./localConfig');
const { startDatabase } = require('./db');

const isAvailable = (port) => new Promise((resolve) => {
  const server = net.createServer();
  server.once('error', () => resolve(false));
  server.once('listening', () => server.close(() => resolve(true)));
  server.listen(port);
});

const chooseApiPort = async (requestedPort) => {
  for (let port = requestedPort; port < requestedPort + 100; port += 1) {
    if (await isAvailable(port)) return port;
  }
  throw new Error(`No API port is available near ${requestedPort}`);
};

const getLanAddress = () => {
  const interfaces = Object.values(os.networkInterfaces()).flat().filter(Boolean);
  const address = interfaces.find((entry) => (
    entry.family === 'IPv4' && !entry.internal && (
      entry.address.startsWith('10.') ||
      entry.address.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(entry.address)
    )
  ));
  if (!address) throw new Error('No private LAN IPv4 address was found for dev:lan');
  return address.address;
};

const prefixStream = (stream, label, destination) => {
  let pending = '';
  stream.on('data', (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) destination.write(`[${label}] ${line}\n`);
  });
  stream.on('end', () => {
    if (pending) destination.write(`[${label}] ${pending}\n`);
  });
};

const startProcess = (label, script, args, cwd, env) => {
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  prefixStream(child.stdout, label, process.stdout);
  prefixStream(child.stderr, label, process.stderr);
  child.once('error', (error) => console.error(`[${label}] ${error.message}`));
  return child;
};

const waitForPreflight = async (apiPort) => {
  const endpoint = `http://127.0.0.1:${apiPort}`;
  let health;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${endpoint}/api/health`);
      if (response.ok) {
        health = await response.json();
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!health) throw new Error('The local API did not start within 30 seconds');
  const [readyResponse, portalResponse] = await Promise.all([
    fetch(`${endpoint}/api/health/ready`),
    fetch(`${endpoint}/api/public/portals`),
  ]);
  const [ready, portals] = await Promise.all([readyResponse.json(), portalResponse.json()]);
  console.log(`Boot preflight: ${JSON.stringify({
    api: health.success ? 'online' : 'offline',
    database_mode: readRuntime()?.mode || 'unknown',
    replica_set: ready.checks?.replica_set ? 'ok' : 'not_ready',
    transaction_abort: readRuntime()?.transaction_abort_verified ? 'verified' : 'not_verified',
    indexes: ready.checks?.indexes ? 'ensured' : 'not_ready',
    migrations: ready.checks?.migrations ? 'applied' : 'pending',
    api_port: apiPort,
    web_port: Number(loadConfig().FRONTEND_PORT || 5173),
    portals: portals.portals || {},
  })}`);
};

const stopChildren = async (children) => {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null && child.pid) child.kill('SIGTERM');
  }
  await Promise.all(children.map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    setTimeout(resolve, 5000).unref();
  })));
};

(async () => {
  ensureLocalFiles();
  const config = loadConfig();
  const frontendPort = Number(config.FRONTEND_PORT || 5173);
  if (!await isAvailable(frontendPort)) {
    throw new Error(`Frontend port ${frontendPort} is already in use; stop its owner or set FRONTEND_PORT.`);
  }
  const runtime = await startDatabase();
  const apiPort = await chooseApiPort(Number(config.PORT || 5000));
  const lanMode = process.argv.includes('--lan');
  const lanAddress = lanMode ? getLanAddress() : null;
  const host = lanMode ? '0.0.0.0' : '127.0.0.1';
  const webOrigin = lanMode
    ? `http://${lanAddress}:${frontendPort}`
    : `http://localhost:${frontendPort}`;
  const allowedOrigins = [webOrigin, `http://localhost:${frontendPort}`, `http://127.0.0.1:${frontendPort}`];
  const apiEnv = {
    ...config,
    NODE_ENV: 'development',
    MONGODB_URI: runtime.uri,
    PORT: String(apiPort),
    FRONTEND_URL: [...new Set(allowedOrigins)].join(','),
  };
  const webEnv = {
    ...process.env,
    VITE_API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
  };
  const children = [
    startProcess(
      'api',
      path.join(root, 'backend/node_modules/nodemon/bin/nodemon.js'),
      ['src/server.js'],
      path.join(root, 'backend'),
      apiEnv,
    ),
    startProcess(
      'web',
      path.join(root, 'frontend/node_modules/vite/bin/vite.js'),
      ['--host', host, '--port', String(frontendPort), '--strictPort'],
      path.join(root, 'frontend'),
      webEnv,
    ),
  ];

  writeRuntime({
    ...runtime,
    api_port: apiPort,
    web_port: frontendPort,
    web_url: `${webOrigin}/garment-erp/`,
  });
  console.log(`Local MongoDB (${runtime.mode}): ${runtime.uri}`);
  console.log(`API: http://localhost:${apiPort}/api/health`);
  console.log(`Web: ${webOrigin}/garment-erp/`);
  if (lanMode) console.log(`LAN API: http://${lanAddress}:${apiPort}/api/health`);
  await waitForPreflight(apiPort);

  let shuttingDown = false;
  const shutdown = async (exitCode) => {
    if (shuttingDown) return;
    shuttingDown = true;
    await stopChildren(children);
    const activeRuntime = readRuntime();
    if (activeRuntime) writeRuntime({ ...activeRuntime, api_port: null, web_port: null, web_url: null });
    process.exitCode = exitCode;
  };
  process.on('SIGINT', () => { shutdown(0); });
  process.on('SIGTERM', () => { shutdown(0); });
  const unexpectedExit = await Promise.race(children.map((child) => new Promise((resolve) => {
    child.once('exit', (code) => resolve({ child, code }));
  })));
  if (!shuttingDown) {
    console.error(`[local] ${unexpectedExit.child.pid} exited with code ${unexpectedExit.code}`);
    await shutdown(unexpectedExit.code || 1);
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
