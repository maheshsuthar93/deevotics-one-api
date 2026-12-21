BEGIN;
ALTER TABLE "CompanySubscription" DROP CONSTRAINT "CompanySubscription_factory_count_positive_check",
 ADD CONSTRAINT "CompanySubscription_capacity" CHECK ("licensedFactoryCount" > 0 OR
 ("licensedFactoryCount" = 0 AND COALESCE("featuresSnapshot" @> '{"factories":false,"orders":false}'::jsonb,false))) NOT VALID;
ALTER TABLE "SubscriptionInvoice" DROP CONSTRAINT "SubscriptionInvoice_factory_count_check",
 ADD CONSTRAINT "SubscriptionInvoice_capacity" CHECK ("newFactoryCount" > 0 OR
 ("newFactoryCount" = 0 AND "type" <> 'FACTORY_UPGRADE' AND COALESCE("featuresSnapshot" @> '{"factories":false,"orders":false}'::jsonb,false)));
ALTER TABLE "SubscriptionPlan" DROP CONSTRAINT "SubscriptionPlan_prices_positive_check",
 ADD CONSTRAINT "SubscriptionPlan_catalog_prices" CHECK (("monthlyPricePerFactory">0 AND "yearlyPricePerFactory">0)
 OR ("code"='ENTERPRISE' AND "monthlyPricePerFactory"=0 AND "yearlyPricePerFactory"=0)) NOT VALID;

-- Professional starts at INR 29,999 for two factories. Enterprise requires a negotiated rate.
INSERT INTO "SubscriptionPlan" ("id","name","code","monthlyPricePerFactory","yearlyPricePerFactory","sortOrder","updatedAt")
SELECT gen_random_uuid()::text, name, code, price, price*12, position, now()
FROM (VALUES ('Quotation','QUOTATION',1499,0),('Basic','BASIC',14999,1),
 ('Professional','PROFESSIONAL',14999.50,2),('Enterprise','ENTERPRISE',0,3)) AS catalog(name,code,price,position)
ON CONFLICT ("code") DO UPDATE SET
 "monthlyPricePerFactory"=CASE WHEN excluded."code"='ENTERPRISE' THEN "SubscriptionPlan"."monthlyPricePerFactory" ELSE excluded."monthlyPricePerFactory" END,
 "yearlyPricePerFactory"=CASE WHEN excluded."code"='ENTERPRISE' THEN "SubscriptionPlan"."yearlyPricePerFactory" ELSE excluded."yearlyPricePerFactory" END,
 "sortOrder"=excluded."sortOrder", "updatedAt"=now();
UPDATE "SubscriptionPlan" SET "features"=COALESCE(NULLIF("features",'null'::jsonb),'{}'::jsonb)
 || '{"customers":true,"projects":true,"quotations":true}'::jsonb ||
 CASE WHEN "code"='QUOTATION' THEN '{"orders":false,"factories":false,"warehouses":false,"inventory":false,"production":false,"shipments":false}'::jsonb
 ELSE '{"orders":true,"factories":true,"warehouses":true,"inventory":true,"production":true,"shipments":true}'::jsonb END
 WHERE "code" IN ('BASIC','PROFESSIONAL','ENTERPRISE','QUOTATION');
UPDATE "CompanySubscription" s SET "featuresSnapshot"=COALESCE(NULLIF(s."featuresSnapshot",'null'::jsonb),'{}'::jsonb)||p."features"
 FROM "SubscriptionPlan" p WHERE p.id=s."planId" AND p.code IN ('BASIC','PROFESSIONAL','ENTERPRISE')
 AND s.status IN ('TRIAL','ACTIVE','PAST_DUE','SUSPENDED','PENDING','CANCELLED');
COMMIT;
