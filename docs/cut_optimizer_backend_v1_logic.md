# Deevotics One Backend — V1 Logic Reference

**Last updated:** 2026-10-02  
**Backend:** Node.js + TypeScript + Prisma + PostgreSQL  
**Frontend:** Flutter

## Purpose

This document records the backend logic and architectural decisions currently implemented for Deevotics One V1. It is intended as a future reference so development can continue without re-discovering why the current code behaves the way it does.

## 1. Core Business Flow

```text
Order → Order Items → Parts → Pieces
                    ↓
                Optimization
                    ↓
        Optimization Material Groups
                    ↓
          Optimization Layouts
                    ↓
          Optimization Sheets
                    ↓
       Layout Items / Pieces
                    ↓
        Physical Sheet Allocation
                    ↓
                Production
```

Inventory is separate but connected to physical sheet allocation:

```text
Material / Hardware
        ↓
Inventory Balance
        ↓
Inventory Transactions
```

## 2. Core V1 Principles

### Optimization is initially virtual

Running optimization calculates a layout. It does **not** reserve physical inventory.

`OptimizationSheet.sheetId` remains `NULL` after optimization generation.

Physical sheets are allocated when a generated layout is selected.

```text
RUN OPTIMIZATION
    ↓
Generate virtual layout
    ↓
Review layouts
    ↓
SELECT LAYOUT
    ↓
Allocate physical inventory
```

### Optimization number, not versioning

V1 uses an optimization number and does not maintain complex V1/V2/V3 optimization versions.

If new pieces are added after an optimization has already been generated or committed, the preferred V1 approach is to create another optimization rather than mutate an already committed layout.

### Physical and virtual sheets are different

**Physical Sheet** represents real inventory.

It belongs to:

- Material
- Warehouse
- Dimensions
- Thickness
- Sheet type
- Physical lifecycle status

**OptimizationSheet** represents a sheet used by a calculated layout.

It stores:

- `sheetNo`
- width
- height
- thickness
- optional `sheetId`

Before selection:

```text
OptimizationSheet.sheetId = NULL
```

After allocation:

```text
OptimizationSheet.sheetId = physical Sheet ID
```

`sheetNo` is only the sequence inside the optimization layout. It is not the physical inventory identifier.

## 3. Inventory Architecture

### InventoryBalance

`InventoryBalance` is the aggregate stock summary.

Conceptually:

```text
Material + Warehouse → InventoryBalance
Hardware + Warehouse → InventoryBalance
```

Important fields:

```text
onHand
reserved
```

Available stock is calculated:

```text
available = onHand - reserved
```

`available` is not stored separately.

### InventoryTransaction

`InventoryTransaction` is the immutable inventory history/audit trail.

It records:

- material or hardware
- warehouse
- quantity
- transaction type
- reference type
- reference ID
- notes
- creation time

Current stock comes from `InventoryBalance`; history comes from `InventoryTransaction`.

## 4. Inventory Transaction Types

```text
PURCHASE_IN
PRODUCTION_OUT
TRANSFER_IN
TRANSFER_OUT
ADJUSTMENT_IN
ADJUSTMENT_OUT
RETURN_IN
DAMAGE_OUT
RESERVE
RELEASE
```

`quantityChange` is always positive. The transaction type determines the direction.

| Transaction | onHand | reserved |
|---|---:|---:|
| PURCHASE_IN | +qty | — |
| RETURN_IN | +qty | — |
| ADJUSTMENT_IN | +qty | — |
| TRANSFER_IN | +qty | — |
| PRODUCTION_OUT | -qty | -qty |
| DAMAGE_OUT | -qty | — |
| ADJUSTMENT_OUT | -qty | — |
| TRANSFER_OUT | -qty | — |
| RESERVE | — | +qty |
| RELEASE | — | -qty |

## 5. Inventory Reference Types

Current references include:

```text
PURCHASE_ORDER
OPTIMIZATION
OPTIMIZATION_LAYOUT
ORDER
PACKAGE
SHIPMENT
TRANSFER
STOCK_COUNT
```

