UPDATE "Optimization" AS optimization
SET "status" = CASE
  WHEN EXISTS (
    SELECT 1
    FROM "OptimizationMaterialGroup" AS material_group
    WHERE material_group."optimizationId" = optimization."id"
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "OptimizationMaterialGroup" AS material_group
    WHERE material_group."optimizationId" = optimization."id"
      AND material_group."status" <> 'COMPLETED'
  ) THEN 'COMPLETED'::"OptimizationStatus"
  WHEN EXISTS (
    SELECT 1
    FROM "OptimizationMaterialGroup" AS material_group
    WHERE material_group."optimizationId" = optimization."id"
      AND material_group."status" <> 'READY'
  ) THEN 'IN_PROGRESS'::"OptimizationStatus"
  ELSE 'DRAFT'::"OptimizationStatus"
END
WHERE optimization."status" <> 'CANCELLED';
