# Factory and Customer portal gap inventory

Generated: 2026-12-01T08:41:26.450Z

## Step 0 diagnosis

The landing page and public portal-status endpoint were both reachable. Factory and Customer currently report
**available** and **available**;
their reported reasons are `none` and `none`.
The app is not showing a disabled card, failed readiness probe, or broken `/garment-erp/` route. These statuses indicate
minimum portal prerequisites and successful logins, not completion of the full Factory or Customer workflows.

| Portal | API status | Reported reason |
| --- | --- | --- |
| factory | available | none |
| customer | available | none |

## Express endpoint to screen map

Inventory comes from mounted Express routers at runtime. Factory, Customer, and Warehouse shipment add-on endpoints: **72**; endpoint paths with no matching frontend screen: **51**.

| Scope | Method | Endpoint | Frontend screen calling it |
| --- | --- | --- | --- |
| Customer | GET | /api/v1/customer/auth/csrf | frontend/src/pages/customer/CustomerLogin.jsx<br>frontend/src/pages/customer/CustomerPortal.jsx<br>frontend/src/pages/customer/CustomerResetPassword.jsx |
| Customer | POST | /api/v1/customer/auth/forgot | frontend/src/pages/customer/CustomerLogin.jsx |
| Customer | POST | /api/v1/customer/auth/login | frontend/src/pages/customer/CustomerLogin.jsx |
| Customer | POST | /api/v1/customer/auth/logout | frontend/src/pages/customer/CustomerPortal.jsx |
| Customer | GET | /api/v1/customer/auth/me | frontend/src/pages/customer/CustomerPortal.jsx |
| Customer | PATCH | /api/v1/customer/auth/profile | **NONE** |
| Customer | POST | /api/v1/customer/auth/register | frontend/src/pages/customer/CustomerLogin.jsx |
| Customer | POST | /api/v1/customer/auth/reset | frontend/src/pages/customer/CustomerResetPassword.jsx |
| Customer | POST | /api/v1/customer/auth/staff/:id/approve | frontend/src/pages/admin/CustomerAccounts.jsx |
| Customer | PATCH | /api/v1/customer/auth/staff/:id/owner | frontend/src/pages/admin/CustomerAccounts.jsx |
| Customer | GET | /api/v1/customer/auth/staff/pending | frontend/src/pages/admin/CustomerAccounts.jsx |
| Customer | GET | /api/v1/customer/auth/staff/salesmen | frontend/src/pages/admin/CustomerAccounts.jsx |
| Customer | GET | /api/v1/customer/catalogue | frontend/src/pages/customer/CustomerPortal.jsx |
| Customer | GET | /api/v1/customer/requests | frontend/src/pages/customer/CustomerPortal.jsx |
| Customer | POST | /api/v1/customer/requests | frontend/src/pages/customer/CustomerPortal.jsx |
| Customer | POST | /api/v1/customer/requests/:id/cancel | **NONE** |
| Customer | GET | /api/v1/customer/requests/staff | **NONE** |
| Customer | POST | /api/v1/customer/requests/staff/:id/confirm | **NONE** |
| Factory | POST | /api/v1/factory/accounts/costs | **NONE** |
| Factory | GET | /api/v1/factory/accounts/costs/:poId | **NONE** |
| Factory | POST | /api/v1/factory/accounts/credit-debit-notes | **NONE** |
| Factory | GET | /api/v1/factory/accounts/invoices | **NONE** |
| Factory | POST | /api/v1/factory/accounts/invoices | **NONE** |
| Factory | GET | /api/v1/factory/accounts/payments | **NONE** |
| Factory | POST | /api/v1/factory/accounts/payments | **NONE** |
| Factory | GET | /api/v1/factory/accounts/supplier-bills | **NONE** |
| Factory | POST | /api/v1/factory/accounts/supplier-bills | **NONE** |
| Factory | POST | /api/v1/factory/auth/login | frontend/src/pages/factory/FactoryLogin.jsx |
| Factory | GET | /api/v1/factory/auth/me | frontend/src/pages/factory/FactoryLogin.jsx<br>frontend/src/pages/factory/FactoryShell.jsx |
| Factory | POST | /api/v1/factory/cutting/cut | **NONE** |
| Factory | GET | /api/v1/factory/dashboard | frontend/src/pages/factory/FactoryShell.jsx |
| Factory | POST | /api/v1/factory/flow/dispatch | **NONE** |
| Factory | POST | /api/v1/factory/flow/finishing | **NONE** |
| Factory | POST | /api/v1/factory/flow/job-work/:id/receipts | **NONE** |
| Factory | POST | /api/v1/factory/flow/job-work/issues | **NONE** |
| Factory | POST | /api/v1/factory/flow/packing/cartons | **NONE** |
| Factory | POST | /api/v1/factory/flow/qc | **NONE** |
| Factory | GET | /api/v1/factory/masters/:kind | **NONE** |
| Factory | POST | /api/v1/factory/masters/:kind | **NONE** |
| Factory | GET | /api/v1/factory/masters/articles | **NONE** |
| Factory | POST | /api/v1/factory/masters/articles | **NONE** |
| Factory | GET | /api/v1/factory/masters/buyers | **NONE** |
| Factory | POST | /api/v1/factory/masters/buyers | **NONE** |
| Factory | DELETE | /api/v1/factory/masters/buyers/:id | **NONE** |
| Factory | PATCH | /api/v1/factory/masters/buyers/:id | **NONE** |
| Factory | POST | /api/v1/factory/materials/accessories | **NONE** |
| Factory | POST | /api/v1/factory/materials/accessories/issues | **NONE** |
| Factory | POST | /api/v1/factory/materials/cutting/issues | **NONE** |
| Factory | GET | /api/v1/factory/materials/labs | **NONE** |
| Factory | POST | /api/v1/factory/materials/labs/:id/decision | **NONE** |
| Factory | POST | /api/v1/factory/materials/labs/:lotId/sample | **NONE** |
| Factory | POST | /api/v1/factory/materials/lots | **NONE** |
| Factory | POST | /api/v1/factory/materials/lots/:id/release | **NONE** |
| Factory | GET | /api/v1/factory/materials/movements | **NONE** |
| Factory | POST | /api/v1/factory/materials/rolls | **NONE** |
| Factory | PATCH | /api/v1/factory/materials/rolls/:id/inspection | **NONE** |
| Factory | POST | /api/v1/factory/planning/boms | **NONE** |
| Factory | GET | /api/v1/factory/planning/boms/:articleId | **NONE** |
| Factory | GET | /api/v1/factory/planning/deadline-widgets | **NONE** |
| Factory | GET | /api/v1/factory/planning/funnel/:poId | **NONE** |
| Factory | POST | /api/v1/factory/planning/plan | **NONE** |
| Factory | GET | /api/v1/factory/planning/requirements/:poId | **NONE** |
| Factory | POST | /api/v1/factory/pos | **NONE** |
| Factory | POST | /api/v1/factory/pos/:id/amend | **NONE** |
| Factory | POST | /api/v1/factory/pos/:id/confirm | **NONE** |
| Factory | GET | /api/v1/factory/pos/:id/tracking | **NONE** |
| Factory | GET | /api/v1/factory/reports/pipeline | **NONE** |
| Factory | GET | /api/v1/factory/reports/registry | **NONE** |
| Warehouse shipment add-on | GET | /api/v1/warehouse/shipments | frontend/src/pages/admin/WarehouseShipments.jsx |
| Warehouse shipment add-on | POST | /api/v1/warehouse/shipments | frontend/src/pages/admin/WarehouseShipments.jsx |
| Warehouse shipment add-on | PATCH | /api/v1/warehouse/shipments/:id/status | frontend/src/pages/admin/WarehouseShipments.jsx |
| Warehouse shipment add-on | GET | /api/v1/warehouse/shipments/eligible-orders | frontend/src/pages/admin/WarehouseShipments.jsx |