For sheet allocation, the important reference is:

```text
OPTIMIZATION_LAYOUT
```

## 6. Physical Sheet

The current physical `Sheet` represents actual material inventory.

Important fields:

```text
id
sheetCode
materialId
warehouseId
width
height
thickness
type
status
parentId
createdAt
updatedAt
```

The finalized model does **not** use `projectId` or `isOffcut`.

## 7. Sheet Types

```text
FULL
OFFCUT
```

`FULL` is normally newly received stock.

`OFFCUT` is usable remaining material created from another physical sheet.

The parent relationship is stored using `parentId`.

## 8. Sheet Status Lifecycle

Current statuses:

```text
AVAILABLE
RESERVED
IN_PRODUCTION
USED
SCRAPPED
```

Normal lifecycle:

```text
AVAILABLE → RESERVED → IN_PRODUCTION → USED
```

Alternative scrap flows:

```text
AVAILABLE → SCRAPPED
RESERVED → SCRAPPED
IN_PRODUCTION → SCRAPPED
```

Transfer is only allowed while `AVAILABLE`.

## 9. Full Sheet Creation

Creating full sheets represents receiving physical stock.

Input:

```text
materialId
warehouseId
width
height
thickness
quantity
notes
referenceId
```

Created sheets:

```text
type = FULL
status = AVAILABLE
```

Inventory:

```text
InventoryBalance.onHand += quantity
```

Transaction:

```text
PURCHASE_IN
```

The operation is transactional.

## 10. Offcut Creation

Current V1 rule:

```text
Parent sheet must be IN_PRODUCTION
```

Dimensions must fit within the parent:

```text
offcut.width <= parent.width
offcut.height <= parent.height
```

The new sheet:

```text
type = OFFCUT
status = AVAILABLE
parentId = parent.id
```

Creating an offcut does **not** increment aggregate inventory balance.

## 11. Sheet Reservation

Reservation:

```text
AVAILABLE → RESERVED
```

Inventory:

```text
reserved += 1
```

`onHand` does not change.

Transaction:

```text
RESERVE
referenceType = OPTIMIZATION_LAYOUT
```

A sheet cannot be reserved unless it is `AVAILABLE`.

## 12. Sheet Release

Release:

```text
RESERVED → AVAILABLE
```

Inventory:

```text
reserved -= 1
```

`onHand` does not change.

Transaction:

```text
RELEASE
```

## 13. Start Production

Start production:

```text
RESERVED → IN_PRODUCTION
```

Inventory balance does not change at this point.

The reservation remains represented by `InventoryBalance.reserved`.

## 14. Consume Sheet

After production consumes the sheet:

```text
IN_PRODUCTION → USED
```

Inventory:

```text
onHand -= 1
reserved -= 1
```

Transaction:

```text
PRODUCTION_OUT
```

## 15. Scrap Sheet

A sheet can be scrapped from:

```text
AVAILABLE
RESERVED
IN_PRODUCTION
```

It cannot be scrapped if already:

```text
USED
SCRAPPED
```

Inventory effect:

- `AVAILABLE`: `onHand -= 1`
- `RESERVED`: `onHand -= 1`, `reserved -= 1`
- `IN_PRODUCTION`: `onHand -= 1`, `reserved -= 1`

Transaction:

```text
DAMAGE_OUT
```

Final status:

```text
SCRAPPED
```

## 16. Sheet Transfer

V1 allows transfer only for `AVAILABLE` sheets.

Source warehouse:

```text
onHand -= 1
```

Destination warehouse:

```text
onHand += 1
```

The physical sheet's `warehouseId` is updated.

Two transactions are created:

```text
TRANSFER_OUT
TRANSFER_IN
```

A sheet cannot be transferred to the same warehouse.

## 17. Optimization Structure

```text
Optimization
    ↓
OptimizationMaterialGroup
    ↓
OptimizationLayout
    ↓
OptimizationSheet
    ↓
OptimizationLayoutItem
    ↓
OptimizationPiece
    ↓
Piece
```

