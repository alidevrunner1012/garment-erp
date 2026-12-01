# Progress

Source of truth for implementation progress.

## Local completion (L0-L6)

- L0 local stack: in progress. Root setup/dev/DB scripts use an isolated local `rs0` database,
  boot preflight, local-only runtime configuration, bundled fonts, and demo-only idempotent
  seeding are implemented. Mongo transaction abort, API readiness, and localhost ports were
  verified. A demo reset removed only demo-tagged records, preserved all non-demo collection
  counts, and reseeded successfully. The local email outbox and control-panel UI have browser
  coverage; the production build now excludes the local-only panel implementation.
- L1 truth audit: in progress. `npm run check` writes `.local/check-report.json` and
  `docs/LOCAL_STATUS.md`; the latest completed backend run passed 44 tests and stock, stage,
  and finished-goods integrity checks. The audit remains incomplete because workflow-level E2E
  and parameterized detail-route coverage are still missing.
- L2 portal enablement: in progress. Local seed enables all flags; public portal status now
  distinguishes available, setup-required, maintenance, and not-enabled based on database and
  required account/data probes. The dev-only local control panel and outbox have been added.
- L3 feature completion: in progress. Customer registration, staff approval UI, password reset,
  and local status emails were added; Office write endpoints were removed to enforce GET-only
  access. The Factory/Customer gap audit is live in `npm run gaps`: both portals currently pass
  setup/login probes, but workflow activation remains 0/13 modules; Factory menu actions and
  customer confirmation/tracking are incomplete. See [GAP_FACTORY_CUSTOMER.md](./GAP_FACTORY_CUSTOMER.md).
- L4 demo data: partial. The idempotent local seed currently creates 40 styles, 300 SKUs,
  generated photos, racks, warehouse/factory users, priced and unpriced customer accounts, a
  pending customer, five order states and two audits. Complete factory lifecycle, GRN/dispatch,
  and 30-day activity datasets remain.
- L5 hand-test guide: [LOCAL_GUIDE.md](./LOCAL_GUIDE.md) created; manual checks have not all
  been executed.
- L6 final verification/handover: in progress. The five current browser smoke tests pass and
  integrity checks report zero drift; 17 modules still lack module-level E2E coverage and the
  full audit remains nonzero. See [HANDOVER.md](./HANDOVER.md); the local stack is running.

## M0 - Audit and safety net

- Status: complete.
- Audit: `docs/AUDIT.md`
- Characterization suite: `backend/tests/characterization/legacy.behavior.test.js`
- Production feature code changes: none.
- Test infrastructure: Jest, Supertest and MongoDB Memory Server replica set.

## M1 - Platform foundation
-
- Status: complete; M1 gate passed.
- Shared utilities, additive users fields/migration, public portal flags, Factory auth and boundary guard
  are implemented.
- M1 characterization and unit tests are green.

## M2 - Landing page and Factory shell
-
- Status: complete; M2 gate passed.
- Four-card landing, public status, separate Factory token session, permission sidebar and real-data
  zero-safe dashboard are implemented.

## M3 - Factory masters, buyer PO, BOM and planning
- Status: complete; M3 gate passed.

## M4 - Fabric, lab and accessories

- Status: complete; M4 gate passed.

## M5-M8 - Production through dispatch

- Status: backend core implementation complete; production-flow tests pass. Frontend workflow
  screens and golden-path browser coverage remain incomplete.

## M9 - RBAC, integrity and load seed

- Status: core implementation complete; final regression gate passed.

## M10 - Factory accounts and costing

- Status: complete; M10 gate passed.

## M11 - Warehouse additive layer

- Status: complete; M11 gate passed.

## M12 - Customer portal

- Status: registration, approval, reset, and catalogue foundation complete; confirmation and
  shipment tracking workflows remain incomplete.

## M13 - Office portal

- Status: read-only overview and access policy complete; broader reporting/activity workflows
  remain incomplete.

## M14 - Security and data hardening

- Status: complete; M14 gate passed.

## Part 2 pre-flight

- Status: backend suite green; 44/44 tests pass after portal-status expectation updates.
- Stabilized transaction test setup by preserving collections and clearing rows between cases.

## Open questions

- No legacy risk is changed without separate approval.
- Local demo reset is explicitly scoped to `is_demo: true`; non-demo rows and files are preserved.