## React routes and menu controls

Routes are read from `frontend/src/App.jsx`; menu entries are read from the Factory shell and portal navigation source.
Factory menu items currently render as buttons without a route or action, so they are reported as placeholders rather than treated as working screens.

| Route | Component | Resolved screen | Finding |
| --- | --- | --- | --- |
| /factory/login | FactoryLogin | frontend/src/pages/factory/FactoryLogin.jsx | REAL SCREEN |
| /factory/* | FactoryShell | frontend/src/pages/factory/FactoryShell.jsx | REAL SCREEN |
| /customer/login | CustomerLogin | frontend/src/pages/customer/CustomerLogin.jsx | REAL SCREEN |
| /customer/reset | CustomerResetPassword | frontend/src/pages/customer/CustomerResetPassword.jsx | REAL SCREEN |
| /customer/* | CustomerPortal | frontend/src/pages/customer/CustomerPortal.jsx | REAL SCREEN |
| /admin/customer-accounts | CustomerAccounts | frontend/src/pages/admin/CustomerAccounts.jsx | REAL SCREEN |
| /manager/customer-accounts | CustomerAccounts | frontend/src/pages/admin/CustomerAccounts.jsx | REAL SCREEN |

| Menu source | Item | Role/view | Finding |
| --- | --- | --- | --- |
| Factory sidebar | Dashboard | All Factory roles | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Buyer PO | merchandiser | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Materials | store | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Lab | lab_coordinator | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Cutting | cutting | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Production | production | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Packing | packing | PLACEHOLDER — button has no screen navigation or action |
| Factory sidebar | Dispatch | dispatch | PLACEHOLDER — button has no screen navigation or action |
| Customer navigation | Shop | Customer catalogue | REAL SCREEN/ACTION |
| Customer navigation | My requests | Customer request-status list | REAL SCREEN/ACTION |
| Customer navigation | Submit request | Submit customer request | REAL SCREEN/ACTION |
| Warehouse add-on sidebar | Customer Accounts (admin) | frontend/src/pages/admin/CustomerAccounts.jsx | REAL SCREEN |
| Warehouse add-on sidebar | Customer Accounts (manager) | frontend/src/pages/admin/CustomerAccounts.jsx | REAL SCREEN |
| Warehouse add-on sidebar | Customer Accounts (salesman) | frontend/src/pages/admin/CustomerAccounts.jsx | REAL SCREEN |

## Current screen data / empty states

Read-only probes use the live local API and demo accounts. `UNKNOWN` means the probe/login failed; it is not counted as an empty screen. API-only rows explicitly have no UI.

| Screen or API probe | Records/value | Observed state | UI empty-state/API note | HTTP |
| --- | --- | --- | --- | --- |
| Factory dashboard production pipeline | 0 | EMPTY | Zero-valued stages render; the empty message is not shown | 200 |
| Warehouse Customer Accounts pending registrations | 1 | HAS DATA | No pending customer accounts. | 200 |
| Customer Requests staff queue (API-only; no screen) | 0 | EMPTY | No frontend screen; API returns an empty list | 200 |
| Customer Shop catalogue | 20 | HAS DATA | Saleable stock is not configured | 200 |
| Customer My requests | 0 | EMPTY | No order requests | 200 |
| Warehouse shipments | 0 | EMPTY | No shipments yet. | 200 |

## Eight-point module activation score

Columns: (1) reachable real screen; (2) full API lifecycle; (3) shared rule-to-message map; (4) safe idempotent quantity/money forms and conflict handling; (5) loading/empty/error/responsive requirements; (6) permission-aware UI plus API denial tests; (7) tagged demo coverage for statuses; (8) module Playwright flow with a failing-rule case.
A module is ACTIVE only at 8/8. `GAP` means the criterion is not fully evidenced yet.

| ID | Module | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Score | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | Masters, Buyer PO, BOM and planning | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F2 | Fabric, lab and accessories | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F3 | Cutting and bundles | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F4 | Stitching and job work | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F5 | Finishing and QC | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F6 | Packing, finished goods and dispatch | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F7 | Accounts, costing and reports | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| F8 | Departments and dashboard | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |
| C1 | Customer account registration and approval | PASS | PASS | GAP | GAP | PASS | PASS | GAP | PASS | 5/8 | PARTIAL |
| C2 | Warehouse shipments | PASS | PASS | GAP | PASS | PASS | PASS | GAP | PASS | 6/8 | PARTIAL |
| C3 | Customer order and shipment tracking | PASS | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 1/8 | PARTIAL |
| C4 | Customer experience and catalogue | PASS | GAP | GAP | GAP | GAP | PASS | PASS | PASS | 4/8 | PARTIAL |
| C5 | Privacy and safety | GAP | GAP | GAP | GAP | GAP | GAP | GAP | GAP | 0/8 | PARTIAL |

Current activation count: **0/13 ACTIVE**, **13/13 PARTIAL**.

## Completion gate

The final Factory/Customer run must have zero **NONE** endpoint mappings, zero **PLACEHOLDER** menu controls, and zero **PARTIAL** module scores. This initial inventory is intentionally expected to show gaps; it is the baseline work list.
