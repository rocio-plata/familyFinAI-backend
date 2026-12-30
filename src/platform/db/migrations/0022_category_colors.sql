-- Guarda en las categorías sin color el que hoy muestran la app y la web según su posición, para
-- que reordenarlas no se lo cambie. No modifica las que ya tienen color.
WITH "positioned" AS (
  SELECT
    "id",
    row_number() OVER (PARTITION BY "family_id", "type" ORDER BY "display_order") - 1 AS "position"
  FROM "categories"
)
UPDATE "categories" SET "color" = (ARRAY[
  'sage', 'amber', 'slate', 'coral', 'plum', 'olive', 'ocean', 'rose',
  'sand', 'indigo', 'brick', 'teal', 'lavender', 'mustard', 'mauve', 'graphite'
])[("positioned"."position" % 16) + 1]
FROM "positioned"
WHERE "categories"."id" = "positioned"."id" AND "categories"."color" IS NULL;
