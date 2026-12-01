const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const readline = require('readline/promises');
const { stdin, stdout } = require('process');
const {
  root,
  makeLocalMongoUri,
  parseLocalMongoUri,
  readRuntime,
  writeRuntime,
  loadConfig,
} = require('./localConfig');

const backend = path.join(root, 'backend');
const localDir = path.join(root, '.local');
const dockerCompose = path.join(root, 'docker-compose.local.yml');
const mongoose = require(require.resolve('mongoose', { paths: [backend] }));

const isAvailable = (port) => new Promise((resolve) => {
  const server = net.createServer();
  server.once('error', () => resolve(false));
  server.once('listening', () => server.close(() => resolve(true)));
  server.listen(port, '127.0.0.1');
});

const inspectPort = async (port) => {
  const uri = `mongodb://127.0.0.1:${port}/admin?directConnection=true`;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 1200, connectTimeoutMS: 1200 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return { reachable: true, replicaSet: hello.setName || null, primary: Boolean(hello.isWritablePrimary) };
  } catch {
    return { reachable: false };
  } finally {
    if (mongoose.connection.readyState) await mongoose.disconnect().catch(() => {});
  }
};

const choosePort = async (requestedPort) => {
  for (let port = requestedPort; port < requestedPort + 100; port += 1) {
    const mongo = await inspectPort(port);
    if (mongo.reachable) {
      if (mongo.replicaSet === 'rs0' && mongo.primary) return { port, existing: true };
      continue;
    }
    if (await isAvailable(port)) return { port, existing: false };
  }
  throw new Error(`No available local MongoDB port found near ${requestedPort}`);
};

const waitForMongo = async (port, timeoutMs = 30_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await inspectPort(port);
    if (status.reachable) return status;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`MongoDB did not become available on port ${port}`);
};

const initializeReplicaSet = async (port) => {
  await waitForMongo(port);
  await mongoose.connect(`mongodb://127.0.0.1:${port}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 3000,
  });
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) {
      await mongoose.connection.db.admin().command({
        replSetInitiate: {
          _id: 'rs0',
          members: [{ _id: 0, host: `127.0.0.1:${port}` }],
        },
      });
    } else if (hello.setName !== 'rs0') {
      throw new Error(`MongoDB on port ${port} belongs to replica set ${hello.setName}, not rs0`);
    }
  } finally {
    await mongoose.disconnect();
  }

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const status = await inspectPort(port);
    if (status.replicaSet === 'rs0' && status.primary) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Replica set rs0 did not elect a primary on port ${port}`);
};

const checkTransactionAbort = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  const collectionName = `local_runtime_probe_${process.pid}_${Date.now()}`;
  await db.createCollection(collectionName);
  const collection = db.collection(collectionName);
  const id = `${process.pid}-${Date.now()}`;
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    await collection.insertOne({ _id: id, created_at: new Date() }, { session });
    await session.abortTransaction();
    if (await collection.findOne({ _id: id })) throw new Error('MongoDB transaction abort did not roll back its write');
  } finally {
    await session.endSession();
    await db.dropCollection(collectionName).catch(() => {});
    await mongoose.disconnect();
  }
};

const binaryAvailable = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;

const startDetached = (command, args, logPath, options = {}) => {
  const logFd = fs.openSync(logPath, 'a');
  const child = spawn(command, args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', logFd, logFd],
    env: { ...process.env, ...options.env },
  });
  child.once('error', (error) => {
    console.error(`Unable to start ${command}: ${error.message}`);
  });
  child.unref();
  return child;
};

