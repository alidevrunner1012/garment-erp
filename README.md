# 🧵 Thread ERP — Garment Warehouse Management System

A local-first MERN stack ERP system for garment businesses with inventory management, order processing, and warehouse execution.

---

## 🏗️ Tech Stack
- **Backend**: Node.js + Express + local MongoDB replica set (Mongoose)
- **Frontend**: React 18 + Vite + Tailwind CSS
- **Auth**: JWT with role-based access control
- **Local operation**: the application and its fonts/assets run without cloud services.

---

## 👥 Roles & Credentials (Demo)
| Role     | Username   | Password    | Access |
|----------|------------|-------------|--------|
| Admin    | admin      | admin123    | Full system control |
| Manager  | manager1   | manager123  | Reports + monitoring |
| Salesman | salesman1  | sales123    | Order creation |
| Picker   | picker1    | pick123     | Warehouse picking |
| Factory admin | factory_admin | Gie@Demo2026 | Factory portal |
| Factory roles | factory_<department> | Gie@Demo2026 | Department-scoped factory access |
| Office manager | manager1 | manager123 | Office portal |
| Customer | demo@gie.local | Gie@Demo2026 | Customer portal |

---

## 📁 Project Structure
```
garment-erp/
├── backend/
│   ├── src/
│   │   ├── config/         # DB connection
│   │   ├── controllers/    # Route handlers
│   │   ├── middleware/     # Auth, error handler
│   │   ├── models/         # Mongoose schemas
│   │   ├── routes/         # Express routers
│   │   ├── scripts/        # DB seed
│   │   ├── services/       # Business logic
│   │   └── server.js       # Entry point
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── src/
    │   ├── components/     # Reusable UI components
    │   ├── context/        # React context (Auth)
    │   ├── pages/          # Page components by role
    │   ├── services/       # Axios API calls
    │   └── utils/          # Helpers & formatters
    ├── index.html
    ├── tailwind.config.js
    └── package.json
```

---

## 🚀 Setup & Installation

### Prerequisites
- Node.js and npm
- MongoDB locally, Docker, or the bundled embedded-Mongo fallback

### Start the local stack
```bash
npm run setup
npm run dev
```

Open the localhost URL printed by `npm run dev` (normally
`http://localhost:5173/garment-erp/`). The API and database ports are selected by the local
runner; no Atlas account or cloud credentials are used. Local overrides belong in the ignored
`.env.local` and `frontend/.env.local` files, not `backend/.env`.

The setup step installs dependencies and the Playwright browser, starts an isolated local
replica set, applies additive migrations, and creates demo data. The seed is idempotent.
To recreate only demo-tagged records:

```bash
npm run seed:demo -- --reset
```

This reset deletes only records marked `is_demo: true` and their locally stored demo product
images. It does not clear or reset non-demo records. `npm run db:reset` is a separate,
interactive whole-local-database reset and should only be used when intentionally recreating
the entire local database.

### Verification
```bash
npm run check:quick
npm run check
```

`check:quick` runs boundary checks, backend tests, legacy characterization tests, and the
frontend build. `check` adds browser smoke checks, login probes, and database integrity audits,
then writes `.local/check-report.json` and `docs/LOCAL_STATUS.md`.

---

## 📡 API Reference

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current user |
| GET | `/api/products` | List products |
| GET | `/api/products/search?q=` | Search products |
| GET | `/api/catalogue` | Filtered salesman product catalogue |
| POST | `/api/products/:id/images` | Upload product photos (admin) |
| GET | `/api/products/:id/images` | Read product photo metadata |
| POST | `/api/products` | Create product (admin) |
| GET | `/api/variants` | List variants/SKUs |
| PATCH | `/api/variants/:id/stock` | Adjust stock (admin) |
| GET | `/api/customers` | List customers |
| POST | `/api/orders` | Place order |
| GET | `/api/orders/picker-queue` | Picker order queue |
| POST | `/api/pick/:orderId` | Submit picks |
| GET | `/api/shortages/summary` | SKU shortage summary |
| GET | `/api/reports/dashboard` | Dashboard stats |
| GET | `/api/reports/stock-integrity` | Admin stock integrity report |
| GET | `/api/reports/day-end?date=` | Day-end report |
| GET | `/api/racks` | List racks |

---

## 🔑 Key Features

### Inventory
- ✅ SKU-level stock tracking (never product-level)
- ✅ Atomic stock reservation on order creation
- ✅ Available = Total − Reserved
- ✅ Low stock threshold alerts per SKU
- ✅ Unique barcode enforcement

### Orders
- ✅ Multi-SKU orders in one transaction
- ✅ Available stock is reserved; orders can include backordered quantities
- ✅ Order lifecycle: pending → picking → partial/completed
- ✅ Order cancellation with stock release

### Warehouse
- ✅ Picker queue sorted by oldest first
- ✅ Rack location shown on pick screen
- ✅ Partial pick support with automatic shortage creation
- ✅ Picker shortages are reason-coded; only the quantity reserved for that order is released at verification or cancellation
- ✅ Pick logs with timestamps per picker

### Reports
- ✅ Day-end report (orders, picks, shortages)
- ✅ Picker performance tracking
- ✅ Salesman performance tracking
- ✅ Inventory snapshot by product
- ✅ SKU-wise shortage summary

---

## 🗄️ Database Schema

