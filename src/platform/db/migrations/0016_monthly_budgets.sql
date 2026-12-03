CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" varchar(3) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "budgets_family_period_idx" ON "budgets" USING btree ("family_id","period");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_natural_key" ON "budgets" USING btree ("family_id","category_id","period");
--> statement-breakpoint
-- Datos del modelo recurrente anterior -> presupuestos por mes.
-- De cada configuración activa cuya categoría de gasto sigue existiendo (las huérfanas se
-- descartan) se crean:
--   * el mes en curso (America/Santiago), con la excepción del mes o el monto predeterminado;
--   * cada mes con excepción propia;
--   * cada mes pasado con gasto registrado, con el límite que tenía.
-- Los montos 0 no son presupuestos válidos. Las tablas antiguas no se modifican.
WITH "current" AS (
	SELECT to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY-MM') AS period
), "source" AS (
	SELECT config.*
	FROM "budget_configurations" config
	JOIN "categories" category
		ON category."id" = config."category_id"
		AND category."family_id" = config."family_id"
		AND category."type" = 'EXPENSE'
	WHERE config."is_active"
), "candidates" AS (
	SELECT s."family_id", s."category_id", override."key" AS period,
		(override."value" ->> 'amountMinor')::bigint AS amount_minor,
		override."value" ->> 'currency' AS currency, 1 AS priority
	FROM "source" s, jsonb_each(s."overrides") AS override
	UNION ALL
	SELECT s."family_id", s."category_id", status."period",
		status."limit_amount_minor", status."currency", 2
	FROM "source" s
	JOIN "budget_period_statuses" status
		ON status."family_id" = s."family_id" AND status."category_id" = s."category_id"
	WHERE status."period" < (SELECT period FROM "current")
	UNION ALL
	SELECT s."family_id", s."category_id", (SELECT period FROM "current"),
		s."default_amount_minor", s."default_currency", 3
	FROM "source" s
), "resolved" AS (
	SELECT DISTINCT ON ("family_id", "category_id", period) *
	FROM "candidates"
	ORDER BY "family_id", "category_id", period, priority
)
INSERT INTO "budgets" ("id", "family_id", "category_id", "period", "amount_minor", "currency")
SELECT gen_random_uuid(), "family_id", "category_id", period, amount_minor, currency
FROM "resolved"
WHERE amount_minor > 0
ON CONFLICT DO NOTHING;
