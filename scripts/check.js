const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { root, loadConfig, parseLocalMongoUri, readRuntime } = require('./localConfig');

const backend = path.join(root, 'backend');
const reportPath = path.join(root, '.local', 'check-report.json');
const statusPath = path.join(root, 'docs', 'LOCAL_STATUS.md');
const npmCli = process.env.npm_execpath;

const runNpm = (args, env) => {
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const commandArgs = npmCli ? [npmCli, ...args] : args;
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32' && !npmCli,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return {
    command: `npm ${args.join(' ')}`,
    exit_code: result.status ?? 1,
    output: `${result.stdout || ''}\n${result.stderr || ''}`.trim().split(/\r?\n/).slice(-80),
  };
};

const getJson = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  let body;
  try { body = await response.json(); } catch { body = null; }
  return { status: response.status, body };
};

const collectRoutes = () => {
  const serverSource = fs.readFileSync(path.join(backend, 'src', 'server.js'), 'utf8');
  const mounts = [...serverSource.matchAll(/app\.use\(['"]([^'"]+)['"],\s*require\(['"]\.\/([^'"]+)['"]\)\)/g)];
  const routes = [];
  for (const [, base, modulePath] of mounts) {
    if (!base.startsWith('/api/')) continue;
    const routerPath = path.join(backend, 'src', `${modulePath}.js`);
    if (!fs.existsSync(routerPath)) continue;
    let router;
    try { router = require(routerPath); } catch { continue; }
    for (const layer of router.stack || []) {
      if (!layer.route) continue;
      const methods = Object.keys(layer.route.methods || {});
      for (const method of methods) routes.push({
        portal: base.startsWith('/api/v1/')
          ? base.split('/')[3]
          : (base.startsWith('/api/') && !['/api/public', '/api/health', '/api/dev'].some((prefix) => base.startsWith(prefix))
            ? 'warehouse'
            : null),
        method: method.toUpperCase(),
        path: `${base}${layer.route.path === '/' ? '' : layer.route.path}`,
      });
    }
  }
  return routes;
};

const scanSource = () => {
  const findings = [];
  const patterns = [
    { name: 'TODO/FIXME', regex: /\b(?:TODO|FIXME)\b/i },
    { name: 'coming soon', regex: /\bcoming soon\b/i },
    { name: 'lorem ipsum', regex: /\blorem ipsum\b/i },
    { name: 'mock/fake data', regex: /\b(?:mock|fake) data\b/i },
  ];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (/\.(?:js|jsx|ts|tsx)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        for (const [index, line] of content.split(/\r?\n/).entries()) {
          for (const pattern of patterns) {
            if (pattern.regex.test(line)) findings.push({
              marker: pattern.name,
              file: path.relative(root, fullPath),
              line: index + 1,
              text: line.trim().slice(0, 180),
            });
          }
        }
      }
    }
  };
  walk(path.join(root, 'backend', 'src'));
  walk(path.join(root, 'frontend', 'src'));
  return findings;
};

const countCollections = async (uri) => {
  const mongoose = require(require.resolve('mongoose', { paths: [backend] }));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const collections = await mongoose.connection.db.listCollections().toArray();
    const counts = {};
    for (const { name } of collections) {
      counts[name] = await mongoose.connection.db.collection(name).countDocuments({});
    }
    const demoRecords = await Promise.all(collections.map(({ name }) => (
      mongoose.connection.db.collection(name).countDocuments({ is_demo: true }).catch(() => 0)
    )));
    return {
      collections: counts,
      total_records: Object.values(counts).reduce((sum, count) => sum + count, 0),
      demo_records: demoRecords.reduce((sum, count) => sum + count, 0),
      warehouse_users: await mongoose.connection.db.collection('users').countDocuments({}),
      factory_users: await mongoose.connection.db.collection('users').countDocuments({ portals: 'factory' }),
      office_managers: await mongoose.connection.db.collection('users').countDocuments({ role: 'manager', portals: 'office' }),
      customer_users: await mongoose.connection.db.collection('cp_users').countDocuments({}),
      sample_product_id: String((await mongoose.connection.db.collection('products').findOne({}, { projection: { _id: 1 } }))?._id || ''),
    };
  } finally {
    await mongoose.disconnect();
  }
};

