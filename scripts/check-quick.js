const path = require('path');
const { spawnSync } = require('child_process');
const { root } = require('./localConfig');

const npmCli = process.env.npm_execpath;
const runNpm = (args, cwd = root, env = process.env) => {
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const commandArgs = npmCli ? [npmCli, ...args] : args;
  const result = spawnSync(command, commandArgs, {
    cwd,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32' && !npmCli,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm ${args.join(' ')} failed with exit code ${result.status}`);
};

try {
  runNpm(['run', 'lint'], path.join(root, 'backend'));
  runNpm(['run', 'test:characterization'], path.join(root, 'backend'));
  runNpm(['test'], path.join(root, 'backend'));
  runNpm(['run', 'build'], path.join(root, 'frontend'), {
    ...process.env,
    NODE_ENV: 'production',
  });
  console.log('Quick checks passed.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
