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
  `docs/LOCAL_STATUS.md`; the latest quick gate passed 47 backend tests, the boundary check,
  and production build. The audit remains incomplete because workflow-level E2E and
  parameterized detail-route coverage are still missing.
- L2 portal enablement: in progress. Local seed enables all flags; public portal status now
  distinguishes available, setup-required, maintenance, and not-enabled based on database and
  required account/data probes. The dev-only local control panel and outbox have been added.
- L3 feature completion: in progress. Customer registration, password reset, and account review are
  implemented; admins assign account owners, assigned salesmen can approve, and managers are read-only.
  Warehouse admins/managers can create shipments from picked quantities and advance shipment status;
  customer order confirmation/tracking and the full Factory workflows remain incomplete. Local status
  emails are written to the development outbox; Office write endpoints were removed to enforce GET-only
  access. See [GAP_FACTORY_CUSTOMER.md](./GAP_FACTORY_CUSTOMER.md).
- L4 demo data: partial. The idempotent local seed currently creates 40 styles, 300 SKUs,
  generated photos, racks, warehouse/factory users, priced and unpriced customer accounts, a
  pending customer, five order states and two audits. Complete factory lifecycle, GRN/dispatch,
  and 30-day activity datasets remain.
- L5 hand-test guide: [LOCAL_GUIDE.md](./LOCAL_GUIDE.md) created; manual checks have not all
  been executed.
- L6 final verification/handover: in progress. The six current browser smoke tests and quick
  verification gate pass; the full audit remains nonzero because module-level workflow coverage
  is incomplete. See [HANDOVER.md](./HANDOVER.md); the local stack is running.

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

## F1 - Factory masters, buyer PO, BOM and planning

- Status: implemented; F1 quick, legacy, and Playwright gates passed (53 backend tests,
  9 characterization tests, and the F1 browser flow).
- Factory routes now expose searchable/paginated master records and CSV dry-run/import; the
  routed workspace covers master maintenance, buyer PO revisions and transitions, matrix
  tracking/history, BOM versions, requirement shortfalls, and T&A plans. Seeded demo records
  are created through Factory services. PO quantity changes use conditional stage-balance
  updates and append-only ledgers; quantity/money forms use idempotency keys and version
  conflicts prompt a reload.
- NOT BUILT: supplier PO generation from BOM shortfalls; the repository has no supplier-PO
  workflow endpoint to reuse, so this needs an additive API and service implementation.
- NOT BUILT: actual fabric-inward and lab milestone linking to buyer PO T&A plans; current
  inward/lab records do not carry the required PO relationship, so actual dates cannot be
  reported without adding that relationship and its workflow.

## M4 - Fabric, lab and accessories

- Status: implemented; F2 focused API, quick, legacy, and Playwright gates passed.
- Factory Materials and Lab are routed, permission-aware workspaces backed by paginated APIs.
  Fabric inward, roll inspection/shade grouping, lab sampling/report/advisory/Quality review,
  explicit bulk release, signed PDF viewing, supplier fabric ledger, and accessory
  inward/issue/return/low-stock workflows use transactional service operations and append-only
  movement/audit history. Cutting can see Materials for fabric issue; Lab coordinators cannot
  approve or release; Quality can review, decide, and release.
- The F2 browser test verifies role-specific navigation and the real `LAB_NOT_APPROVED` issue
  rejection, and inspects the seeded lab request history.

## F3 - Cutting

- Status: implemented for single-roll lays; focused API, F2/F3 Playwright, legacy, and
  production-build checks pass. The full quick gate passed once (18 suites, 59 tests), but
  later runs intermittently hit Mongo `audit_logs` catalog-change errors in existing M4/M11
  tests; the affected M4 route suite passes when run alone. Cutting is permission-aware and
  routed, with paginated/searchable orders, lays and
  bundles, status filters, lay and bundle details/history, lab/Quality-gated roll use, PO-linked
  fabric issue, BOM wastage comparison, quantity tolerance, automatic bundles, rejection
  reclassification, and roll-to-bundle trace. Challan and Code128 ticket PDFs are verified for
  valid PDF headers and document numbers. Demo seeding confirms the F1 PO through the PO service
  and inspects the released roll through the Quality service.
- NOT BUILT: multi-roll lays; the service deliberately accepts one issued roll per lay because
  fabric consumption and return reconciliation do not yet allocate quantities across multiple
  rolls.
- NOT BUILT: a reusable marker catalogue/workflow; marker number, dimensions, ratio, and layers
  are currently recorded directly on each lay because no marker entity or endpoint exists.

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

## C2 - Warehouse shipments

- Status: implemented for warehouse admins/managers. Creation is limited to picked quantities,
  retries are idempotent, transitions are validated and audited, and the shipment screen supports
  creation, listing, and delivery-status updates. Backend and browser tests cover authorization,
  conflicts, status transitions, and the over-picked-quantity rejection. Demo shipment lifecycle
  data and shared rule-to-message handling remain open.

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
