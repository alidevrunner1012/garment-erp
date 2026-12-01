# Local Completion Status

Generated: 2026-12-01T07:52:23.150Z

## Preflight

- Local database: **mongod**, replica-set transaction abort: **verified**.
- API: **OK**; readiness: **OK**.
- API routes discovered from Express routers: **164** (warehouse 89, factory 50, customer 16, office 5).
- Demo-tagged records: **1059**; source marker findings: **0**.

## Portal availability and login evidence

| Portal | Flag | Login probe | API routes |
|---|---|---|---:|
| warehouse | enabled | OK (200) | 89 |
| factory | enabled | OK (200) | 50 |
| customer | enabled | OK (200) | 16 |
| office | enabled | OK (200) | 5 |

## Module evidence matrix

| Portal | Module | UI | API | Rules | E2E | Evidence |
|---|---|---|---|---|---|---|
| warehouse | W1 Over-pick and backorders | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/picker/PickEntry.jsx; backend/tests/characterization/legacy.behavior.test.js; 89 routes |
| warehouse | W2 Picker auto-completion | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/picker/PickEntry.jsx; backend/tests/characterization/legacy.behavior.test.js; 89 routes |
| warehouse | W3 Gate verification | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/admin/GateVerification.jsx; backend/tests/characterization/legacy.behavior.test.js; 89 routes |
| warehouse | W4 Product photos and lightbox | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/admin/ProductPhotoManager.jsx; backend/tests/warehouse/enhancements.test.js; 89 routes |
| warehouse | W5 Salesman catalogue | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/salesman/Catalogue.jsx; backend/tests/m12/customer.test.js; 89 routes |
| warehouse | W6 Stock reconciliation | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/reconciliation/ReconciliationWorkspace.jsx; backend/tests/warehouse/enhancements.test.js; 89 routes |
| factory | F1 Masters, buyer PO and planning | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m3/po.test.js; 50 routes |
| factory | F2 Fabric, lab and accessories | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m4/materials.test.js; 50 routes |
| factory | F3 Cutting and bundles | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m5-m8/flow.test.js; 50 routes |
| factory | F4 Stitching and job work | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m5-m8/flow.test.js; 50 routes |
| factory | F5 Finishing and QC | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m5-m8/flow.test.js; 50 routes |
| factory | F6 Packing and dispatch | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m5-m8/flow.test.js; 50 routes |
| factory | F7 Accounts and costing | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m10/accounting.test.js; 50 routes |
| factory | F8 Factory RBAC and dashboards | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/factory/FactoryShell.jsx; backend/tests/m1/factory-auth.test.js; 50 routes |
| customer | Registration and account approval | PARTIAL | PARTIAL | PARTIAL | PARTIAL | frontend/src/pages/customer/CustomerLogin.jsx; backend/tests/m12/customer.test.js; 16 routes |
| customer | Catalogue and saleable stock | PARTIAL | PARTIAL | PARTIAL | PARTIAL | frontend/src/pages/customer/CustomerPortal.jsx; backend/tests/m12/customer.test.js; 16 routes |
| customer | Order request and confirmation | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/customer/CustomerPortal.jsx; backend/tests/m12/customer.test.js; 16 routes |
| customer | Tracking and customer privacy | PARTIAL | PARTIAL | PARTIAL | PARTIAL | frontend/src/pages/customer/CustomerPortal.jsx; backend/tests/m12/customer.test.js; 16 routes |
| office | Manager-only access | PARTIAL | PARTIAL | PARTIAL | PARTIAL | frontend/src/pages/office/OfficeLogin.jsx; backend/tests/m13/office.test.js; 5 routes |
| office | KPIs and department monitoring | PARTIAL | PARTIAL | PARTIAL | PARTIAL | frontend/src/pages/office/OfficeShell.jsx; backend/tests/m13/office.test.js; 5 routes |
| office | Factory-to-Warehouse reconciliation | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/office/OfficeShell.jsx; backend/tests/m13/office.test.js; 5 routes |
| office | Reports and activity feed | PARTIAL | PARTIAL | PARTIAL | MISSING | frontend/src/pages/office/OfficeShell.jsx; backend/tests/m13/office.test.js; 5 routes |

## Automated checks

- `npm run check:quick`: **PASS**
- `npm run e2e`: **PASS**
- `npm --prefix backend run stock-integrity`: **PASS**
- `npm --prefix backend run stage-integrity`: **PASS**
- `npm --prefix backend run fg-integrity`: **PASS**
- `production dev-panel exclusion`: **PASS**

## Gaps requiring follow-up

- Authenticated GET probes: 53/53 passed; parameterized detail routes require record-specific probes.
- Browser coverage exercises landing/status and local controls, customer catalogue privacy, manager review of pending customer registrations, and Factory/Office overview loading; full role workflows and parameterized detail routes remain unverified.
- The local demo seeder is idempotent; an explicit reset removed only demo-tagged records, preserved all non-demo collection counts, and reseeded successfully. The outbox/control panel have browser coverage.
- Production readiness is outside this local-only audit scope.

Full machine-readable report: [check-report.json](../.local/check-report.json).

## Factory and Customer slice status

- Current portal status: Factory **available**; Customer **available**.
- Current activation: 0/13 modules ACTIVE, 13 PARTIAL; 54 endpoints have no screen and 8 menu controls are placeholders.
- Status indicates minimum setup/login prerequisites only; it is not a claim that all module workflows are complete.
- Detailed endpoint, route, empty-state, and eight-point evidence is in [GAP_FACTORY_CUSTOMER.md](./GAP_FACTORY_CUSTOMER.md).
