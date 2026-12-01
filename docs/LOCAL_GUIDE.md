# Local test guide

This guide is for the isolated local development stack. It is not a production deployment
procedure or a production-readiness certification.

## Start and verify

From the repository root:

```bash
npm run dev
```

Open `http://localhost:5173/garment-erp/`. The local runner currently uses API port `5001`
and the replica-set database at `127.0.0.1:27018`; it does not use or reset the standalone
MongoDB service on port `27017`.

Useful checks:

```bash
curl http://localhost:5001/api/health
curl http://localhost:5001/api/health/ready
npm run check:quick
npm run gaps
npm run e2e
```

`npm run check` writes a detailed report to [LOCAL_STATUS.md](./LOCAL_STATUS.md). Its
automated tests and integrity checks can pass while the overall audit remains nonzero: the
audit intentionally reports missing module-level workflow E2E coverage.
`npm run gaps` probes the live Factory/Customer setup and writes the endpoint-to-screen and
eight-point module inventory to [GAP_FACTORY_CUSTOMER.md](./GAP_FACTORY_CUSTOMER.md).
Portal cards marked Available only indicate setup prerequisites and successful login probes;
they do not mean the underlying workflows are complete.

## Demo accounts

These accounts are created only in the isolated local demo database:

| Portal / role | Login | Password | Notes |
|---|---|---|---|
| Warehouse admin | `admin` | `admin123` | Admin warehouse routes |
| Warehouse manager | `manager1` | `manager123` | Manager reports and read-only customer account review |
| Warehouse salesman | `salesman1` | `sales123` | Sales order routes and assigned customer approvals |
| Warehouse picker | `picker1` | `pick123` | Picking routes |
| Factory admin | `factory_admin` | `Gie@Demo2026` | Factory dashboard |
| Factory departments | `factory_<department>` | `Gie@Demo2026` | Department-scoped accounts |
| Office manager | `manager1` | `manager123` | Separate Office portal session |
| Customer with prices | `demo@gie.local` | `Gie@Demo2026` | Active customer account |
| Customer without prices | `demo-unpriced@gie.local` | `Gie@Demo2026` | Catalogue must not show prices |
| Pending customer | `demo-pending@gie.local` | `Gie@Demo2026` | Login is blocked pending approval |

Use demo credentials only in local development.

## Browser checks

1. **Landing:** confirm the four portal cards reflect the current API status and fit at mobile,
   tablet, and desktop widths.
2. **Customer account ownership:** sign in as Admin, open **Customer Accounts**, and assign the
   pending demo registration to a salesman. Managers can review the queue but cannot assign or
   approve. The assigned salesman sees only their accounts and can approve; approving changes demo
   state, so run the demo reset below to restore the pending account.
3. **Customer pricing:** sign in as `demo@gie.local` and confirm catalogue prices are visible.
   Repeat with `demo-unpriced@gie.local` and confirm no prices are rendered. The pending user
   should not be able to sign in.
4. **Customer requests:** add an item to the request cart and verify the cart count. Submitting
   creates a local customer request; it is not an email or a production order.
5. **Factory:** sign in as `factory_admin` and confirm the live dashboard loads. The sidebar
   workflow buttons are not yet wired to complete Factory workflows.
6. **Office:** sign in as the Office manager and confirm the read-only overview loads. Office
   source routes are GET-only.
7. **Local tools:** open `http://localhost:5173/garment-erp/#/dev` and
   `http://localhost:5173/garment-erp/#/dev/outbox`. Outbox messages are stored locally; no
   external email is sent.

The automated browser suite covers these smoke paths, but does not yet verify full order,
production, shipment, or warehouse reconciliation lifecycles.

## Reset demo records

The idempotent seed can refresh demo records without deleting non-demo database rows:

```bash
npm run seed:demo
npm run seed:demo -- --reset
```

`--reset` deletes documents explicitly marked `is_demo: true` and local demo product images,
then recreates the demo dataset. It preserves non-demo records. Do not substitute
`npm run db:reset` unless you deliberately intend to reset the entire isolated local database.

## Current gaps

- Factory dashboard is available, but its workflow navigation does not yet provide end-to-end
  UI for purchase orders, materials, production, QC, packing, dispatch, or costing.
- Customer request tracking is currently a request-status list; confirmation and shipment
  tracking are not complete workflows.
- GRN/dispatch reconciliation and broader Office reports/activity views remain incomplete.
- The full check reports the missing module-level E2E coverage in [LOCAL_STATUS.md](./LOCAL_STATUS.md).
- Local build/test success does not establish production security, deployment readiness, or
  operational certification.
