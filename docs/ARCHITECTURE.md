# Architecture

The application remains a modular monolith: one Express process and one MongoDB database.

- Legacy Warehouse code stays in `backend/src/{controllers,models,routes,services,middleware,scripts}`.
- Shared code is under `backend/src/modules/shared`.
- Factory code is under `backend/src/modules/factory`.
- Legacy API mounts remain under `/api/*`.
- Factory API mounts are under `/api/v1/factory/*`.
- Public portal status is under `/api/public/*`.
- Frontend routes remain legacy-compatible and will add lazy portal route trees.

One `users` collection is used for staff identity. Legacy missing additive fields receive Warehouse-only
defaults. Factory and Warehouse sessions use separate tokens and audiences.