const startDatabase = async () => {
  const { database, port: requestedPort } = parseLocalMongoUri(loadConfig().MONGODB_URI);
  fs.mkdirSync(localDir, { recursive: true });
  const { port, existing } = await choosePort(requestedPort);
  const uri = makeLocalMongoUri(port, database);
  const previous = readRuntime();

  if (existing) {
    await initializeReplicaSet(port);
    await checkTransactionAbort(uri);
    const runtime = {
      managed: Boolean(previous?.managed && previous.port === port),
      mode: previous?.port === port ? previous.mode : 'existing-local-replica-set',
      port,
      database,
      uri,
      pid: previous?.port === port ? previous.pid : null,
      started_at: previous?.port === port ? previous.started_at : new Date().toISOString(),
      transaction_abort_verified: true,
      ...(previous?.port === port ? {
        api_port: previous.api_port || null,
        web_port: previous.web_port || null,
        web_url: previous.web_url || null,
      } : {}),
    };
    writeRuntime(runtime);
    console.log(JSON.stringify({ mode: runtime.mode, uri, transaction_abort_verified: true }));
    return runtime;
  }

  const dbPath = path.join(localDir, port === 27017 ? 'mongo' : `mongo-${port}`);
  fs.mkdirSync(dbPath, { recursive: true });
  const logPath = path.join(localDir, 'mongo.log');
  let child;
  let mode;
  if (binaryAvailable('mongod', ['--version'])) {
    mode = 'mongod';
    child = startDetached('mongod', [
      '--replSet', 'rs0',
      '--bind_ip', '127.0.0.1',
      '--port', String(port),
      '--dbpath', dbPath,
    ], logPath);
  } else if (binaryAvailable('docker', ['compose', 'version'])) {
    mode = 'docker';
    const result = spawnSync('docker', ['compose', '-f', dockerCompose, 'up', '-d'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, LOCAL_DB_PORT: String(port) },
    });
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Docker MongoDB startup failed');
  } else {
    mode = 'embedded';
    child = startDetached(process.execPath, [
      path.join(__dirname, 'embeddedMongo.js'),
      String(port),
      dbPath,
    ], logPath);
  }

  try {
    await initializeReplicaSet(port);
    await checkTransactionAbort(uri);
  } catch (error) {
    if (child?.pid) process.kill(child.pid, 'SIGTERM');
    throw error;
  }

  const runtime = {
    managed: true,
    mode,
    port,
    database,
    uri,
    pid: child?.pid || null,
    started_at: new Date().toISOString(),
    transaction_abort_verified: true,
    ...(previous?.port === port ? {
      api_port: previous.api_port || null,
      web_port: previous.web_port || null,
      web_url: previous.web_url || null,
    } : {}),
  };
  writeRuntime(runtime);
  console.log(JSON.stringify({ mode, uri, transaction_abort_verified: true }));
  return runtime;
};

const stopDatabase = async () => {
  const runtime = readRuntime();
  if (!runtime?.managed) {
    console.log('No managed local MongoDB instance is recorded; leaving existing databases untouched.');
    return;
  }
  if (runtime.mode === 'docker') {
    const result = spawnSync('docker', ['compose', '-f', dockerCompose, 'stop', 'mongo'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Unable to stop local Docker MongoDB');
  } else if (runtime.pid) {
    try {
      await mongoose.connect(`mongodb://127.0.0.1:${runtime.port}/admin?directConnection=true`, {
        serverSelectionTimeoutMS: 1500,
      });
      await mongoose.connection.db.admin().command({ shutdown: 1 });
    } catch {
      if (mongoose.connection.readyState) await mongoose.disconnect().catch(() => {});
    }
    try {
      process.kill(runtime.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  if (mongoose.connection.readyState) await mongoose.disconnect().catch(() => {});
  await waitUntilStopped(runtime.port);
  fs.unlinkSync(path.join(localDir, 'runtime.json'));
  console.log(`Stopped managed local MongoDB on port ${runtime.port}; database files were preserved.`);
};

const waitUntilStopped = async (port) => {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (await isAvailable(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`MongoDB still appears to be listening on port ${port}`);
};

const resetDatabase = async () => {
  const config = loadConfig();
  const { database } = parseLocalMongoUri(config.MONGODB_URI);
  const runtime = await startDatabase();
  const uri = makeLocalMongoUri(runtime.port, database);
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question(`Type RESET ${database} to erase only the local ${database} database: `);
    if (answer !== `RESET ${database}`) {
      console.log('Reset cancelled. No data was changed.');
      return;
    }
  } finally {
    prompt.close();
  }
  parseLocalMongoUri(uri);
  await mongoose.connect(uri);
  try {
    await mongoose.connection.dropDatabase();
    console.log(`Dropped local database ${database}. Local MongoDB files and other databases were preserved.`);
  } finally {
    await mongoose.disconnect();
  }
};

const commands = { start: startDatabase, stop: stopDatabase, reset: resetDatabase };
if (require.main === module) {
  const command = process.argv[2] || 'start';
  const action = commands[command];
  if (!action) {
    console.error(`Unknown database command: ${command}`);
    process.exit(1);
  }
  action().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { startDatabase, stopDatabase, resetDatabase };
