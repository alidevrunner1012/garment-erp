# Decisions

## Test and boundary libraries

- Jest + Supertest + MongoDB Memory Server: execute characterization, transaction and HTTP tests locally.
- Architecture boundary enforcement uses `backend/scripts/checkBoundaries.js`, which rejects direct imports
  from Factory modules into legacy Warehouse folders and allows shared modules.

No new runtime UI or business library was added in M1.
