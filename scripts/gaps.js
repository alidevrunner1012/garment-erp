const fs = require('fs');
const path = require('path');
const { root, parseLocalMongoUri, readRuntime } = require('./localConfig');

const backend = path.join(root, 'backend');
const frontend = path.join(root, 'frontend', 'src');
const statusPath = path.join(root, 'docs', 'LOCAL_STATUS.md');
const inventoryPath = path.join(root, 'docs', 'GAP_FACTORY_CUSTOMER.md');

const walk = (directory) => {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(fullPath);
    return /\.(?:js|jsx)$/.test(entry.name) ? [fullPath] : [];
  });
};

const portalForMount = (mount) => {
  if (mount.startsWith('/api/v1/factory')) return 'Factory';
  if (mount.startsWith('/api/v1/customer')) return 'Customer';
  if (mount.startsWith('/api/v1/warehouse/shipments')) return 'Warehouse shipment add-on';
  return null;
};

const collectEndpoints = () => {
  const source = fs.readFileSync(path.join(backend, 'src', 'server.js'), 'utf8');
  const mounts = [...source.matchAll(/app\.use\(['"]([^'"]+)['"],\s*require\(['"]\.\/([^'"]+)['"]\)\)/g)];
  const endpoints = [];
  for (const [, mount, modulePath] of mounts) {
    const portal = portalForMount(mount);
    if (!portal) continue;
    const routerPath = path.join(backend, 'src', `${modulePath}.js`);
    if (!fs.existsSync(routerPath)) throw new Error(`Mounted router not found: ${routerPath}`);
    const router = require(routerPath);
    for (const layer of router.stack || []) {
      if (!layer.route) continue;
      const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const routePath of routePaths) {
        for (const method of Object.keys(layer.route.methods || {})) {
          if (method === 'head') continue;
          const suffix = routePath === '/' ? '' : `/${String(routePath).replace(/^\/+/, '')}`;
          endpoints.push({
            portal,
            method: method.toUpperCase(),
            path: `${mount.replace(/\/+$/, '')}${suffix}`.replace(/\/{2,}/g, '/'),
          });
        }
      }
    }
  }
  return endpoints.sort((left, right) => (
    left.portal.localeCompare(right.portal) ||
    left.path.localeCompare(right.path) ||
    left.method.localeCompare(right.method)
  ));
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const routePattern = (routePath) => {
  const segments = routePath.split('/').filter(Boolean).map((segment) => (
    segment.startsWith(':') ? '[^/\\s\'"`]+' : escapeRegex(segment)
  ));
  return new RegExp(`/${segments.join('/')}(?=[/?#\s'"\`]|$)`, 'i');
};