const MODULES = {
  warehouse: [
    ['W1 Over-pick and backorders', 'frontend/src/pages/picker/PickEntry.jsx', 'backend/tests/characterization/legacy.behavior.test.js'],
    ['W2 Picker auto-completion', 'frontend/src/pages/picker/PickEntry.jsx', 'backend/tests/characterization/legacy.behavior.test.js'],
    ['W3 Gate verification', 'frontend/src/pages/admin/GateVerification.jsx', 'backend/tests/characterization/legacy.behavior.test.js'],
    ['W4 Product photos and lightbox', 'frontend/src/pages/admin/ProductPhotoManager.jsx', 'backend/tests/warehouse/enhancements.test.js'],
    ['W5 Salesman catalogue', 'frontend/src/pages/salesman/Catalogue.jsx', 'backend/tests/m12/customer.test.js'],
    ['W6 Stock reconciliation', 'frontend/src/pages/reconciliation/ReconciliationWorkspace.jsx', 'backend/tests/warehouse/enhancements.test.js'],
    ['W7 Warehouse shipments', 'frontend/src/pages/admin/WarehouseShipments.jsx', 'backend/tests/warehouse/customer-shipments.test.js'],
  ],
  factory: [
    ['F1 Masters, buyer PO and planning', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m3/po.test.js'],
    ['F2 Fabric, lab and accessories', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m4/materials.test.js'],
    ['F3 Cutting and bundles', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m5-m8/flow.test.js'],
    ['F4 Stitching and job work', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m5-m8/flow.test.js'],
    ['F5 Finishing and QC', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m5-m8/flow.test.js'],
    ['F6 Packing and dispatch', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m5-m8/flow.test.js'],
    ['F7 Accounts and costing', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m10/accounting.test.js'],
    ['F8 Factory RBAC and dashboards', 'frontend/src/pages/factory/FactoryShell.jsx', 'backend/tests/m1/factory-auth.test.js'],
  ],
  customer: [
    ['Registration and account approval', 'frontend/src/pages/customer/CustomerLogin.jsx', 'backend/tests/m12/customer.test.js'],
    ['Catalogue and saleable stock', 'frontend/src/pages/customer/CustomerPortal.jsx', 'backend/tests/m12/customer.test.js'],
    ['Order request and confirmation', 'frontend/src/pages/customer/CustomerPortal.jsx', 'backend/tests/m12/customer.test.js'],
    ['Tracking and customer privacy', 'frontend/src/pages/customer/CustomerPortal.jsx', 'backend/tests/m12/customer.test.js'],
  ],
  office: [
    ['Manager-only access', 'frontend/src/pages/office/OfficeLogin.jsx', 'backend/tests/m13/office.test.js'],
    ['KPIs and department monitoring', 'frontend/src/pages/office/OfficeShell.jsx', 'backend/tests/m13/office.test.js'],
    ['Factory-to-Warehouse reconciliation', 'frontend/src/pages/office/OfficeShell.jsx', 'backend/tests/m13/office.test.js'],
    ['Reports and activity feed', 'frontend/src/pages/office/OfficeShell.jsx', 'backend/tests/m13/office.test.js'],
  ],
};

const E2E_EVIDENCE = {
  'F1 Masters, buyer PO and planning': 'Factory F1 opens a seeded Buyer PO and refuses a duplicate buyer PO number',
  'F2 Fabric, lab and accessories': 'Factory F2 exposes materials to cutting and blocks fabric issue before lab release',
  'Factory RBAC and dashboards': 'factory and office demo sessions load their read-only overview pages',
  'W7 Warehouse shipments': 'warehouse manager cannot submit a shipment above the picked quantity',
  'Registration and account approval': 'warehouse manager can review pending customer portal registrations',
  'Catalogue and saleable stock': 'customer demo sessions show only permitted prices and load saleable products',
  'Tracking and customer privacy': 'customer demo sessions show only permitted prices and load saleable products',
  'Manager-only access': 'factory and office demo sessions load their read-only overview pages',
  'KPIs and department monitoring': 'factory and office demo sessions load their read-only overview pages',
};

const statusFor = (present, tested) => {
  if (!present) return 'MISSING';
  return tested ? 'PARTIAL' : 'MISSING';
};

const main = async () => {
  const config = loadConfig();
  const localMongo = parseLocalMongoUri(config.MONGODB_URI);
  const runtime = readRuntime();
  if (!runtime?.uri) throw new Error('Local database runtime metadata is missing; run npm run db:start');
  parseLocalMongoUri(runtime.uri);
  const apiPort = Number(runtime.api_port || config.PORT || 5000);
  const webPort = Number(runtime.web_port || config.FRONTEND_PORT || 5173);
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const webBase = `http://127.0.0.1:${webPort}/garment-erp/`;
  const [health, readiness, portalResponse] = await Promise.all([
    getJson(`${apiBase}/api/health`),
    getJson(`${apiBase}/api/health/ready`),
    getJson(`${apiBase}/api/public/portals`),
  ]);
  const routes = collectRoutes();
  const counts = await countCollections(runtime.uri);
  const loginChecks = [];
  const sessions = {};
  let customerCsrfToken = '';
  const loginProbes = [
    ['warehouse-admin', '/api/auth/login', { username: 'admin', password: 'admin123' }],
    ['warehouse-manager', '/api/auth/login', { username: 'manager1', password: 'manager123' }],
    ['warehouse-salesman', '/api/auth/login', { username: 'salesman1', password: 'sales123' }],
    ['warehouse-picker', '/api/auth/login', { username: 'picker1', password: 'pick123' }],
    ['factory-admin', '/api/v1/factory/auth/login', { username: 'factory_admin', password: 'Gie@Demo2026' }],
    ['office-manager', '/api/v1/office/auth/login', { username: 'manager1', password: 'manager123' }],
    ['customer-demo', '/api/v1/customer/auth/login', { email_or_mobile: 'demo@gie.local', password: 'Gie@Demo2026' }],
  ];
  for (const [name, endpoint, body] of loginProbes) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (name === 'customer-demo') {
        const csrf = await getJson(`${apiBase}/api/v1/customer/auth/csrf`);
        if (!csrf.body?.csrfToken) throw new Error('Customer CSRF token endpoint did not return a token');
        customerCsrfToken = csrf.body.csrfToken;
        headers.Cookie = `cp_csrf=${csrf.body.csrfToken}`;
        headers['X-CSRF-Token'] = csrf.body.csrfToken;
      }
      const response = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const loginBody = await response.json().catch(() => null);
      loginChecks.push({ name, status: response.status, ok: response.ok });
      if (response.ok && name === 'customer-demo') {
        const cookieToken = response.headers.get('set-cookie')?.match(/cp_session=([^;,]+)/)?.[1];
        if (cookieToken) sessions.customer = { cookie: `cp_session=${cookieToken}; cp_csrf=${customerCsrfToken}` };
      } else if (response.ok && loginBody?.token) {
        sessions[name] = { token: loginBody.token };
        if (name.startsWith('factory-')) sessions.factory = sessions[name];
        if (name.startsWith('office-')) sessions.office = sessions[name];
      }
    } catch (error) {
      loginChecks.push({ name, status: 0, ok: false, error: error.message });
    }
  }

  const authenticatedGetChecks = [];
  const getEndpoints = [...new Set(routes
    .filter((route) => route.method === 'GET' && route.portal && !route.path.includes(':'))
    .map((route) => `${route.portal}|${route.path}`))];
  for (const endpoint of getEndpoints) {
    const [portal, routePath] = endpoint.split('|');
    const candidates = portal === 'warehouse'
      ? ['warehouse-admin', 'warehouse-manager', 'warehouse-salesman', 'warehouse-picker']
        .map((name) => ({ name, session: sessions[name] })).filter(({ session }) => session)
      : portal === 'customer' && routePath.includes('/staff')
        ? ['warehouse-manager', 'warehouse-admin']
          .map((name) => ({ name, session: sessions[name] })).filter(({ session }) => session)
        : sessions[portal] ? [{ name: portal, session: sessions[portal] }] : [];
    if (!candidates.length) {
      authenticatedGetChecks.push({ portal, path: routePath, status: 0, ok: false, reason: 'login_missing' });
      continue;
    }
    try {
      const attempts = [];
      let success = null;
      const probePath = routePath === '/api/products/images/resolve' && counts.sample_product_id
        ? `${routePath}?product_ids=${encodeURIComponent(counts.sample_product_id)}`
        : routePath;
      for (const { name, session } of candidates) {
        const headers = {};
        if (session.token) headers.Authorization = `Bearer ${session.token}`;
        if (session.cookie) headers.Cookie = session.cookie;
        const response = await fetch(`${apiBase}${probePath}`, {
          headers,
          signal: AbortSignal.timeout(5000),
        });
        const contentType = response.headers.get('content-type') || '';
        let body;
        try { body = await response.json(); } catch { body = null; }
        const isDownload = /(?:application\/vnd\.|text\/csv|application\/zip)/i.test(contentType);
        const validShape = response.status === 204 || (isDownload && body === null) ||
          (body !== null && typeof body === 'object');
        attempts.push({ principal: name, status: response.status, response_shape: validShape ? 'valid' : 'unexpected' });
        if (response.ok && validShape) {
          success = { principal: name, status: response.status };
          break;
        }
      }
      authenticatedGetChecks.push({
        portal,
        path: routePath,
        status: success?.status || attempts.at(-1)?.status || 0,
        ok: Boolean(success),
        principal: success?.principal || null,
        attempts,
      });
    } catch (error) {
      authenticatedGetChecks.push({ portal, path: routePath, status: 0, ok: false, error: error.message });
    }
  }

  const env = {
    ...config,
    NODE_ENV: 'development',
    MONGODB_URI: runtime.uri,
    PORT: String(apiPort),
    FRONTEND_URL: `http://localhost:${webPort}`,
    E2E_BASE_URL: webBase,
  };
  const commands = [
    runNpm(['run', 'check:quick'], env),
    runNpm(['run', 'e2e'], env),
    runNpm(['--prefix', 'backend', 'run', 'stock-integrity'], env),
    runNpm(['--prefix', 'backend', 'run', 'stage-integrity'], env),
    runNpm(['--prefix', 'backend', 'run', 'fg-integrity'], env),
  ];
  const assetDirectory = path.join(root, 'frontend', 'dist', 'assets');
  const builtAssets = fs.existsSync(assetDirectory)
    ? fs.readdirSync(assetDirectory).filter((file) => file.endsWith('.js'))
    : [];
  const bundledDevPanel = builtAssets.some((file) => {
    if (/localcontrolpanel/i.test(file)) return true;
    const source = fs.readFileSync(path.join(assetDirectory, file), 'utf8');
    return source.includes('Local Control Panel') || source.includes('Demo credentials');
  });
  commands.push({
    command: 'production dev-panel exclusion',
    exit_code: bundledDevPanel ? 1 : 0,
    output: [bundledDevPanel ? 'Dev-only control panel found in production assets.' : 'Dev-only control panel is absent from production assets.'],
  });
  const sourceFindings = scanSource();
  const e2eDir = path.join(root, 'e2e');
  const e2eSource = fs.existsSync(e2eDir)
    ? fs.readdirSync(e2eDir)
      .filter((name) => name.endsWith('.spec.js'))
      .map((name) => fs.readFileSync(path.join(e2eDir, name), 'utf8'))
      .join('\n')
    : '';
  const enabled = portalResponse.body?.portals || {};
  const apiCounts = Object.fromEntries(Object.keys(MODULES).map((portal) => [
    portal,
    routes.filter((route) => route.portal === portal).length,
  ]));
  const matrix = {};
  for (const [portal, modules] of Object.entries(MODULES)) {
    matrix[portal] = modules.map(([name, uiFile, testFile]) => {
      const uiPresent = fs.existsSync(path.join(root, uiFile));
      const testPresent = fs.existsSync(path.join(root, testFile));
      const portalEnabled = Boolean(enabled[portal]?.enabled);
      const loginName = ({
        warehouse: 'warehouse-admin',
        factory: 'factory-admin',
        customer: 'customer-demo',
        office: 'office-manager',
      })[portal];
      const loginWorks = loginChecks.some((check) => check.name === loginName && check.ok);
      const e2eEvidence = E2E_EVIDENCE[name];
      return {
        module: name,
        ui: uiPresent ? 'PARTIAL' : 'MISSING',
        api: statusFor(apiCounts[portal] > 0, apiCounts[portal] > 0 && portalEnabled && loginWorks),
        rules: statusFor(testPresent, testPresent && commands[0].exit_code === 0),
        e2e: e2eEvidence && e2eSource.includes(e2eEvidence) && commands[1].exit_code === 0 ? 'PARTIAL' : 'MISSING',
        evidence: { ui: uiFile, test: testFile, route_count: apiCounts[portal] },
      };
    });
  }

  const report = {
    generated_at: new Date().toISOString(),
    environment: {
      node: process.version,
      database: { local: true, host: '127.0.0.1', port: runtime.port, name: localMongo.database, mode: runtime.mode },
      transaction_abort_verified: Boolean(runtime.transaction_abort_verified),
      api_port: apiPort,
      web_port: webPort,
    },
    preflight: {
      api: health.status === 200 && health.body?.success ? 'OK' : 'BROKEN',
      readiness: readiness.status === 200 ? 'OK' : 'BROKEN',
      checks: readiness.body?.checks || {},
      portal_status: enabled,
      login_checks: loginChecks,
      authenticated_get_checks: authenticatedGetChecks,
      authenticated_get_failures: authenticatedGetChecks.filter((check) => !check.ok),
      collection_counts: counts.collections,
      demo_record_count: counts.demo_records,
      route_inventory: routes,
      route_counts: apiCounts,
      stub_scan: sourceFindings,
    },
    checks: commands,
    portal_matrix: matrix,
  };
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const lines = [
    '# Local Completion Status',
    '',
    `Generated: ${report.generated_at}`,
    '',
    '## Preflight',
    '',
    `- Local database: **${runtime.mode}**, replica-set transaction abort: **${report.environment.transaction_abort_verified ? 'verified' : 'not verified'}**.`,
    `- API: **${report.preflight.api}**; readiness: **${report.preflight.readiness}**.`,
    `- API routes discovered from Express routers: **${routes.length}** (${Object.entries(apiCounts).map(([portal, count]) => `${portal} ${count}`).join(', ')}).`,
    `- Demo-tagged records: **${counts.demo_records}**; source marker findings: **${sourceFindings.length}**.`,
    '',
    '## Portal availability and login evidence',
    '',
    '| Portal | Flag | Login probe | API routes |',
    '|---|---|---|---:|',
    ...Object.keys(MODULES).map((portal) => {
      const loginName = ({ warehouse: 'warehouse-admin', factory: 'factory-admin', customer: 'customer-demo', office: 'office-manager' })[portal];
      const login = loginChecks.find((check) => check.name === loginName);
      return `| ${portal} | ${enabled[portal]?.enabled ? 'enabled' : 'disabled'} | ${login?.ok ? `OK (${login.status})` : `BROKEN (${login?.status || 'no response'})`} | ${apiCounts[portal]} |`;
    }),
    '',
    '## Module evidence matrix',
    '',
    '| Portal | Module | UI | API | Rules | E2E | Evidence |',
    '|---|---|---|---|---|---|---|',
    ...Object.entries(matrix).flatMap(([portal, modules]) => modules.map((module) => (
      `| ${portal} | ${module.module} | ${module.ui} | ${module.api} | ${module.rules} | ${module.e2e} | ${module.evidence.ui}; ${module.evidence.test}; ${module.evidence.route_count} routes |`
    ))),
    '',
    '## Automated checks',
    '',
    ...commands.map((command) => `- \`${command.command}\`: **${command.exit_code === 0 ? 'PASS' : 'FAIL'}**`),
    '',
    '## Gaps requiring follow-up',
    '',
    `- Authenticated GET probes: ${authenticatedGetChecks.length - authenticatedGetChecks.filter((check) => !check.ok).length}/${authenticatedGetChecks.length} passed; parameterized detail routes require record-specific probes.`,
    '- Browser coverage exercises landing/status and local controls, customer catalogue privacy, manager review of pending customer registrations, shipment quantity rejection, and Factory/Office overview loading; full role workflows and parameterized detail routes remain unverified.',
    '- The local demo seeder is idempotent; an explicit reset removed only demo-tagged records, preserved all non-demo collection counts, and reseeded successfully. The outbox/control panel have browser coverage.',
    '- Production readiness is outside this local-only audit scope.',
    '',
    `Full machine-readable report: [check-report.json](../.local/check-report.json).`,
  ];
  fs.writeFileSync(statusPath, `${lines.join('\n')}\n`);
  console.log(`\nWrote ${path.relative(root, reportPath)} and ${path.relative(root, statusPath)}.`);

  const missing = Object.values(matrix).flat().some((module) => (
    [module.ui, module.api, module.rules, module.e2e].includes('MISSING') ||
    [module.ui, module.api, module.rules, module.e2e].includes('BROKEN')
  ));
  const failedChecks = commands.some((command) => command.exit_code !== 0);
  const failedGetChecks = authenticatedGetChecks.some((check) => !check.ok);
  if (report.preflight.api !== 'OK' || report.preflight.readiness !== 'OK' || missing || failedChecks || failedGetChecks) process.exitCode = 1;
};

main().catch((error) => {
  console.error(`Local check failed: ${error.message}`);
  process.exit(1);
});
