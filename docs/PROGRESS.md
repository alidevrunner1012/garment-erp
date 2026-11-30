# Progress

Source of truth for implementation progress.

## M0 - Audit and safety net

- Status: complete; waiting for approval to proceed to M1.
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

- Status: core implementation complete; production-flow gate passed.

## M9 - RBAC, integrity and load seed

- Status: core implementation complete; final regression gate passed.

## M10 - Factory accounts and costing

- Status: complete; M10 gate passed.

## M11 - Warehouse additive layer

- Status: complete; M11 gate passed.

## M12 - Customer portal

- Status: complete; M12 gate passed.

## M13 - Office portal

- Status: complete; M13 gate passed.

## M14 - Security and data hardening

- Status: complete; M14 gate passed.

## Part 2 pre-flight

- Status: green; 27/27 backend tests pass.
- Stabilized transaction test setup by preserving collections and clearing rows between cases.

## Open questions

- No answer is required for M0; proceed to M1 only after explicit approval.
- No legacy risk is changed without separate approval.
- Take a database backup before every migration or destructive operation.
