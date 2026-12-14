# Inventory and production rollout

The migration is `prisma/migrations/20261213170000_inventory_integrity/migration.sql`. It changes existing tables only. Coordinate the client and API deployment with the migration. Previous clients omit package and transfer warehouse fields. Pause stock writes and take a verified backup before deploying. Validate on a copy first using `npx prisma migrate deploy`, then regenerate the client and compile with `npm run build`. The SQL runs in a transaction and locks affected stock tables. A failed migration requires reviewing Prisma migration status before retrying.

## Existing data

- A warehouse and its factory must share the same company. The same applies to order and package, order and optimization, and sheet, parent, warehouse and material. Linked parents must use the same material.
- For inventory records with both item IDs or neither ID, investigate the original stock document. The migration aborts on ambiguous items, wrong companies, out-of-scale quantities, inconsistent sheet thicknesses, fractional count stock or invalid balances. Null minimum stock becomes zero.
- For loaded hardware, verify the original PACKAGE_OUT movement. Other package lines require exactly one matching active warehouse with a hardware balance in the order factory. If multiple warehouses match, obtain the actual assignment from packing records and prepare a reviewed explicit backfill before proceeding. Never delete legitimate balances to force a match.
- Existing PACKING lines reserve hardware. PACKED lines deduct it, following the previous application behavior of deducting only at load. LOADED lines retain their original deductions. Check any external/manual package adjustments before deployment.
- Sheet-backed balances are rebuilt from physical rows. Verify missing sheets before rollout, particularly warehouses with positive balances and no physical records. SHEET excludes offcuts. SQM and SQFT include actual usable sheet and offcut area. KG uses quantity movements. Existing generated layouts without an allocated sheet have no recorded grain snapshot and default to NONE. Recalculate affected directional layouts before selection.
- Old transaction history remains intact. Corrections use new movements. The database rejects updates and deletes on history.

## API examples

All paths are under `/api`. The server derives company ownership from the authenticated session. Examples show request bodies and selected response fields inside the usual response envelope. Dimensions are in mm. Send positive JSON numbers for quantities. Database decimal results are JSON strings and may omit trailing zeroes. Use up to three decimal places. Hardware units other than METER and KG require integers.

### Materials and hardware

`POST /materials`

```json
{"name":"Oak MDF","type":"MDF","unit":"SHEET","brand":"Example","color":"Oak","finish":"Matte","specification":"Interior","designCode":"O1","thickness":18,"defaultWidth":1220,"defaultHeight":2440,"grainDirection":"LENGTH"}
```

Material identity becomes fixed once stock, movements, parts or optimization groups depend on it. Sheet dimensions remain editable defaults. A non-interchangeable variant needs its own material code.

`POST /hardwares`

```json
{"name":"Oak tape","type":"EDGE_BAND","unit":"METER","modelNumber":"O1","size":"22 mm","warehouseId":"11111111-1111-4111-8111-111111111111","quantity":10.125,"minStock":2.5,"referenceId":"22222222-2222-4222-8222-222222222222"}
```

### Receipts and stock

`POST /sheets/full` accepts 1–1000 sheets per request. Omit grainDirection to inherit the material direction. Override it with NONE, LENGTH or WIDTH.

```json
{"materialId":"33333333-3333-4333-8333-333333333333","warehouseId":"11111111-1111-4111-8111-111111111111","width":1220,"height":2440,"quantity":3,"referenceId":"44444444-4444-4444-8444-444444444444"}
```

`GET /sheets?type=OFFCUT&warehouseId=11111111-1111-4111-8111-111111111111` supports FULL or OFFCUT alongside existing pagination and search. Use sheetCode as the QR payload. The sheet transfer endpoint `POST /sheets/{id}/transfer` takes sourceWarehouseId, warehouseId (destination) and an optional referenceId.

A sample row from `GET /inventory-balances` after reserving one full sheet follows.

```json
{"onHand":"3","reserved":"1","available":"2","minStock":"0","lowStock":false,"fullSheetCount":3,"offcutCount":1,"offcutAreaSqm":"0.09","material":{"unit":"SHEET"}}
```

`GET /inventory-balances/analytics` groups totals under byUnit. Top-level quantity totals cover full sheets. Available equals on hand less reserved. Stock at or below minimum is low. Reusable area covers available offcuts only.

### Transfers and adjustments

`POST /inventory-transactions`

```json
{"hardwareId":"cmexample","warehouseId":"11111111-1111-4111-8111-111111111111","destinationWarehouseId":"55555555-5555-4555-8555-555555555555","quantityChange":1.125,"transactionType":"TRANSFER_OUT","referenceId":"66666666-6666-4666-8666-666666666666"}
```

The same response contains both sides. The stock service creates the matching inbound movement.

```json
{"transaction":{"quantityChange":"-1.125","transactionType":"TRANSFER_OUT"},"balance":{"available":"9"},"destination":{"transaction":{"transactionType":"TRANSFER_IN","quantityChange":"1.125"},"balance":{"available":"1.125"}}}
```

Use PURCHASE_IN for receipts, ADJUSTMENT_IN or ADJUSTMENT_OUT for corrections and PRODUCTION_OUT for direct use. A standalone RESERVE and its RELEASE or consumption must use the same referenceId and referenceType. Use the physical sheet routes for sheet movements. The stock service writes sheetId for individual movements. A bulk receipt has one aggregate movement.

Reuse the same UUID referenceId when retrying a receipt, hardware opening, hardware package creation, transfer or quantity movement. Duplicate creation is rejected atomically. Omitting a reference on an unkeyed receipt creates a fresh operation. The Flutter client generates a reference per submission. Manual resubmission creates a fresh reference.

### Production and packaging

Use `POST /optimization-layouts/{id}/select`, then `/start-production` and `/complete-production`. Cancellation before production retains the physical sheet links. Changing the selected alternative cancels the previous selection. Only active warehouses in the order factory qualify. Classify pending areas during production using `PATCH /optimizations/remaining-areas/{id}/classify` with status OFFCUT or SCRAP. The sheet form can also use `POST /sheets/offcut` with parentId, remainingAreaId, width and height from the selected remaining area. A child stays pending until its parent is used.

`POST /packages`

```json
{"orderId":"77777777-7777-4777-8777-777777777777","referenceId":"88888888-8888-4888-8888-888888888888","hardwareItems":[{"hardwareId":"cmexample","warehouseId":"11111111-1111-4111-8111-111111111111","quantity":1.125}]}
```

The returned package has status PACKING and packageHardware entries with warehouseId, hardwareId and decimal quantity. Replace allocations through `PUT /packages/{id}` with hardwareItems. An empty list releases all lines. To edit one line use `PUT /packages/{id}/hardware/{hardwareId}` with warehouseId and quantity. To remove it use DELETE with warehouseId as a query parameter. Pack once via `POST /packages/{id}/pack`. Loading keeps the existing warehouseId request body and performs no deduction.

## Verification

Run `node --import tsx scripts/test-stock.ts` against a disposable migrated PostgreSQL database using the isolated socket under `/tmp/deev-stock-pg` on port 57643. The script verifies its connection before creating fixtures, uses a fresh company each run and leaves test data available for inspection. Never run it against operational data.