const sourceCallsEndpoint = (source, endpointPath) => {
  const exactCandidates = [
    endpointPath,
    endpointPath.replace(/^\/api(?=\/)/, ''),
  ];
  if (exactCandidates.some((candidate) => routePattern(candidate).test(source))) return true;

  const lastSlash = endpointPath.lastIndexOf('/');
  const prefix = endpointPath.slice(0, lastSlash + 1);
  const lastSegment = endpointPath.slice(lastSlash + 1);
  if (
    source.includes(prefix) &&
    new RegExp(`${escapeRegex(prefix)}\\$\\{[^}]+\\}`).test(source) &&
    new RegExp(`['"\`]${escapeRegex(lastSegment)}['"\`]`).test(source)
  ) return true;

  const bases = [...source.matchAll(/(?:const|let|var)\s+[\w$]+\s*=\s*['"`](\/[^'"`]*)['"`]/g)]
    .map(([, base]) => base.replace(/\/+$/, ''));
  for (const base of bases) {
    const normalizedBases = new Set([base, base.replace(/^\/api(?=\/)/, '')]);
    for (const normalizedBase of normalizedBases) {
      if (!endpointPath.startsWith(`${normalizedBase}/`)) continue;
      const suffix = endpointPath.slice(normalizedBase.length);
      if (routePattern(suffix).test(source)) return true;
      const dynamicSuffix = suffix.match(/^(.*\/)([^/]+)$/);
      if (
        dynamicSuffix &&
        source.includes(`${normalizedBase}${dynamicSuffix[1]}\${`) &&
        new RegExp(`['"\`]${escapeRegex(dynamicSuffix[2])}['"\`]`).test(source)
      ) return true;
    }
  }
  return false;
};

const screenCallers = (endpoint, sourceFiles) => sourceFiles
  .filter((file) => {
    if (!file.includes('/pages/') && !file.includes('/components/')) return false;
    return sourceCallsEndpoint(fs.readFileSync(file, 'utf8'), endpoint.path);
  })
  .map((file) => path.relative(root, file).split(path.sep).join('/'));

const routeScreens = () => {
  const appFile = path.join(frontend, 'App.jsx');
  const appSource = fs.readFileSync(appFile, 'utf8');
  const lazyComponents = new Map(
    [...appSource.matchAll(/const\s+(\w+)\s*=\s*lazy\(\(\)\s*=>\s*import\(['"]([^'"]+)['"]\)\)/g)]
      .map(([, name, importPath]) => {
        const resolved = path.resolve(frontend, importPath.replace(/^\.\//, ''));
        const screenPath = ['.jsx', '.js'].map((extension) => `${resolved}${extension}`).find(fs.existsSync) || resolved;
        return [name, path.relative(root, screenPath).split(path.sep).join('/')];
      }),
  );
  const routes = [...appSource.matchAll(/<Route\s+path=["']([^"']+)["'][^>]*?element=\{<([A-Za-z]\w*)/g)]
    .map(([, routePath, component]) => ({
      routePath,
      component,
      screen: lazyComponents.get(component) || 'Layout/protected wrapper',
    }))
    .filter(({ routePath }) => /^\/(?:factory|customer)(?:\/|$)/.test(routePath));
  routes.push(
    { routePath: '/admin/customer-accounts', component: 'CustomerAccounts', screen: 'frontend/src/pages/admin/CustomerAccounts.jsx' },
    { routePath: '/manager/customer-accounts', component: 'CustomerAccounts', screen: 'frontend/src/pages/admin/CustomerAccounts.jsx' },
  );
  return routes;
};

const factoryNavigation = () => {
  const file = path.join(frontend, 'pages', 'factory', 'FactoryShell.jsx');
  const source = fs.readFileSync(file, 'utf8');
  const navBlock = source.match(/const NAV_ITEMS = \[([\s\S]*?)\];/)?.[1] || '';
  return [...navBlock.matchAll(/\{\s*label:\s*'([^']+)'([^}]*)\}/g)].map(([, label, config]) => ({
    label,
    role: config.match(/role:\s*'([^']+)'/)?.[1] || 'All Factory roles',
    status: 'PLACEHOLDER — button has no screen navigation or action',
  }));
};

const customerNavigation = () => {
  const source = fs.readFileSync(path.join(frontend, 'pages', 'customer', 'CustomerPortal.jsx'), 'utf8');
  return [
    { label: 'Shop', screen: 'Customer catalogue', connected: source.includes("setView('catalogue')") },
    { label: 'My requests', screen: 'Customer request-status list', connected: source.includes("setView('orders')") },
    { label: 'Submit request', screen: 'Submit customer request', connected: source.includes('onClick={submitRequest}') },
  ].map((item) => ({
    ...item,
    status: item.connected ? 'REAL SCREEN/ACTION' : 'PLACEHOLDER',
  }));
};

const warehouseCustomerNavigation = () => {
  const source = fs.readFileSync(path.join(frontend, 'components', 'common', 'Sidebar.jsx'), 'utf8');
  return [...source.matchAll(/\{\s*to:\s*'([^']+)',\s*label:\s*'Customer Accounts'/g)].map(([, routePath]) => ({
    label: `Customer Accounts (${routePath.split('/')[1]})`,
    screen: 'frontend/src/pages/admin/CustomerAccounts.jsx',
    status: 'REAL SCREEN',
  }));
};

