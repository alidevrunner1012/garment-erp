# Local development handover

## Current state

- The local application is running at `http://localhost:5173/garment-erp/`.
- The API is running on port `5001`; health and readiness return HTTP 200.
- MongoDB uses the isolated replica set on `127.0.0.1:27018`. The standalone service on
  port `27017` was left untouched.
- All four portal flags and seven seeded login probes report available/successful.
- Demo reset was exercised: 1,057 demo-tagged documents were removed, all non-demo collection
  counts stayed unchanged, and the demo data was reseeded.
- Current seed has 1,059 demo-tagged records.

## Verification

- Backend: 45 tests pass across 12 suites.
- Browser smoke tests: 5/5 pass.
- Authenticated GET probes: 53/53 pass.
- Stock, stage, and finished-goods integrity checks report zero drift.
- Production build excludes the local-only control-panel implementation.
- `npm run gaps` reaches the local API and writes a live Factory/Customer endpoint-to-screen
  inventory. Current snapshot: 0/13 modules ACTIVE; the C1 account-approval slice is 5/8, and
  Factory navigation still has inert buttons. Portal status `available` means prerequisites
  pass, not that modules are production-ready.
- `npm run check` still exits nonzero intentionally: 17 of 22 audited modules lack
  module-level E2E coverage. See [LOCAL_STATUS.md](./LOCAL_STATUS.md) for the matrix and
  machine-readable report.

## Next implementation priorities

1. Connect the Factory navigation to working purchase-order, materials, production, QC,
   packing, dispatch, and costing screens.
2. Complete customer request confirmation and shipment lifecycle/tracking.
3. Implement and reconcile warehouse GRN and dispatch workflows.
4. Finish Office reports/activity views and add role-specific browser golden paths.
5. Execute the manual checks in [LOCAL_GUIDE.md](./LOCAL_GUIDE.md), then refresh this handover.

This is a local development handover, not a production deployment approval. Production
security, operational monitoring, backup/restore, performance, and deployment configuration
have not been certified.
