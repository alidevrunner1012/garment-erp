const { spawnSync } = require('child_process');
const path = require('path');
const { root, loadConfig, parseLocalMongoUri } = require('./localConfig');
const { startDatabase } = require('./db');

const main = async () => {
  const config = loadConfig();
  parseLocalMongoUri(config.MONGODB_URI);
  const runtime = await startDatabase();
  const env = {
    ...config,
    NODE_ENV: 'development',
    MONGODB_URI: runtime.uri,
  };
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const args = npmCli
    ? [npmCli, '--prefix', 'backend', 'run', 'seed:demo', '--', ...process.argv.slice(2)]
    : ['--prefix', 'backend', 'run', 'seed:demo', '--', ...process.argv.slice(2)];
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32' && !npmCli,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Demo seed exited with code ${result.status}`);
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
