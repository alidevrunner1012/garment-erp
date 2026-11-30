# M0 Audit

## Scope and conclusion

The repository is an existing MERN garment warehouse application. M0 confirms the baseline and adds no
production behavior. The baseline below uses the repository as the authority.

## Architecture map

```text
React/Vite SPA (frontend/src)
  -> /api/* via Axios
  -> HashRouter
  -> role Layout and pages

Express API (backend/src)
  -> server.js mounts flat route modules
  -> routes -> controllers
  -> services for stock and order transactions
  -> Mongoose models
  -> MongoDB
```

- `server.js`: dotenv, MongoDB connection, helmet, CORS, rate limiters, 10 MB JSON parsing, legacy route mounts,
  and health endpoint.
- `routes/`: Express route inventory and role middleware.
- `controllers/`: HTTP request/response logic.
- `services/`: order, stock, reconciliation, image and stock-integrity operations.
- `models/`: 19 Mongoose schemas in the flat legacy layout.
- `scripts/`: seed, stock-ledger migration, product-image migration and stock-integrity script.

## Auth flow

1. `POST /api/auth/login` lowercases the username and checks bcrypt password.
2. It signs `{ id }` with `JWT_SECRET`, defaulting expiry to `7d`.
3. The frontend stores it as `localStorage.erp_token`.
4. `protect` verifies the token, reloads the user and checks `active`.
5. `authorize(...roles)` checks `req.user.role`.
6. Legacy read behavior is mixed: several routes are login-only and a smaller set is role restricted.

## Role and route inventory

Legacy roles: `admin`, `manager`, `salesman`, `picker`.

| Mount | Middleware | Purpose |
|---|---|---|
| `/api/auth` | login public; users protected/admin | login, profile, user CRUD |
| `/api/products` | protect; admin writes | products, images, search |
| `/api/catalogue` | protect/salesman/admin | salesman catalogue |
| `/api/variants` | protect; admin writes | SKU CRUD and stock |
| `/api/customers` | protect; role-specific writes | customers |
| `/api/orders` | protect; role-specific actions | order lifecycle |
| `/api/pick` | protect; role-specific actions | picking |
| `/api/verification` | protect/admin | gate verification |
| `/api/stock-in` | protect/admin | stock receipt |
| `/api/shortages` | protect; role-specific resolve | shortage workflows |
| `/api/reports` | protect; admin/manager | warehouse reports |
| `/api/racks` | protect; admin writes | rack management |
| `/api/reconciliations` | protect; role-specific actions | stock reconciliation |
| `/api/stock-ledger` | protect; admin/manager | immutable stock ledger |

## Confirmed baseline

- MERN, Express, Mongoose/MongoDB Atlas-capable, React 18 and Vite are confirmed.
- JWT bearer auth and bcrypt password storage are confirmed.
- The four legacy roles match the expected baseline.
- Dark Tailwind UI and common components are present.
- A single Warehouse Axios instance uses `erp_token` and redirects 401 responses to `/login`.
- Order creation reserves stock inside a transaction.
- Partial picking deducts stock and creates shortage records.
- Manual stock adjustment writes ledger entries.
- Dashboard and report endpoints aggregate/count MongoDB records.
- The existing landing route is a tailor animation, not the expansion portal landing.
- `HashRouter` is in use; all existing routes must remain functional.

## Legacy-risk register

