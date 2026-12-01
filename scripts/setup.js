const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { root, ensureLocalFiles, loadConfig } = require('./localConfig');
const { startDatabase } = require('./db');

const backend = path.join(root, 'backend');
const npmCli = process.env.npm_execpath;
const runNpm = (args, cwd = root, env = process.env) => {
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const commandArgs = npmCli ? [npmCli, ...args] : args;
  const result = spawnSync(command, commandArgs, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm ${args.join(' ')} failed with exit code ${result.status}`);
};

(async () => {
  ensureLocalFiles();
  const backendEnvPath = path.join(backend, '.env');
  if (!fs.existsSync(backendEnvPath)) {
    fs.copyFileSync(path.join(backend, '.env.example'), backendEnvPath, fs.constants.COPYFILE_EXCL);
  }

  runNpm(['install']);
  runNpm(['install', '--prefix', 'backend']);
  runNpm(['install', '--prefix', 'frontend']);
  runNpm(['exec', '--', 'playwright', 'install', 'chromium']);

  const runtime = await startDatabase();
  const env = {
    ...loadConfig(),
    NODE_ENV: 'development',
    MONGODB_URI: runtime.uri,
  };
  runNpm(['--prefix', 'backend', 'run', 'migrate:user-portals', '--', '--apply'], root, env);
  runNpm(['--prefix', 'backend', 'run', 'migrate:stock-ledger'], root, env);
  runNpm(['--prefix', 'backend', 'run', 'migrate:product-images'], root, env);
  runNpm(['--prefix', 'backend', 'run', 'migrate:versioned', '--', '--apply'], root, env);
  runNpm(['run', 'seed:demo'], root, env);

  console.log('Setup complete. Start the application with npm run dev.');
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