A material group contains pieces optimized together because they use the same material.

## 18. Optimization Material Group Lifecycle

```text
READY → OPTIMIZING → COMPLETED
```

Failure:

```text
OPTIMIZING → FAILED
```

The backend first atomically claims a `READY` group by changing it to `OPTIMIZING`. This prevents two requests from optimizing the same group simultaneously.

## 19. V1 Optimization Algorithm

Current characteristics:

- deterministic
- row-based packing
- largest pieces first
- rotation supported
- kerf supported
- multiple sheet sizes supported
- offcuts preferred
- deterministic tie breakers
- remaining areas calculated
- physical inventory is not reserved during generation

Current kerf:

```text
4
```

This is a V1 packing algorithm, not a full nesting/CNC optimizer.

## 20. Piece Sorting

Pieces are sorted by area, largest first.

Deterministic tie breakers are used so identical input produces the same layout consistently.

## 21. Piece Rotation

The placement logic checks:

```text
normal orientation
rotated orientation
```

A piece is accepted if either orientation fits.

The layout item records:

```text
rotated = true / false
```

## 22. Row-Based Placement

The current placement model uses:

```text
x
y
rowHeight
```

A piece is placed horizontally. Kerf is added between pieces.

When the current row cannot accommodate the next piece:

```text
move to next row
```

When the sheet cannot accommodate another row:

```text
create/select another sheet template
```

## 23. Sheet Template Selection

The optimizer reads currently available physical sheets.

These sheets are used as capacity/templates only. They are **not reserved** during optimization.

Preference:

1. `OFFCUT`
2. smaller usable area
3. older stock

## 24. Virtual Optimization Sheets

Generated layouts create `OptimizationSheet` records with:

```text
sheetId = NULL
```

The virtual sheet stores:

```text
sheetNo
width
height
thickness
```

This allows multiple layouts to be generated/reviewed before physical stock is committed.

## 25. Layout Persistence

A generated layout stores:

```text
OptimizationLayout
OptimizationSheet
OptimizationLayoutItem
OptimizationRemainingArea
```

Initial layout status:

```text
GENERATED
```

Metrics include:

```text
efficiencyPercent
totalWasteArea
totalSheetArea
sheetCount
```

## 26. Layout Items

Each placed piece becomes an `OptimizationLayoutItem` with:

```text
optimizationSheetId
optimizationPieceId
x
y
width
height
rotated
```

This data is consumed by the Flutter `sheet_viewer`.

## 27. Remaining Areas

After placement, unused areas are calculated and stored as:

```text
OptimizationRemainingArea
```

with:

```text
x
y
width
height
status
```

Initial status:

```text
PENDING
```

These areas represent unused sheet space and can later support offcut/reuse workflows.

## 28. Optimization Metrics

```text
totalSheetArea
totalPieceArea
```

Efficiency:

```text
efficiencyPercent =
    totalPieceArea / totalSheetArea * 100
```

Waste:

```text
totalWasteArea =
    totalSheetArea - totalPieceArea
```

Sheet count:

```text
plannedSheets.length
```

## 29. Layout Selection

Generated layout selection is intended to perform physical inventory allocation.

Flow:

```text
GENERATED
    ↓
find physical sheets
    ↓
reserve physical sheets
    ↓
assign OptimizationSheet.sheetId
    ↓
SELECTED
```

Selection and allocation must be transactional.

The intended rule is:

> Either the complete layout is allocated, or nothing is changed.

## 30. Physical Sheet Matching

Each virtual `OptimizationSheet` requires a physical `Sheet`.

Matching considers:

```text
material
thickness
dimensions
status = AVAILABLE
```

The same physical sheet cannot be assigned twice within one selection operation.

Preference remains:

1. OFFCUT
2. smaller usable area
3. older stock

## 31. Allocation and Reservation

When a physical sheet is allocated:

```text
Sheet:
AVAILABLE → RESERVED
```

and:

```text
InventoryBalance.reserved += 1
```