const moduleCriteria = [
  ['F1', 'Masters, Buyer PO, BOM and planning', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F2', 'Fabric, lab and accessories', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F3', 'Cutting and bundles', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F4', 'Stitching and job work', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F5', 'Finishing and QC', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F6', 'Packing, finished goods and dispatch', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F7', 'Accounts, costing and reports', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['F8', 'Departments and dashboard', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['C1', 'Customer account registration and approval', [1, 0, 0, 0, 0, 0, 0, 0]],
  ['C2', 'Warehouse shipments', [0, 0, 0, 0, 0, 0, 0, 0]],
  ['C3', 'Customer order and shipment tracking', [1, 0, 0, 0, 0, 0, 0, 0]],
  ['C4', 'Customer experience and catalogue', [1, 0, 0, 0, 0, 1, 1, 1]],
  ['C5', 'Privacy and safety', [0, 0, 0, 0, 0, 0, 0, 0]],
].map(([id, name, criteria]) => ({
  id,
  name,
  criteria,
  score: criteria.reduce((sum, item) => sum + item, 0),
  status: criteria.every(Boolean) ? 'ACTIVE' : 'PARTIAL',
}));

const fetchJson = async (apiBase, routePath, options = {}) => {
  const response = await fetch(`${apiBase}${routePath}`, {
    ...options,
    signal: AbortSignal.timeout(8000),
  });
  let data;
  try { data = await response.json(); } catch { data = null; }
  return {
    status: response.status,
    ok: response.ok,
    data,
    setCookie: response.headers.get('set-cookie') || '',
  };
};

const login = async (apiBase, endpoint, credentials, headers = {}) => {
  const result = await fetchJson(apiBase, endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(credentials),
  });
  return { ...result, token: result.data?.token || '' };
};

const screenObservation = (screen, count, emptyMessage, result) => ({
  screen,
  record_count: count,
  state: result?.ok ? (count === 0 ? 'EMPTY' : 'HAS DATA') : 'UNKNOWN',
  empty_message: emptyMessage,
  probe_status: result?.status || 0,
});

const probeScreens = async (apiBase, portals) => {
  const observations = [];
  const factoryLogin = await login(apiBase, '/api/v1/factory/auth/login', {
    username: 'factory_admin',
    password: 'Gie@Demo2026',
  });
  const factoryDashboard = factoryLogin.ok
    ? await fetchJson(apiBase, '/api/v1/factory/dashboard', {
      headers: { Authorization: `Bearer ${factoryLogin.token}` },
    })
    : null;
  const pipeline = factoryDashboard?.data?.dashboard?.poPipeline || {};
  const factoryCount = Object.values(pipeline).reduce((sum, value) => sum + (Number(value) || 0), 0);
  observations.push(screenObservation(
    'Factory dashboard production pipeline',
    factoryDashboard?.ok ? factoryCount : null,
    Object.keys(pipeline).length ? 'Zero-valued stages render; the empty message is not shown' : 'No production data yet',
    factoryDashboard,
  ));

  const managerLogin = await login(apiBase, '/api/auth/login', {
    username: 'manager1',
    password: 'manager123',
  });
  const managerHeaders = managerLogin.ok ? { Authorization: `Bearer ${managerLogin.token}` } : {};
  const pending = managerLogin.ok
    ? await fetchJson(apiBase, '/api/v1/customer/auth/staff/pending', { headers: managerHeaders })
    : null;
  const staffRequests = managerLogin.ok
    ? await fetchJson(apiBase, '/api/v1/customer/requests/staff', { headers: managerHeaders })
    : null;
  observations.push(screenObservation(
    'Warehouse Customer Accounts pending registrations',
    pending?.data?.customers?.length ?? null,
    'No pending customer accounts.',
    pending,
  ));
  observations.push(screenObservation(
    'Customer Requests staff queue (API-only; no screen)',
    staffRequests?.data?.requests?.length ?? null,
    'No frontend screen; API returns an empty list',
    staffRequests,
  ));

  const csrf = await fetchJson(apiBase, '/api/v1/customer/auth/csrf');
  const csrfToken = csrf.data?.csrfToken || '';
  const customerLogin = csrfToken ? await login(apiBase, '/api/v1/customer/auth/login', {
    email_or_mobile: 'demo@gie.local',
    password: 'Gie@Demo2026',
  }, {
    Cookie: `cp_csrf=${csrfToken}`,
    'X-CSRF-Token': csrfToken,
  }) : null;
  const customerCookie = customerLogin?.setCookie.match(/cp_session=([^;,]+)/)?.[1];
  const customerHeaders = customerCookie ? { Cookie: `cp_session=${customerCookie}` } : {};
  const catalogue = customerCookie
    ? await fetchJson(apiBase, '/api/v1/customer/catalogue', { headers: customerHeaders })
    : null;
  const customerRequests = customerCookie
    ? await fetchJson(apiBase, '/api/v1/customer/requests', { headers: customerHeaders })
    : null;
  observations.push(screenObservation(
    'Customer Shop catalogue',
    catalogue?.data?.items?.length ?? null,
    'Saleable stock is not configured',
    catalogue,
  ));
  observations.push(screenObservation(
    'Customer My requests',
    customerRequests?.data?.requests?.length ?? null,
    'No order requests',
    customerRequests,
  ));

  const warehouseLogin = await login(apiBase, '/api/auth/login', { username: 'admin', password: 'admin123' });
  const shipments = warehouseLogin.ok
    ? await fetchJson(apiBase, '/api/v1/warehouse/shipments', {
      headers: { Authorization: `Bearer ${warehouseLogin.token}` },
    })
    : null;
  observations.push(screenObservation(
    'Warehouse shipments (API-only; no screen)',
    shipments?.data?.shipments?.length ?? null,
    'No frontend screen; API returns an empty list',
    shipments,
  ));

  return {
    cards: Object.fromEntries(['factory', 'customer'].map((portal) => [
      portal,
      portals?.[portal] || { status: 'unknown', reason: 'portal status unavailable' },
    ])),
    observations,
  };
};

const markdownTable = (headers, rows) => [
  `| ${headers.join(' | ')} |`,
  `| ${headers.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.map((cell) => String(cell).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`),
].join('\n');

