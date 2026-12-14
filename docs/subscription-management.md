# Subscription management

## Lifecycle

- A Super Admin creates a seven-day trial for an eligible company. Trial history is retained and blocks another free trial.
- Paid activation and renewal create pending quotations. Company Admin submits the full manual payment against a quote; only Super Admin verification changes it to `VERIFIED` and activates or renews the subscription.
- A renewal before expiry or during paid grace extends from the existing end date. A renewal after expiry begins at verification time.
- Expired trials move directly to `EXPIRED`. Paid terms move to `PAST_DUE` at expiry and receive seven days of grace before `EXPIRED`.
- Reactivation is allowed only while saved trial, paid, or grace dates remain valid. Suspended subscriptions whose saved entitlement and grace dates have elapsed are reconciled to `EXPIRED`.
- Suspended subscriptions remain read-only even if later cancelled. Super Admin must resolve pending quotations and paid unapplied invoices before suspending, so payment settlement cannot silently reactivate a suspended company.
- Refunds mark the payment `REFUNDED`; the subscription remains unchanged. Any corresponding suspension or cancellation is a separate Super Admin decision.
- Legacy plan and factory-count mutation endpoints now return `409`; commercial changes must use renewal or factory upgrade quotations.

## Access and factory limits

Subscription write access is checked for orders, production, shipments, sheet operations, inventory transactions, materials, and hardware. Effective access is evaluated from saved dates as well as stored status, so an overdue `ACTIVE` row receives its seven-day grace period even before the expiry job updates it. Read routes remain available after expiry. Plan feature switches are read from `featuresSnapshot` and cannot be overridden by Flutter input.

Factory creation and reactivation count only active factories and enforce the licensed count in serializable transactions. A quantity reduction is rejected when it would fall below the company's active factory count. There is no user-count limit.

## Reminder queue and provider integration

The daily server job creates these `QUEUED` reminder records:

- Trial ending in three days and one day.
- Paid subscription ending in seven days and three days.
- Grace period ending in three days and one day.
- Subscription expiry.

Reminder queue, claim, delivery, and failure events are stored in the append-only `SubscriptionActivityLog`; the event key makes generation idempotent and lease entries prevent concurrent workers from claiming the same reminder. This keeps the Prisma model count at five. `SubscriptionReminderNotifier` and `dispatchDueSubscriptionReminders` are the provider integration point. No email or push provider is configured. A future provider should use the stable reminder key as its idempotency key; delivery is at least once. Successful and failed attempts remain as append-only activity events.

## Database setup

Apply the additive migrations in timestamp order after the existing subscription migrations, then regenerate Prisma Client. No runtime environment variables were added. The current server uses `DATABASE_URL` through the existing configuration.

## Invoice, activity, and provider architecture

The additive schema defines `SubscriptionInvoice` and append-only
`SubscriptionActivityLog` records. Existing payments retain their required
`subscriptionId`; the new `invoiceId` is nullable so historical payment rows
are preserved without inventing invoices, invoice numbers, or tax details.
An invoice-less legacy payment is rejected by the new settlement service and
needs manual reconciliation before it can settle an invoice.

`PaymentProviderAdapter` is provider-neutral. `ManualPaymentProvider` requires
an authorized Super Admin review and returns a normalized trusted verification
result. `PaymentSettlementService` validates that result, checks invoice,
amount, and currency, marks the payment and invoice settled, records activity,
and applies the entitlement inside the same serializable transaction. The
scheduled worker applies paid invoices whose `effectiveAt` is in the future.
Nothing in the browser or Flutter client can call the internal settlement
service directly.

The verification controller currently preserves a legacy fallback for
invoice-less payment rows so the existing activation flow continues to work.
That path still uses the older direct subscription update. New invoice-linked
payments use the shared settlement service. Once the invoice creation flow is
deployed and historical rows are reconciled, remove the fallback so all manual
verification uses the common settlement boundary.

Manual transfer records must not include credentials in `providerMetadata`.
Future Razorpay or Stripe adapters must verify server-side signatures and
provider status before producing a normalized result; webhook events need
durable unique event IDs, retry state, and deduplication. They must call the
existing settlement service only after verification. Provider network calls
must stay outside the settlement transaction. No gateway SDK, webhook endpoint,
gateway adapter, or automatic recurring payment was added.