Core collections include `users`, `customers`, `products`, `variants`, `racks`, `orders`, `orderitems`, `picklogs`, and `shortages`. Warehouse reconciliation adds `reconciliations`, `reconciliationitems`, `reconciliationscans`, `reconciliationcomments`, active-scope `reconciliationscopelocks`, and immutable `stockledgers` (plus `sequences` for audit numbering).

All indexes defined for production performance:
- `variants.barcode` (unique)
- `products.style_code` (unique)
- `orders.status`, `orders.createdAt`
- `shortages.variant_id`, `shortages.resolved`

---

## 📋 Warehouse Reconciliation (Stock Audit)

Administrators can create full, rack, zone, category, brand, or selected-SKU audits from **Reconciliation**. An audit snapshots on-hand stock (reserved units remain physically countable), accepts continuous barcode scans, preserves unknown barcodes and scan history, and submits calculated variances for reason-coded review and delta-based stock corrections. Managers have read-only audit, evidence, ledger, report, and CSV access, with permission to add review comments. Salespeople and pickers cannot access audit records or write audit data.

The scanner supports batches of up to 200 scan events and client-generated UUIDs for idempotent retries. Scans are atomically accumulated per SKU. Offline scans are retained in browser storage and retried with their original scan IDs. A rack label sets context for subsequent scans. Enable **Freeze picking** to block pick submissions for audited SKUs while the audit is active; the picker panel displays the freeze. Existing pending/picking orders in the selected scope are reported when the audit starts. A unique per-SKU scope lock and transaction prevent concurrent audit starts from overlapping; locks are released when audits complete or are cancelled.

Stock-changing verification picks, stock-in receipts, manual adjustments, seed opening balances, and reconciliation adjustments are written to the append-only `stockledgers` collection. Existing installations must backfill current on-hand stock once before using movement-aware audit expectations:

Each variant also carries a monotonic stock revision. The audit snapshot and scans record that revision, so expected quantity includes only ledger movements through the last count and avoids timestamp races during picking or the snapshot operation.

```bash
cd backend
npm run migrate:stock-ledger
```

The migration skips variants that already have an `OPENING_BALANCE` entry. Do not run it after beginning reconciliation audits unless new opening balances are specifically intended. Seeded databases include opening entries automatically.

Tolerance and severity defaults can be customized with these backend environment variables (currency values are in the system's configured currency):

```env
RECON_TOLERANCE_QTY=0
RECON_TOLERANCE_PERCENT=0
RECON_SEVERITY_MEDIUM=1000
RECON_SEVERITY_HIGH=5000
RECON_SEVERITY_CRITICAL=20000
RECON_HIGH_VALUE_FLAG=5000
```

New endpoints:

| Method | Route | Access |
|--------|-------|--------|
| POST / GET | `/api/reconciliations` | Admin / Admin + Manager |
| GET | `/api/reconciliations/:id` and `/:id/items` | Admin, Manager |
| POST | `/:id/scan`, `/:id/scan/undo`, `/:id/recount`, `/:id/submit`, `/:id/apply`, `/:id/cancel` | Admin |
| POST | `/:id/pause`, `/:id/resume`, `/:id/items/:itemId/count` | Admin |
| GET | `/:id/evidence/:itemId`, `/:id/export`, `/analytics` | Admin, Manager |
| POST | `/:id/comments` | Admin, Manager |
| GET | `/api/stock-ledger` | Admin, Manager |

Audit corrections are applied in transaction-backed batches of up to 200 lines. A correction that would put stock below reserved stock or zero is rejected with affected pending orders listed. Audit lines, scan history, and ledger entries are not exposed through edit/delete APIs.

## 📷 Product Photos and Sales Catalogue

Admins can manage multiple product photos from **Product Photos**. JPEG, PNG, and WebP uploads are validated by content signature, resized to fit within 1600 × 1600, converted to WebP, and limited to 5 MB per file and 10 files per request. Image metadata is stored in the indexed `productimages` collection; binary files use the local storage adapter under `backend/uploads/product-images/`, which is intentionally excluded from Git. The original `Product.image` field remains as a compatibility fallback.

For bulk upload, name each file with the exact product style code, such as `TS-100.jpg`; numbered suffixes like `TS-100__2.jpg` allow additional photos. To migrate legacy data-URL photos, run this idempotent command after configuring the backend:

```bash
cd backend
npm run migrate:product-images
```

The migration does not remove or modify `Product.image`. Salesmen can browse the role-protected **Catalogue** and add variants to the same cart used by **New Order**. Product photos open in a shared lightbox.

## 📦 Backorders and Stock Integrity

Order placement reserves available stock and records any unreserved remainder as a backorder. Picking is limited to the order's reservation and current on-hand stock; any missing quantity is recorded as a system shortage. `ALLOW_BACKORDER` defaults to `true`; set it to `false` to reject orders whose requested quantity exceeds availability.

The admin dashboard includes a read-only stock integrity report. It compares current reservations with open order-line reservations and flags negative or inconsistent stock values. Run the script first in dry-run mode:

```bash
cd backend
npm run stock-integrity
```

To apply safe reservation corrections and backfill legacy open-order lines only after reviewing the dry run and taking a database backup:

```bash
npm run stock-integrity -- --apply
```

The script skips reservation repairs when the expected reservation exceeds on-hand stock or when the variant changed concurrently. Resolve those cases manually before retrying. The corresponding `GET /api/reports/stock-integrity` endpoint is admin-only and never changes stock.