const buildDocument = ({ generatedAt, diagnostics, endpoints, routes, sidebar, observations }) => {
  const liveRows = ['factory', 'customer'].map((portal) => [
    portal,
    diagnostics.cards[portal].status,
    diagnostics.cards[portal].reason || 'none',
  ]);
  const endpointRows = endpoints.map((endpoint) => [
    endpoint.portal,
    endpoint.method,
    endpoint.path,
    endpoint.screens.length ? endpoint.screens.join('<br>') : '**NONE**',
  ]);
  const routeRows = routes.map((route) => [
    route.routePath,
    route.component,
    route.screen,
    route.screen === 'Layout/protected wrapper' ? 'Wrapper; inspect child route' : 'REAL SCREEN',
  ]);
  const navRows = [
    ...sidebar.factory.map((item) => ['Factory sidebar', item.label, item.role, item.status]),
    ...sidebar.customer.map((item) => ['Customer navigation', item.label, item.screen, item.status]),
    ...sidebar.warehouseCustomer.map((item) => ['Warehouse add-on sidebar', item.label, item.screen, item.status]),
  ];
  const moduleRows = moduleCriteria.map((module) => [
    module.id,
    module.name,
    ...module.criteria.map((criterion) => criterion ? 'PASS' : 'GAP'),
    `${module.score}/8`,
    module.status,
  ]);
  const emptyRows = observations.map((item) => [
    item.screen,
    item.record_count === null ? 'unknown' : item.record_count,
    item.state,
    item.empty_message,
    item.probe_status,
  ]);
  const active = moduleCriteria.filter((module) => module.status === 'ACTIVE').length;
  const unresolved = endpoints.filter((endpoint) => endpoint.screens.length === 0).length;
  const placeholders = navRows.filter((row) => row[3].startsWith('PLACEHOLDER')).length;
  const partial = moduleCriteria.filter((module) => module.status === 'PARTIAL').length;
  return [
    '# Factory and Customer portal gap inventory',
    '',
    `Generated: ${generatedAt}`,
    '',
    '## Step 0 diagnosis',
    '',
    'The landing page and public portal-status endpoint were both reachable. Factory and Customer currently report',
    `**${diagnostics.cards.factory.status}** and **${diagnostics.cards.customer.status}**;`,
    `their reported reasons are \`${diagnostics.cards.factory.reason || 'none'}\` and \`${diagnostics.cards.customer.reason || 'none'}\`.`,
    'The app is not showing a disabled card, failed readiness probe, or broken `/garment-erp/` route. These statuses indicate',
    'minimum portal prerequisites and successful logins, not completion of the full Factory or Customer workflows.',
    '',
    markdownTable(['Portal', 'API status', 'Reported reason'], liveRows),
    '',
    '## Express endpoint to screen map',
    '',
    `Inventory comes from mounted Express routers at runtime. Factory, Customer, and Warehouse shipment add-on endpoints: **${endpoints.length}**; endpoint paths with no matching frontend screen: **${unresolved}**.`,
    '',
    markdownTable(['Scope', 'Method', 'Endpoint', 'Frontend screen calling it'], endpointRows),
    '',
    '## React routes and menu controls',
    '',
    'Routes are read from `frontend/src/App.jsx`; menu entries are read from the Factory shell and portal navigation source.',
    'Factory menu items currently render as buttons without a route or action, so they are reported as placeholders rather than treated as working screens.',
    '',
    markdownTable(['Route', 'Component', 'Resolved screen', 'Finding'], routeRows),
    '',
    markdownTable(['Menu source', 'Item', 'Role/view', 'Finding'], navRows),
    '',
    '## Current screen data / empty states',
    '',
    'Read-only probes use the live local API and demo accounts. `UNKNOWN` means the probe/login failed; it is not counted as an empty screen. API-only rows explicitly have no UI.',
    '',
    markdownTable(['Screen or API probe', 'Records/value', 'Observed state', 'UI empty-state/API note', 'HTTP'], emptyRows),
    '',
    '## Eight-point module activation score',
    '',
    'Columns: (1) reachable real screen; (2) full API lifecycle; (3) shared rule-to-message map; (4) safe idempotent quantity/money forms and conflict handling; (5) loading/empty/error/responsive requirements; (6) permission-aware UI plus API denial tests; (7) tagged demo coverage for statuses; (8) module Playwright flow with a failing-rule case.',
    'A module is ACTIVE only at 8/8. `GAP` means the criterion is not fully evidenced yet.',
    '',
    markdownTable(['ID', 'Module', '1', '2', '3', '4', '5', '6', '7', '8', 'Score', 'Status'], moduleRows),
    '',
    `Current activation count: **${active}/${moduleCriteria.length} ACTIVE**, **${partial}/${moduleCriteria.length} PARTIAL**.`,
    '',
    '## Completion gate',
    '',
    'The final Factory/Customer run must have zero **NONE** endpoint mappings, zero **PLACEHOLDER** menu controls, and zero **PARTIAL** module scores. This initial inventory is intentionally expected to show gaps; it is the baseline work list.',
    '',
  ].join('\n');
};

