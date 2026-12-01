const path = require('path');

const backend = path.resolve(__dirname, '../backend');
const { MongoMemoryReplSet } = require(require.resolve('mongodb-memory-server', { paths: [backend] }));

const port = Number(process.argv[2]);
const dbPath = path.resolve(process.argv[3]);

(async () => {
  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ port, dbPath, ip: '127.0.0.1', storageEngine: 'wiredTiger' }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  console.log(`Embedded local replica set listening on ${replSet.getUri()}`);
  const stop = async () => {
    await replSet.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => {}, 60_000);
})().catch((error) => {
  console.error(`Unable to start embedded MongoDB: ${error.message}`);
  process.exit(1);
});
