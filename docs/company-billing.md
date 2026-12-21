# Company and factory billing

The Super Admin assigns a plan to the existing company after creating its administrator. Use the trial action for a seven-day trial or issue an activation quotation and verify the manual payment. Plan changes use renewal quotations and become effective at the next term for a current paid subscription.

| Plan | Licensed factories | Monthly catalog rate |
| --- | --- | --- |
| QUOTATION | 0 | INR 1,499 per company |
| BASIC | 1 | INR 14,999 per factory |
| PROFESSIONAL | 2–3 | INR 14,999.50 per factory, starting at INR 29,999 |
| ENTERPRISE | 1 or more | Negotiated per factory |

Annual catalog rates start at 12 times the monthly rate. Enterprise uses zero as the catalog placeholder and requires a positive custom rate on paid quotations. Existing company price snapshots and issued invoices retain their original values.

The existing plan code determines the billing basis. The licensed factory count of zero identifies company billing on a subscription. Invoice quantity also stays zero, while the charge is one company rate. The database requires orders and factories to be disabled in these snapshots. Never create a placeholder factory.

## Access and transitions

- The company router refreshes GET `/api/company/access` on navigation. The API independently validates role and subscription access. Account billing remains available for renewals.
- Quotation dashboards use GET `/api/quotations/summary`. The manufacturing dashboard endpoints require orders. Conversion requires both quotation and order grants.
- Resolve draft, approved, in-production or shipped orders, in-progress optimizations, unfinished packing and open shipments before downgrading. If a conflict arises after payment the change remains pending. The dashboard reports the conflict and the server retries on subsequent access. Existing expiry and grace rules continue to apply.
- Retained factories stay active. A manufacturing renewal must cover all active factories. Capacity increases within a manufacturing plan retain the existing factory upgrade workflow.

## Local verification

Run from the API directory against a migrated local test database.

```sh
npm run build
npm test
node --experimental-test-module-mocks scripts/test-company-billing.mjs
node --import tsx scripts/test-quotation.ts
```

The billing test uses Node 22 module mocks to bind services to one PostgreSQL transaction. The transaction rolls back all fixtures, including append-only subscription events.