const updateLocalStatus = (diagnostics, counts) => {
  if (!fs.existsSync(statusPath)) return;
  const marker = '\n## Factory and Customer slice status\n';
  const current = fs.readFileSync(statusPath, 'utf8');
  const base = current.includes(marker) ? current.slice(0, current.indexOf(marker)) : current.trimEnd();
  const section = [
    '## Factory and Customer slice status',
    '',
    `- Current portal status: Factory **${diagnostics.cards.factory.status}**; Customer **${diagnostics.cards.customer.status}**.`,
    `- Current activation: ${counts.active}/${counts.total} modules ACTIVE, ${counts.partial} PARTIAL; ${counts.unresolved} endpoints have no screen and ${counts.placeholders} menu controls are placeholders.`,
    '- Status indicates minimum setup/login prerequisites only; it is not a claim that all module workflows are complete.',
    '- Detailed endpoint, route, empty-state, and eight-point evidence is in [GAP_FACTORY_CUSTOMER.md](./GAP_FACTORY_CUSTOMER.md).',
    '',
  ].join('\n');
  fs.writeFileSync(statusPath, `${base.trimEnd()}\n\n${section}`);
};

const main = async () => {
  const runtime = readRuntime();
  if (!runtime?.uri) throw new Error('Local runtime metadata is missing; start the isolated local stack first.');
  const mongo = parseLocalMongoUri(runtime.uri);
  if (mongo.port === 27017) throw new Error('Gap inventory refuses to run against MongoDB port 27017.');
  const apiPort = Number(runtime.api_port);
  if (!apiPort) throw new Error('Local API port is missing from runtime metadata.');
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const health = await fetchJson(apiBase, '/api/health/ready');
  if (!health.ok || health.data?.status !== 'ready') {
    throw new Error(`Local API readiness probe failed with HTTP ${health.status}.`);
  }
  const portalResponse = await fetchJson(apiBase, '/api/public/portals');
  if (!portalResponse.ok || !portalResponse.data?.portals) {
    throw new Error(`Portal status probe failed with HTTP ${portalResponse.status}.`);
  }
  const endpoints = collectEndpoints();
  const sourceFiles = walk(frontend);
  for (const endpoint of endpoints) endpoint.screens = screenCallers(endpoint, sourceFiles);
  const routes = routeScreens();
  const sidebar = {
    factory: factoryNavigation(),
    customer: customerNavigation(),
    warehouseCustomer: warehouseCustomerNavigation(),
  };
  const diagnostics = await probeScreens(apiBase, portalResponse.data.portals);
  const generatedAt = new Date().toISOString();
  const counts = {
    active: moduleCriteria.filter((module) => module.status === 'ACTIVE').length,
    total: moduleCriteria.length,
    partial: moduleCriteria.filter((module) => module.status === 'PARTIAL').length,
    unresolved: endpoints.filter((endpoint) => endpoint.screens.length === 0).length,
    placeholders: [...sidebar.factory, ...sidebar.customer, ...sidebar.warehouseCustomer]
      .filter((item) => item.status.startsWith('PLACEHOLDER')).length,
  };
  const document = buildDocument({ generatedAt, diagnostics, endpoints, routes, sidebar, observations: diagnostics.observations });
  fs.writeFileSync(inventoryPath, document);
  updateLocalStatus(diagnostics, counts);
  console.log(JSON.stringify({
    generated: path.relative(root, inventoryPath),
    endpoints: endpoints.length,
    unmatched_endpoints: counts.unresolved,
    placeholder_controls: counts.placeholders,
    modules: `${counts.active}/${counts.total} ACTIVE; ${counts.partial} PARTIAL`,
    factory_status: diagnostics.cards.factory,
    customer_status: diagnostics.cards.customer,
    screen_observations: diagnostics.observations,
  }, null, 2));
};

main().catch((error) => {
  console.error(`Gap inventory failed: ${error.message}`);
  process.exitCode = 1;
});
