# Architecture

## Runtime path

`src/server.ts` starts the application. `src/app.ts` configures Express JSON parsing and CORS, then mounts the router from `src/routes.ts` at `/api`. Feature routers are mounted at resource paths such as `/api/orders` and `/api/packages`.

## Feature modules

Most features live under `src/modules/<feature>/` and use four files:

- `*.routes.ts` maps HTTP methods and paths to controller handlers.
- `*.controller.ts` parses/validates request data, calls a service, and formats the HTTP response.
- `*.validation.ts` defines Zod schemas for request input.
- `*.service.ts` contains domain operations and Prisma queries.

Shared helpers live in `src/utils/`; environment and database setup live in `src/config/`.

## Data layer

`prisma/schema.prisma` defines the PostgreSQL models and relations. The generated client is output to `src/generated/`. `src/config/prisma.ts` initializes Prisma with `@prisma/adapter-pg` using `DATABASE_URL`.

## Factory machines

Machines are production equipment, separate from inventory `Hardware`. Each machine belongs to one `Factory`; API reads and writes are scoped to the authenticated company through that factory. A supplied factory must belong to the same company.

The machine API is mounted at `/api/machines` and supports paginated list, get-by-ID, create, update, and deactivate operations. Machine types are `CNC`, `PANEL_SAW`, `EDGE_BANDER`, `DRILLING`, and `OTHER`. Names are 2–100 characters; machine type and factory are required; kerf is optional, finite, and non-negative millimeters. Updates can set kerf to `null` to clear the machine override.

The backend generates machine codes; clients must not send or change them. Codes use the company-wide `MCH-0001` sequence and are generated transactionally through `CompanyCodeCounter`. A machine-specific kerf overrides the factory kerf; a null machine kerf means use the factory default.

## Manufacturing flow

The repository describes a flow from customer orders through order items/parts, piece generation, optimization, layouts and sheets, inventory reservation, cutting/offcuts, piece processing and QC, packaging, and shipment/delivery. Changes to a workflow should follow the relations and existing services in the affected modules; treat the schema and current implementation as authoritative where this overview is incomplete.
