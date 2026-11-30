# Data Model

## Legacy Warehouse

Core collections include `users`, `customers`, `products`, `variants`, `racks`, `orders`, `orderitems`,
`picklogs`, `shortages`, reconciliations and `stockledgers`. Legacy collection names are frozen.

## Shared

- `audit_logs`: append-only audit history.
- `atomic_counters`: document and block counters.
- `shared_idempotency`: quantity/money action idempotency records.
- `shared_settings`: editable system settings.
- `shared_feature_flags`: portal enabled/maintenance status.

## Additive users fields

- `portals`: `['warehouse']` by default for existing users.
- `factory_roles`: factory department roles.
- `token_version`: monotonic session revocation version.