The migrations add PostgreSQL enum values before using them in later tables and
indexes. They move any existing reminder rows into activity events before
dropping the reminder table, then add a nullable invoice link and provider
references without replacing existing payment data. The additive company
request activity migration was applied to the local `smartindone` development
database. Prisma subsequently reported the database schema up to date. Check
migration status against the deployment database and reconcile legacy payments
before deployment.

## API additions

- `GET /api/platform/subscription-dashboard`
- `GET /api/platform/invoices` and `GET /api/platform/invoices/:invoiceId`
- `POST /api/platform/companies/:companyId/invoices/activation`
- `POST /api/platform/subscriptions/:id/invoices/renewal`
- `POST /api/platform/subscriptions/:id/invoices/factory-upgrade`
- `PATCH /api/platform/invoices/:invoiceId/cancel`
- `POST /api/company/subscription/invoices/:invoiceId/payments`
- `GET /api/platform/subscriptions/:id/activity`
- `GET /api/company/subscription/invoices` and
  `GET /api/company/subscription/invoices/:invoiceId`
- `GET /api/company/subscription/activity`
- `POST /api/company/subscription/renewal-request`
- `POST /api/company/subscription/factory-upgrade/request`
- `PATCH /api/platform/subscriptions/:id/cancel`

Activation and renewal requests create expiring quotations with snapshots of
the explicitly supplied seller/customer tax details. Company Admins can submit
a full payment attempt against their own quotation; they cannot choose amount
or currency. Factory upgrade quotations use remaining paid-period proration.
Renewal quotations can snapshot plan, billing cycle, custom price, and factory
quantity changes for next-period application. One pending/unapplied quote per
company prevents conflicting changes. Quote references use random unique IDs;
they are not legal tax invoice numbers. Official invoice number generation and
issuance are intentionally separate pending accounting approval.

Company Admin renewal and factory upgrade requests are persisted as
`SubscriptionActivityLog` events. The request schemas do not accept negotiated
pricing or payment amounts; only Super Admin quote creation can set commercial
terms. Once a payment attempt is submitted for a future factory quantity
reduction, factory activation is capped at the requested renewal quantity so
the paid downgrade can be applied safely. Rejected or cancelled attempts
release that scheduled capacity reservation.

The invoice endpoints and common settlement path are now connected for new
invoice-backed workflows. Legacy direct activation, renewal, and current-term
mutation routes return `409` with guidance to use invoice quotations. The
verification endpoint retains a compatibility path only for old invoice-less
payment records. The tax API requires explicit GST registration status, rate,
supply classification, place of supply, and seller/customer snapshots; it
does not infer these from customer address or claim legal GST compliance.

### Request examples

Create an activation quotation (Super Admin):

```json
{
  "planId": "<plan-id>",
  "billingCycle": "MONTHLY",
  "pricingType": "STANDARD",
  "licensedFactoryCount": 2,
  "discountAmount": "0.00",
  "gstRate": "18.00",
  "supplyType": "INTRA_STATE",
  "customerName": "Example Furniture Pvt Ltd",
  "customerGstin": "27ABCDE1234F1Z5",
  "placeOfSupply": "IN-MH",
  "sacCode": "<CA-reviewed SAC>",
  "taxRegistrationStatus": "REGISTERED",
  "sellerDetailsSnapshot": {
    "legalName": "Example Manufacturing Pvt Ltd",
    "gstin": "27ABCDE1234F1Z5",
    "country": "India"
  },
  "quoteExpiresAt": "<future ISO-8601 timestamp>"
}
```

The response uses the normal API envelope and returns `data.subscription` and
`data.invoice`; the invoice carries a unique `quoteNumber`, tax component
snapshots, the amount/currency, and the effective billing period. It does not
set a legal `invoiceNumber` or `issuedAt`.

Submit a manual payment against that quote (Company Admin):

```json
{
  "paymentMethod": "BANK_TRANSFER",
  "transactionReference": "BANK-REF-123",
  "paymentDate": "<ISO-8601 timestamp>",
  "idempotencyKey": "<client-generated unique key>"
}
```

The backend takes amount and currency from the invoice. Super Admin verifies
the attempt through `PATCH /api/platform/payments/:paymentId/verify`; this invokes
`ManualPaymentProvider`, then `PaymentSettlementService`. A repeated request
with the same idempotency key returns the original attempt. Never treat a
frontend success state as a verified payment.
