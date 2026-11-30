const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const factoryDir = path.join(root, 'src/modules/factory');
const sharedDir = path.join(root, 'src/modules/shared');

const files = [];
const walk = (directory) => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
  }
};
walk(factoryDir);

const violations = [];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/require\(['"]([^'"]+)['"]\)/);
    if (!match || !match[1].startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), match[1]);
    if (target.startsWith(factoryDir + path.sep) || target.startsWith(sharedDir + path.sep) ||
      target.startsWith(path.join(root, 'src/modules/factory')) ||
      target.startsWith(path.join(root, 'src/modules/shared'))) continue;
    if (target.startsWith(path.join(root, 'src') + path.sep)) {
      violations.push(`${path.relative(root, file)}: ${line.trim()}`);
    }
  }
}

if (violations.length) {
  console.error('Boundary violations:\n' + violations.join('\n'));
  process.exit(1);
}
console.log('Boundary check passed');
