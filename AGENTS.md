# Deevotics One Backend Agent Guide

## Project map

- `src/server.ts` starts the Express server; `src/app.ts` configures middleware and mounts `src/routes.ts` under `/api`.
- `src/modules/<feature>/` owns feature routes, controllers, Zod validation, and services. Keep HTTP handling in controllers and domain/data work in services.
- `src/config/` contains environment and shared Prisma setup. Reuse the shared Prisma client from `src/config/prisma.ts`.
- `src/utils/` contains cross-module helpers.
- `prisma/schema.prisma` is the database source of truth; checked-in migrations are under `prisma/migrations/`.
- `docs/architecture.md` describes the API structure and important domain rules. Read it and the affected module/schema before changing workflow behavior.

## Implementation rules

- Follow neighboring TypeScript patterns and keep changes within the owning module where practical.
- Validate request bodies, params, and query values with Zod in the module validation file. Do not trust client-supplied company or factory ownership; derive the authenticated company from the established auth context and verify related records belong to it.
- Preserve existing API paths, response envelopes, and status codes unless the requested change needs a contract change. Use `sendResponse` and existing error handling patterns.
- When adding an endpoint, register it in the module router. For a new feature module, also mount its router in `src/routes.ts`.
- Keep business rules and Prisma operations in services. Use transactions when a multi-step write must remain consistent.
- Edit `prisma/schema.prisma` for schema changes, then create an appropriate migration for development. Never hand-edit generated Prisma output in `src/generated/`.
- Keep secrets and real environment values out of source control. Prisma CLI commands require `DATABASE_URL`; a TypeScript build can use a local placeholder URL for client generation when no database operation is involved.
- Do not run migrations against production or an unspecified database. `npm run db:update` uses the development migration flow.
- Preserve domain distinctions documented in the schema and architecture, including production machines versus inventory hardware, and backend-generated identifiers versus client input.

## Build and commands

Run commands from the backend repository root:

```sh
npm run dev
npm run build
npm run prisma:generate
npm run db:update
```

`npm run build` generates the Prisma client and runs `tsc`. It does not require a live database connection, but Prisma configuration requires `DATABASE_URL` to be set. `npm start` runs the compiled server and does require valid runtime environment settings and database access.

Never run a database migration against production or an unspecified database. `npm run db:update` uses the development migration flow.
