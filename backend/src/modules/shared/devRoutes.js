const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { body } = require('express-validator');
const { validate, stripUnknown } = require('./validate');
const { getPublicPortals } = require('./featureFlags');

const router = express.Router();
const root = path.resolve(__dirname, '../../../../');
const reportPath = path.join(root, '.local', 'check-report.json');
const seedPath = path.join(root, 'backend', 'src', 'scripts', 'seedDemo.js');
const demoCredentials = [
  { portal: 'warehouse', username: 'admin', password: 'admin123', login: '/login' },
  { portal: 'warehouse', username: 'manager1', password: 'manager123', login: '/login' },
  { portal: 'warehouse', username: 'salesman1', password: 'sales123', login: '/login' },
  { portal: 'warehouse', username: 'picker1', password: 'pick123', login: '/login' },
  { portal: 'factory', username: 'factory_admin', password: 'Gie@Demo2026', login: '/factory/login' },
  { portal: 'office', username: 'manager1', password: 'manager123', login: '/office/login' },
  { portal: 'customer', username: 'demo@gie.local', password: 'Gie@Demo2026', login: '/customer/login' },
  { portal: 'customer', username: 'demo-unpriced@gie.local', password: 'Gie@Demo2026', login: '/customer/login' },
  { portal: 'customer', username: 'demo-pending@gie.local', password: 'Gie@Demo2026', login: '/customer/login', status: 'pending approval' },
];

const readReport = () => {
  try {
    return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

const runSeed = (reset) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [seedPath, ...(reset ? ['--reset'] : [])], {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  const timeout = setTimeout(() => {
    child.kill('SIGTERM');
    reject(new Error('Demo seeding did not finish within three minutes'));
  }, 180000);
  child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  child.once('error', (error) => {
    clearTimeout(timeout);
    reject(error);
  });
  child.once('close', (code) => {
    clearTimeout(timeout);
    if (code !== 0) {
      reject(new Error(`Demo seed exited with code ${code}: ${(stderr || stdout).slice(-2000)}`));
      return;
    }
    resolve({ output: stdout.trim() });
  });
});

router.get('/status', async (req, res, next) => {
  try {
    const collections = await req.app.locals.mongoDb.listCollections().toArray();
    const counts = await Promise.all(collections.map(async ({ name }) => ({
      name,
      records: await req.app.locals.mongoDb.collection(name).countDocuments({}),
      demo_records: await req.app.locals.mongoDb.collection(name).countDocuments({ is_demo: true }),
    })));
    const report = readReport();
    res.json({
      success: true,
      generated_at: report?.generated_at || null,
      portals: await getPublicPortals(),
      modules: report?.portal_matrix || {},
      collections: counts.sort((a, b) => a.name.localeCompare(b.name)),
      credentials: demoCredentials,
    });
  } catch (error) { next(error); }
});

router.get('/outbox', async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page || 1), 1);
    const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 100);
    const collection = req.app.locals.mongoDb.collection('dev_outbox');
    const [items, total] = await Promise.all([
      collection.find({}).sort({ created_at: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
      collection.countDocuments({}),
    ]);
    res.json({ success: true, items, total, page, limit });
  } catch (error) { next(error); }
});

router.post('/seed',
  stripUnknown(['reset']),
  body('reset').optional().isBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const result = await runSeed(req.body.reset === true);
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  },
);

module.exports = router;
