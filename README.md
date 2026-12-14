# Deevotics One API

Manufacturing services for Deevotics One by [Deevotics Technologies](https://deevotics.com).

The planned web and API origins are `https://one.deevotics.com` and
`https://api-one.deevotics.com`. Keep the existing deployment URLs until DNS,
TLS and reverse proxy routing are verified. Then set the optional
`PUBLIC_API_URL` environment value to the verified API origin and build Flutter
with the same origin in `API_BASE_URL`. This configuration does not change
the listening port or the `/api` routes. Preserve existing database settings,
platform JWT issuer, audience and signing secrets during the branding rollout.

## Project documentation

- [Architecture and domain workflow](docs/architecture.md)
- [Backend v1 logic notes](docs/cut_optimizer_backend_v1_logic.md)
- [Agent guidance](AGENTS.md)

Keep architecture and workflow reference material in `docs/`; keep this project README and `AGENTS.md` at the repository root.

## Manufacturing workflow

Customer Order → Order Item → Order Part → Generate Pieces → Optimization Engine → Layout → Layout Sheets → Reserve Sheet Inventory → Cut Job → Create Offcuts → Piece Processes → QC → Package → Shipment → Delivered

## Production deployment

### Required environment

Configure these values through the deployment platform's secret/environment settings. Do not commit production credentials or a production `.env` file.

- `DATABASE_URL`: PostgreSQL connection string for the target environment.
- `JWT_SECRET`: random secret with at least 32 characters.
- `NODE_ENV`: set to `production`.
- `PORT`: optional; defaults to `3000`.

The Prisma CLI configuration requires `DATABASE_URL` to be set when Prisma commands run, including client generation.

### Release steps

1. Provision PostgreSQL and take a backup before schema changes.
2. Install dependencies with development dependencies available in the build/release environment: `npm ci`.
3. Build the generated Prisma client and TypeScript output: `npm run build`.
4. Apply checked-in production migrations against the target database: `npx prisma migrate deploy`.
5. Start the service: `npm start`.

Run migrations once per release before routing traffic to the new application version. Do not use `npm run db:migrate` or `npm run db:update` against production; both use `prisma migrate dev` and are intended for development. The generated client in `src/generated/` and compiled output in `dist/` are ignored by Git and recreated by the build step.

If the runtime image omits development dependencies, build the application and run `prisma migrate deploy` in a build/release stage that includes them, then copy the compiled `dist/` output into the runtime image with production dependencies installed.

## Platform administration

Set `PLATFORM_JWT_SECRET` independently of `JWT_SECRET` using a fresh value from
`openssl rand -hex 32`. Keep it in the deployment secret store or an ignored
local .env file. The default lifetime is 15 minutes. Set the product-specific
issuer and audience as shown in .env.example.

Run `npm run build`, then `npx prisma migrate deploy` on the intended database.
Migration 20261213000000_platform_users moves existing Super Admin identities,
password hashes and billing actor references in one transaction. It locks the
affected tables while moving references and restores the append-only trigger
before commit. Resolve any unassigned company users or additional foreign keys
before retrying a blocked migration. No reset or seed is required.

Use `npm run platform:create-admin` in a terminal for a new account. Use
`npm run platform:reset-password` for a migrated account, especially if the
old login form prefilled its credentials. Both commands prompt for the password
without echoing it. Password changes, resets and logout revoke all sessions
for that platform account.

Open `/login?mode=platform`. Platform authentication uses POST login, GET me,
POST change-password and POST logout under `/api/platform/auth`. Password changes
accept `currentPassword` and `newPassword`. Company login remains at `/login`.
The API limits platform login and password changes to ten attempts per minute
per client IP per server process.

Use `/api/platform/companies` to list and create companies. Update a company
with PUT on its ID, including `isActive` to suspend or reactivate it. Under
`/api/platform/companies/:companyId`, GET factories, GET or POST users, and
PUT users/:id. Create the initial company administrator with role `ADMIN`.
Users belong to a company. The schema has no per-user factory assignments.
Platform billing uses `/api/platform` and company billing uses
`/api/company/subscription`. See [subscription management](docs/subscription-management.md).

Run `npm run test:platform` against a migrated local smartindone development
database for integration checks. It creates temporary accounts and companies
and removes them when finished.
