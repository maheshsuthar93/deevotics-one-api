-- This is an empty migration.

CREATE UNIQUE INDEX "CompanySubscription_one_current_per_company"
ON "CompanySubscription" ("companyId")
WHERE "status" IN ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');