Transaction:

```text
RESERVE
referenceType = OPTIMIZATION_LAYOUT
referenceId = layoutId
```

Then:

```text
OptimizationSheet.sheetId = physicalSheet.id
```

## 32. Transaction Boundary for Layout Selection

Layout selection, physical allocation, reservation, and virtual-to-physical linking should happen in the same Prisma transaction.

Conceptually:

```text
BEGIN

load layout
validate layout

find physical sheet #1
reserve #1
assign #1

find physical sheet #2
reserve #2
assign #2

...

mark layout SELECTED

COMMIT
```

If any required sheet cannot be allocated:

```text
ROLLBACK
```

No partial reservation should remain.

## 33. Layout Cancellation

Cancellation is not allowed after:

```text
IN_PRODUCTION
```

or:

```text
COMPLETED
```

When a selected layout is cancelled, its reserved physical sheets are released:

```text
RESERVED → AVAILABLE
```

Inventory:

```text
reserved -= 1
```

Transaction:

```text
RELEASE
```

Then:

```text
OptimizationSheet.sheetId = NULL
OptimizationLayout.status = CANCELLED
```

This operation is transactional.

## 34. Optimization Layout Status

Current statuses:

```text
GENERATED
SELECTED
IN_PRODUCTION
COMPLETED
CANCELLED
```

Expected lifecycle:

```text
GENERATED → SELECTED → IN_PRODUCTION → COMPLETED
```

Alternative:

```text
GENERATED → CANCELLED
SELECTED → CANCELLED
```

before production starts.

## 35. Material Group vs Layout Status

These represent different concepts.

### Material Group

Calculation lifecycle:

```text
READY
OPTIMIZING
COMPLETED
FAILED
```

### Optimization Layout

Usage/production lifecycle:

```text
GENERATED
SELECTED
IN_PRODUCTION
COMPLETED
CANCELLED
```

Do not mix these state machines.

## 36. Current API Responsibilities

### Sheet APIs

```http
GET    /sheets
GET    /sheets/:id

POST   /sheets/full
POST   /sheets/offcut

POST   /sheets/:id/reserve
POST   /sheets/:id/release
POST   /sheets/:id/start-production
POST   /sheets/:id/consume
POST   /sheets/:id/scrap
POST   /sheets/:id/transfer
```

### Optimization Material Group APIs

```http
GET  /:materialGroupId
POST /:materialGroupId/run
PUT  /:materialGroupId
```

The main action is:

```http
POST /:materialGroupId/run
```

### Optimization Layout APIs

Core routes:

```http
GET  /:layoutId
POST /:layoutId/select
```

The service also contains layout cancellation logic; the route should remain aligned with the service implementation.

## 37. Important Inventory Rules

### Rule 1 — Transaction history is not current stock

Use:

```text
InventoryBalance
```

for current stock.

Use:

```text
InventoryTransaction
```

for audit/history.

### Rule 2 — Do not store available separately

Always calculate:

```text
available = onHand - reserved
```

### Rule 3 — Physical sheet status is authoritative

For a physical sheet:

```text
Sheet.status
```

is the lifecycle authority.

`InventoryBalance` is the aggregate summary.

They must be changed together by transactional operations.

### Rule 4 — Do not reserve during optimization generation

Optimization generation is calculation only.

Physical reservation happens during layout selection.

### Rule 5 — Production layouts should be frozen

Once production starts, do not casually reassign physical sheets or change piece placement.

## 38. Known V1 Limitations / Follow-Up Areas

### 38.1 Packing algorithm

Current optimizer is row-based, largest-first, with rotation and kerf.

A stronger 2D nesting algorithm can be added later without changing the overall inventory/allocation architecture.

### 38.2 Physical sheet template reuse

The current material-group generation tracks used physical sheet IDs while selecting templates. This can limit generation when only one physical sheet record exists but multiple identical sheets are logically required.

Review this before using the optimizer for very large quantities.

### 38.3 Sheet code generation

Sheet codes currently use an incrementing highest-code approach:

