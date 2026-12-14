BEGIN;
LOCK TABLE "User", "SubscriptionActivityLog", "SubscriptionPayment" IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT FROM "User" WHERE role <> 'SUPER_ADMIN' AND "companyId" IS NULL) THEN
    RAISE EXCEPTION 'Resolve missing company memberships before migrating';
  END IF;
  IF EXISTS (SELECT FROM pg_constraint WHERE confrelid = '"User"'::regclass
    AND conname NOT IN ('SubscriptionActivityLog_performedById_fkey','SubscriptionPayment_verifiedById_fkey')) THEN
    RAISE EXCEPTION 'Review additional User foreign keys before migrating';
  END IF;
END $$;

CREATE TYPE "PlatformRole" AS ENUM ('SUPER_ADMIN');
CREATE TABLE platform_users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL, role "PlatformRole" NOT NULL DEFAULT 'SUPER_ADMIN',
  "isActive" BOOLEAN NOT NULL DEFAULT true, "lastLoginAt" TIMESTAMP(3),
  "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX platform_users_email_key ON platform_users(email);
INSERT INTO platform_users (id,name,email,"passwordHash","isActive","createdAt","updatedAt")
SELECT id,name,email,"passwordHash",status='ACTIVE',"createdAt","updatedAt" FROM "User" WHERE role='SUPER_ADMIN';

ALTER TABLE "SubscriptionActivityLog" ADD COLUMN "platformActorId" TEXT REFERENCES platform_users(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SubscriptionPayment" ADD COLUMN "platformVerifierId" TEXT REFERENCES platform_users(id) ON DELETE SET NULL ON UPDATE CASCADE;
-- The exclusive lock prevents concurrent writes during the actor FK transfer.
ALTER TABLE "SubscriptionActivityLog" DISABLE TRIGGER "SubscriptionActivityLog_append_only";
UPDATE "SubscriptionActivityLog" SET "platformActorId"="performedById", "performedById"=NULL WHERE "performedById" IN (SELECT id FROM platform_users);
ALTER TABLE "SubscriptionActivityLog" ENABLE TRIGGER "SubscriptionActivityLog_append_only";
UPDATE "SubscriptionPayment" SET "platformVerifierId"="verifiedById", "verifiedById"=NULL WHERE "verifiedById" IN (SELECT id FROM platform_users);
DELETE FROM "User" WHERE role='SUPER_ADMIN';
ALTER TABLE "User" DROP CONSTRAINT "User_companyId_fkey", ALTER COLUMN "companyId" SET NOT NULL,
  ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TYPE "UserRole" RENAME TO "LegacyUserRole";
CREATE TYPE "UserRole" AS ENUM ('ADMIN','MANAGER','OPERATOR','SALES');
ALTER TABLE "User" ALTER COLUMN role TYPE "UserRole" USING role::text::"UserRole";
DROP TYPE "LegacyUserRole";
COMMIT;
