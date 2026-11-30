# Factory Permissions

The M1 permission map is generated in `backend/src/modules/shared/permissions.js`.

| Permission | Allowed roles |
|---|---|
| `factory.purchase.manage` | purchase, factory_admin, management |
| `factory.store.manage` | store, factory_admin, management |
| `factory.lab.enter` | lab_coordinator, factory_admin, management |
| `factory.lab.approve` | quality, factory_admin, management |
| `factory.fabric.approve` | quality, factory_admin, management |
| `factory.quality.manage` | quality, factory_admin, management |
| `factory.merchandising.manage` | merchandiser, factory_admin, management |
| `factory.cutting.manage` | cutting, factory_admin, management |
| `factory.production.manage` | production, factory_admin, management |
| `factory.jobwork.manage` | jobwork_manager, factory_admin, management |
| `factory.finishing.manage` | finishing, factory_admin, management |
| `factory.packing.manage` | packing, factory_admin, management |
| `factory.dispatch.manage` | dispatch, factory_admin, management |
| `factory.approve.management` | management, factory_admin |
| `factory.accounts.manage` | accounts, factory_admin, management |

Factory API guards check both portal access and department permissions. UI hiding is not authorization.