```text
SHEET-0001
SHEET-0002
SHEET-0003
```

This is acceptable for V1 but can have a concurrency race. A database sequence/counter can be introduced later.

### 38.4 Reservation concurrency

Reservation should atomically enforce:

```text
onHand - reserved >= requestedQuantity
```

This is especially important when multiple layout-selection requests can execute concurrently.

## 39. Recommended Mental Model

Think of the backend in three layers.

### Layer 1 — Business objects

```text
Order
Item
Part
Piece
Optimization
```

### Layer 2 — Calculation

```text
OptimizationMaterialGroup
OptimizationLayout
OptimizationSheet
OptimizationLayoutItem
OptimizationRemainingArea
```

### Layer 3 — Physical inventory

```text
Material
Warehouse
Sheet
InventoryBalance
InventoryTransaction
```

The bridge is:

```text
OptimizationSheet.sheetId
        ↓
Physical Sheet
        ↓
Inventory
```

Before layout selection, that bridge is intentionally empty.

## 40. End-to-End Example

Suppose an order requires multiple wardrobe panels.

After parts/pieces are generated:

```text
Pieces
   ↓
Optimization
   ↓
Material Group: 18mm Plywood
```

The optimizer reads available stock:

```text
FULL 2440x1220
FULL 2440x1220
OFFCUT 1800x600
```

It generates a virtual layout:

```text
Optimization Layout
    Sheet 1
    Sheet 2
```

At this point:

```text
OptimizationSheet.sheetId = NULL
```

The user selects the layout.

The backend finds physical stock and reserves the selected sheets:

```text
Sheet: AVAILABLE → RESERVED
Inventory: reserved += 1
Transaction: RESERVE
```

The virtual sheets become linked:

```text
OptimizationSheet → Physical Sheet
```

The layout becomes:

```text
GENERATED → SELECTED
```

Production then moves the physical sheets:

```text
RESERVED → IN_PRODUCTION
```

After consumption:

```text
IN_PRODUCTION → USED
```

and:

```text
onHand -= 1
reserved -= 1
```

with:

```text
PRODUCTION_OUT
```

## 41. Debugging Checklist

Before changing backend logic, ask:

1. Is this a virtual optimization object or a physical inventory object?
2. Should this operation modify `InventoryBalance`?
3. Should an `InventoryTransaction` be created?
4. Does `Sheet.status` need to change?
5. Should the operation be inside a Prisma transaction?
6. Can two requests execute it concurrently?
7. Has the layout entered production?
8. Are we calculating capacity or allocating physical stock?
9. Should `OptimizationSheet.sheetId` still be `NULL`?
10. Will the change affect Flutter `sheet_viewer` data?

## 42. Change Log

Whenever significant backend logic changes, add:

```text
Date:
Module:
Change:
Reason:
Old behavior:
New behavior:
Migration required:
API impact:
Frontend impact:
```

Example:

```text
Date: 2026-10-02
Module: Optimization Material Group
Change: Fixed PlannedSheet.items type
Reason: PlannedLayoutItem was undefined
Old behavior: TypeScript compilation error
New behavior: PlannedSheet.items uses PlacementItem[]
Migration required: No
API impact: None
Frontend impact: None
```

## 43. Final Architecture Summary

The most important separation is:

```text
CALCULATE
    ↓
Optimization
    ↓
Virtual Layout
    ↓
User Selects
    ↓
ALLOCATE
    ↓
Physical Sheets
    ↓
Reserve
    ↓
Production
    ↓
Consume
```

Do not collapse these stages into one operation.

The V1 architecture intentionally separates:

- optimization calculation
- layout selection
- physical inventory allocation
- reservation
- production
- consumption

The system favors:

- simple Prisma models
- explicit state transitions
- transactional inventory updates
- virtual optimization layouts
- physical sheet allocation at selection time
- deterministic V1 optimization
- minimal tables
- no unnecessary JSON layout storage
- no unnecessary optimization versioning

Future changes should preserve these principles unless there is a clear business requirement to change them.
