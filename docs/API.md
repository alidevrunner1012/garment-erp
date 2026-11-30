# API

## Legacy

Legacy routes remain under `/api/*` and retain their existing success/error response shapes.

## Public

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/public/portals` | Portal availability and maintenance flags |

## Factory foundation

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/v1/factory/auth/login` | Factory staff login |
| GET | `/api/v1/factory/auth/me` | Re-read current Factory identity |
| GET | `/api/v1/factory/dashboard` | Permission-protected Factory dashboard |

Factory responses use the standard success/error envelope. Validation failures use `VALIDATION_ERROR`.
