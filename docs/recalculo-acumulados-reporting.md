# Recálculo de los acumulados de Reportes

`category_period_aggregates` y `payment_method_period_aggregates` se mantienen solo con eventos.
Hasta la incorporación de `ItemOccurredOnChanged`, cambiar la fecha de un movimiento a otro mes lo
dejaba acumulado en el mes anterior. La corrección **no repara** lo ya guardado.

## Por qué hace falta recalcular

Si algún movimiento cambió de mes antes de la corrección:

- el dashboard y los reportes de los dos meses muestran totales equivocados;
- borrar, reclasificar, cambiar el medio de pago, el monto o la fecha de un movimiento de esos
  meses puede seguir respondiendo `400` (`REPORTING.INVALID_ITEM_COUNT` o error de monto)
  **después** de haber guardado el cambio. Con la corrección, mover la fecha también actualiza los
  acumulados, así que también puede fallar así sobre datos descuadrados.

Los datos se pueden reconstruir por completo desde `financial_items`, que es la fuente correcta.

## 1. Diagnóstico (solo lectura)

Devuelve las filas que no coinciden con los movimientos. Sin filas, no hay nada que recalcular.
Sustituir `America/Santiago` si el servidor define otro `REPORTING_TIMEZONE`.

```sql
WITH expected AS (
  SELECT f.family_id, d.kind, d.key,
         to_char((f.occurred_on AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM')
           AS period,
         COALESCE(SUM(f.amount_minor) FILTER (WHERE f.type = 'EXPENSE'), 0) AS expense,
         COALESCE(SUM(f.amount_minor) FILTER (WHERE f.type = 'INCOME'), 0) AS income,
         COUNT(*) AS items
  FROM financial_items f
  CROSS JOIN LATERAL (VALUES ('category', f.category_id), ('payment_method', f.payment_method_id))
    AS d(kind, key)
  GROUP BY 1, 2, 3, 4
), stored AS (
  SELECT family_id, 'category' AS kind, category_id AS key, period,
         total_expense_minor AS expense, total_income_minor AS income, item_count AS items
  FROM category_period_aggregates
  UNION ALL
  SELECT family_id, 'payment_method', payment_method_id, period,
         total_expense_minor, total_income_minor, item_count
  FROM payment_method_period_aggregates
)
SELECT family_id, kind, key, period,
       s.expense AS stored_expense, e.expense AS expected_expense,
       s.income AS stored_income, e.income AS expected_income,
       s.items AS stored_items, e.items AS expected_items
FROM expected e
FULL JOIN stored s USING (family_id, kind, key, period)
WHERE (COALESCE(s.expense, 0), COALESCE(s.income, 0), COALESCE(s.items, 0))
      IS DISTINCT FROM (COALESCE(e.expense, 0), COALESCE(e.income, 0), COALESCE(e.items, 0))
ORDER BY family_id, period, kind;
```

## 2. Recálculo

Reemplaza las dos tablas en una transacción. Ejecutar **después** de desplegar la corrección, con
copia de seguridad previa. El bloqueo impide escrituras de movimientos mientras dura.
Hacerlo sin actividad: los acumulados se actualizan después de guardar el movimiento y fuera de esa
transacción, así que una petición a medias podría contarse dos veces. Repetir después el diagnóstico.

```sql
BEGIN;
LOCK TABLE financial_items IN SHARE MODE;

DELETE FROM category_period_aggregates;
INSERT INTO category_period_aggregates
  (family_id, category_id, period, total_expense_minor, total_income_minor, currency, item_count)
SELECT family_id, category_id,
       to_char((occurred_on AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM'),
       COALESCE(SUM(amount_minor) FILTER (WHERE type = 'EXPENSE'), 0),
       COALESCE(SUM(amount_minor) FILTER (WHERE type = 'INCOME'), 0),
       MIN(currency), COUNT(*)
FROM financial_items
GROUP BY 1, 2, 3;

DELETE FROM payment_method_period_aggregates;
INSERT INTO payment_method_period_aggregates
  (family_id, payment_method_id, period, total_expense_minor, total_income_minor, currency,
   item_count)
SELECT family_id, payment_method_id,
       to_char((occurred_on AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM'),
       COALESCE(SUM(amount_minor) FILTER (WHERE type = 'EXPENSE'), 0),
       COALESCE(SUM(amount_minor) FILTER (WHERE type = 'INCOME'), 0),
       MIN(currency), COUNT(*)
FROM financial_items
GROUP BY 1, 2, 3;

COMMIT;
```

Si una familia tuviera movimientos de distinta moneda en un mismo mes y categoría o medio de pago,
la suma no tendría sentido. Comprobarlo antes (debe devolver cero filas):

```sql
SELECT family_id, category_id,
       to_char((occurred_on AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM') AS period
FROM financial_items
GROUP BY 1, 2, 3
HAVING COUNT(DISTINCT currency) > 1;

SELECT family_id, payment_method_id,
       to_char((occurred_on AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM') AS period
FROM financial_items
GROUP BY 1, 2, 3
HAVING COUNT(DISTINCT currency) > 1;
```
