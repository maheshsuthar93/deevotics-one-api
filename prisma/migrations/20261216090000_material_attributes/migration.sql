BEGIN;
LOCK TABLE "Material" IN ACCESS EXCLUSIVE MODE;

CREATE TYPE "MaterialBrand" AS ENUM ('GREENPANEL', 'GREENPLY', 'CENTURYPLY', 'ACTION_TESA', 'MERINO', 'GREENLAM', 'ROYALE_TOUCHE', 'FORMICA', 'ARCHIDPLY', 'DURO', 'KITPLY', 'VIRGO', 'GENERIC');
CREATE TYPE "MaterialColor" AS ENUM ('WHITE', 'OFF_WHITE', 'IVORY', 'CREAM', 'BEIGE', 'BLACK', 'GREY', 'LIGHT_GREY', 'DARK_GREY', 'BROWN', 'LIGHT_BROWN', 'DARK_BROWN', 'RED', 'BLUE', 'GREEN', 'YELLOW', 'ORANGE', 'PINK', 'PURPLE', 'NATURAL', 'WALNUT', 'OAK', 'TEAK', 'WENGE', 'MAPLE', 'ASH');
CREATE TYPE "MaterialFinish" AS ENUM ('RAW', 'MATTE', 'GLOSSY', 'HIGH_GLOSS', 'SEMI_GLOSS', 'TEXTURED', 'SUEDE', 'SATIN', 'WOOD_GRAIN', 'SUPER_MATTE', 'SOFT_TOUCH', 'EMBOSSED', 'POLISHED');

-- Accept differences in case, spacing and separators, plus unambiguous aliases.
-- Preserve unknown text by aborting the entire transaction before conversion.
CREATE FUNCTION pg_temp.material_option(raw text, options text[]) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  WITH token AS (
    SELECT regexp_replace(upper(raw), '[[:space:]_-]+', '', 'g') AS key
  )
  SELECT option FROM unnest(options) AS option, token
  WHERE replace(option, '_', '') = CASE key
    WHEN 'MATT' THEN 'MATTE'
    WHEN 'SUPERMATT' THEN 'SUPERMATTE'
    WHEN 'GRAY' THEN 'GREY'
    WHEN 'LIGHTGRAY' THEN 'LIGHTGREY'
    WHEN 'DARKGRAY' THEN 'DARKGREY'
    ELSE key END
$$;

DO $$
DECLARE unknown_values text;
BEGIN
  SELECT string_agg(DISTINCT format('%s=%L', field, raw), ', ')
    INTO unknown_values
  FROM "Material" m CROSS JOIN LATERAL (VALUES
    ('brand', m.brand, enum_range(NULL::"MaterialBrand")::text[]),
    ('color', m.color, enum_range(NULL::"MaterialColor")::text[]),
    ('finish', m.finish, enum_range(NULL::"MaterialFinish")::text[])
  ) attrs(field, raw, options)
  WHERE raw ~ '[^[:space:]]' AND pg_temp.material_option(raw, options) IS NULL;
  IF unknown_values IS NOT NULL THEN
    RAISE EXCEPTION 'Unmapped material attributes: %', unknown_values;
  END IF;
END $$;

ALTER TABLE "Material"
  ALTER COLUMN brand TYPE "MaterialBrand"
    USING pg_temp.material_option(brand, enum_range(NULL::"MaterialBrand")::text[])::"MaterialBrand",
  ALTER COLUMN color TYPE "MaterialColor"
    USING pg_temp.material_option(color, enum_range(NULL::"MaterialColor")::text[])::"MaterialColor",
  ALTER COLUMN finish TYPE "MaterialFinish"
    USING pg_temp.material_option(finish, enum_range(NULL::"MaterialFinish")::text[])::"MaterialFinish";

-- Default dimensions are receipt suggestions. Only stock identity belongs here.
-- PostgreSQL 15+ enforces uniqueness even when optional attributes are absent.
CREATE UNIQUE INDEX "Material_company_specification_key" ON "Material" (
  "companyId", type, unit, thickness, brand, color, finish, "grainDirection",
  lower(btrim(regexp_replace(coalesce("designCode", ''), '[[:space:]]+', ' ', 'g'))),
  lower(btrim(regexp_replace(coalesce(specification, ''), '[[:space:]]+', ' ', 'g')))
) NULLS NOT DISTINCT;

COMMIT;
