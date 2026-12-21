-- Null feature maps retain their legacy unrestricted access.
UPDATE "SubscriptionPlan"
SET "features" = "features" || '{"quotations":true}'::jsonb
WHERE jsonb_typeof("features") = 'object';

UPDATE "CompanySubscription"
SET "featuresSnapshot" = "featuresSnapshot" || '{"quotations":true}'::jsonb
WHERE jsonb_typeof("featuresSnapshot") = 'object';
