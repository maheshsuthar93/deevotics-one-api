-- Keep OrderPart as the single source of truth for grain and rotation rules.
-- Recover a missing directional value from generated Piece snapshots when they agree.
UPDATE "OrderPart" AS part
SET "grainDirection" = (
  SELECT piece."grainDirection"
  FROM "Piece" AS piece
  WHERE piece."partId" = part."id"
    AND piece."grainDirection" IN ('LENGTH', 'WIDTH')
  GROUP BY piece."grainDirection"
  ORDER BY COUNT(*) DESC, piece."grainDirection" ASC
  LIMIT 1
)
WHERE part."grain" = true
  AND part."grainDirection" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "Piece" AS piece
    WHERE piece."partId" = part."id"
      AND piece."grainDirection" IN ('LENGTH', 'WIDTH')
    GROUP BY piece."partId"
    HAVING COUNT(DISTINCT piece."grainDirection") = 1
  );

-- Normalize legacy inconsistent values. A grain flag without an axis cannot
-- provide a directional cutting rule, so disable the flag and use NONE.
UPDATE "OrderPart"
SET "grain" = false,
    "grainDirection" = 'NONE'
WHERE "grainDirection" IS NULL
   OR "grainDirection" = 'NONE';

UPDATE "OrderPart"
SET "grainDirection" = 'NONE'
WHERE "grain" = false
  AND "grainDirection" IN ('LENGTH', 'WIDTH');

ALTER TABLE "OrderPart"
  ALTER COLUMN "grainDirection" SET DEFAULT 'NONE',
  ALTER COLUMN "grainDirection" SET NOT NULL;

ALTER TABLE "Piece"
  DROP COLUMN "rotatable",
  DROP COLUMN "grainDirection";
