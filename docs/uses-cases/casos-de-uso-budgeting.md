# Budgeting — Casos de uso

> Estado (2026-12-03): modelo de **presupuestos por mes** implementado y probado (unitarias,
> integración PostgreSQL y e2e). Sustituye al modelo recurrente con excepciones
> (`BudgetConfiguration` / `BudgetPeriodStatus`). Contrato HTTP en `docs/api-contract.md` §3.5.

Contexto `Budgeting` (subdominio de soporte). Cualquier miembro de la familia (`OWNER` o `MEMBER`)
puede consultar y gestionar presupuestos.

## Modelo

**`Budget`** (Aggregate Root): familia + categoría de gasto + mes (`Period`, `YYYY-MM`) + monto
límite (`Money`, entero en la unidad menor, mayor que cero).

- Como máximo uno por familia, categoría y mes (índice único `budgets_natural_key`).
- Los meses no dependen entre sí: no hay monto recurrente ni copia automática.
- Conserva la moneda con la que se creó.
- `Budgeting` **no acumula lo gastado**: el cliente lo calcula con los movimientos. Por eso no
  escucha eventos de movimientos, y registrar, editar, reclasificar o eliminar uno nunca depende
  del estado de los presupuestos.

El backend no restringe qué meses se pueden editar. La regla "mes en curso y hasta 12 adelante,
pasados solo consulta" la aplica la app.

## Comandos

### 1. CreateBudget

- **Entrada**: `familyId`, `categoryId`, `period`, `limitAmount`.
- **Precondiciones**: la moneda es la de la familia; la categoría es de la familia, está activa y es
  de gasto; no tiene presupuesto en ese mes.
- **Errores**: `FamilyNotFoundError`, `CurrencyMismatchError`, `CategoryNotFoundError`,
  `CategoryNotActiveError`, `CategoryNotExpenseError`, `InvalidBudgetAmountError`,
  `DuplicateBudgetError`.
- **Eventos**: `BudgetCreated`.

### 2. ChangeBudgetAmount

- **Entrada**: `familyId`, `budgetId`, `limitAmount`.
- Cambia solo ese presupuesto (ese mes). Admite categorías archivadas.
- La moneda debe ser la de la familia y la del presupuesto.
- **Errores**: `BudgetNotFoundError` (también si es de otra familia), `CurrencyMismatchError`,
  `InvalidBudgetAmountError`.

### 3. DeleteBudget

- **Entrada**: `familyId`, `budgetId`.
- Elimina solo ese mes. No toca la categoría ni sus movimientos; se puede volver a crear.
- **Errores**: `BudgetNotFoundError`.

### 4. CopyPreviousMonthBudgets

- **Entrada**: `familyId`, `period` (destino). El origen es siempre el mes inmediatamente anterior.
- **Precondiciones**: el destino no tiene presupuestos y el origen tiene al menos uno.
- Copia categoría y monto de las categorías activas; omite las archivadas y devuelve cuántas omitió
  (`omittedArchivedCount`). Si todas están archivadas, no crea nada y lo informa.
- **Todo o nada**: la inserción es una única transacción que vuelve a comprobar que el destino está
  vacío. Repetirla no sobrescribe ni duplica.
- No convierte montos: si algún presupuesto a copiar está en una moneda distinta a la actual de la
  familia, no se copia ninguno (`CurrencyMismatchError`).
- **Errores**: `BudgetPeriodNotEmptyError`, `NoBudgetsToCopyError`, `CurrencyMismatchError`.
- **Eventos**: un `BudgetCreated` por presupuesto creado.

## Queries

### 5. GetBudgets

- **Entrada**: `familyId`, `period` (opcional; por defecto el mes en curso en
  `REPORTING_TIMEZONE`).
- Devuelve solo los presupuestos de ese mes (identificador, categoría, mes y límite), incluidos los
  de categorías archivadas. El orden no está garantizado: la app usa el de las categorías.

## Reacciones a otros contextos

### 6. OnCategoryDeletedHandler

`CategoryDeleted` (`Financial Tracking`) elimina todos los presupuestos de esa categoría, de todos
los meses. Archivar una categoría **no** los elimina.

## Reglas en otros contextos

El cambio de moneda de la familia (`Family & Access`) solo se bloquea (`ACTIVE_BUDGETS_EXIST`) si
hay presupuestos del **mes en curso o futuros**. Los de meses pasados no bloquean y conservan su
moneda.

## Datos del modelo anterior

La migración `0016_monthly_budgets` crea la tabla `budgets` y copia de cada configuración **activa**
cuya categoría de gasto sigue existiendo:

- el mes en curso (según `America/Santiago`), con la excepción del mes o el monto predeterminado;
- cada mes con excepción propia;
- cada mes pasado con gasto registrado, con el límite que tenía.

No se copian las configuraciones desactivadas, las huérfanas (categoría eliminada) ni los montos 0.
El monto recurrente **no** se proyecta a meses futuros sin excepción. Las tablas
`budget_configurations` y `budget_period_statuses` se conservan sin uso; eliminarlas queda pendiente.

## Pendientes

- Eliminar las tablas del modelo anterior cuando ya no se necesiten.
- `OnCategoryDeletedHandler` corre después de borrar la categoría y fuera de su transacción: si
  fallara, quedarían presupuestos huérfanos (no hay reintento).
- Crear un presupuesto a la vez que se cambia la moneda o se elimina la categoría no está
  serializado.
- Alertas de presupuesto excedido (`BudgetOverspent`): fuera de alcance con este modelo.