| Risk | Evidence | Severity | M0 disposition | Proposed fix |
|---|---|---|---|---|
| Login-only read access | Many routers call only `protect` | High | Confirmed; unchanged | Add portal guard and permission map |
| `req.body` persisted directly | Product, rack, customer and reconciliation create/update paths | High | Confirmed; unchanged | Explicit whitelist and validators |
| Unescaped `$regex` | Product, order, rack and customer search fields | High | Confirmed; unchanged | `escapeRegex`, length caps |
| Count-based order numbers | `Order.order_number` uses `countDocuments()` | High | Confirmed; unchanged | Atomic counters and M1/M3 numbering |
| Server-local "today" | `setHours(0,0,0,0)` and `new Date()` bucketing | Medium | Confirmed; unchanged | Shared UTC/date utility for Asia/Kolkata |
| Demo credentials panel | Login UI lists seeded usernames/passwords | High | Confirmed; unchanged | Remove or gate as explicit demo-only UI |
| Destructive seed | `seed.js` deletes warehouse collections | High | Confirmed; unchanged | Add production guard and separate demo seed |
| Weak fallback JWT secret | Auth depends on environment secret | High | Confirmed; unchanged | Boot-time env validation |
| 10 MB JSON body | `express.json({ limit: '10mb' })` | Medium | Confirmed; unchanged | 1 MB limit with upload exception |
| Listen on module import | `server.js` calls `app.listen` before export | Medium | Confirmed; unchanged | Separate app/start later if test needs it |

## Characterization coverage

`backend/tests/characterization/legacy.behavior.test.js` locks:

- login for all four legacy roles;
- missing credential and invalid credential response shapes;
- legacy JWT payload shape (`id` only, no `aud`);
- order reservation behavior;
- partial-pick stock deduction and shortage creation;
- manual stock adjustment and ledger entry;
- admin/manager dashboard access and salesman denial.

The suite uses MongoDB Memory Server in replica-set mode for transaction behavior.

## Hosting and deployment

- `.github/workflows/deploy-pages.yml` deploys the frontend to GitHub Pages.
- Vite is configured for the repository Pages base.
- Backend hosting/deployment is not defined by a repository document or IaC file.
- `.env.example` documents local MongoDB and JWT variables.
- Local `backend/.env` contains environment-specific secrets and is not part of this audit output.

## UI reuse inventory

Existing reusable components: `Layout`, `Sidebar`, `Modal`, `DataTable`, `Pagination`, `StatCard`, `Badge`,
`Spinner`, Tailwind dark tokens and component classes, `react-hot-toast`, `lucide-react`, one Axios instance.
The expansion must reuse these patterns rather than introduce a competing palette.

## File-level implementation plan

M1:

- Add `backend/src/modules/shared/*`, factory permissions and settings.
- Extend `backend/src/models/User.js`, auth middleware/controller and auth routes.
- Add idempotent user migration and public/portal routes in `backend/src/server.js`.
- Add portal guard mounts to existing legacy routers without changing mount paths or response shapes.
- Extend Warehouse User Management and separate portal Axios/session behavior.

M2:

- Replace only the `/` landing behavior and add lazy `/factory/*`, `/customer/*`, `/office/*` route trees.
- Preserve `/login`, `/admin`, `/manager`, `/salesman` and `/picker`.

M3-M9:

- Put new backend code under `backend/src/modules/{shared,factory}`.
- Put new portal UI under explicit portal feature folders or modules.
- Preserve legacy file locations and collection names.
- Add models/services/routes/validators/UI milestone by milestone.

## Exact legacy files proposed for future touches

No legacy file is changed for M0.

- `backend/src/server.js`: mount additive public/factory routers only.
- `backend/src/models/User.js`: additive portal/department/token fields.
- `backend/src/middleware/auth.js`: portal-compatible token checks.
- `backend/src/controllers/authController.js`: aud-bearing Warehouse login while preserving legacy response shape.
- Existing `backend/src/routes/*.js`: additive warehouse portal guard, not route rename or response change.
- `frontend/src/App.jsx`: additive landing/portal routes while preserving legacy entries.
- `frontend/src/context/AuthContext.jsx` and `frontend/src/services/api.js`: separate Warehouse/Factory sessions.
- `frontend/src/pages/admin/UserManagement.jsx`: portal access and factory departments.
- `frontend/src/pages/Login.jsx`: no change unless the demo-credentials risk is separately approved.
- `backend/src/scripts/seed.js`: production guard and demo-seed split only with approval.

Future security fixes will each receive approval, a dedicated commit and characterization coverage.
