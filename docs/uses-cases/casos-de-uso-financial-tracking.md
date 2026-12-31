# Financial Tracking — Casos de uso

Documentación de los casos de uso del contexto `Financial Tracking` (core domain). Los casos de uso
de categorías, tags, items y medios de pago están implementados; la mayoría está compuesta y
expuesta por HTTP, con repositorios
InMemory/Drizzle y tests unitarios HTTP, de integración y e2e. Sigue la misma
convención usada en `casos-de-uso-family-access.md`: **actor**,
**precondiciones**, **flujo principal**, **flujos alternativos/errores**, **eventos de dominio
disparados**.

Basado en las entidades y value objects ya definidos: `FinancialItem`, `Category`, `Tag`, `CategoryAssignment`, `Money`, `TransactionDate`, `Title`, `Note`, `CategoryIcon`, `CategoryColor`, `FinancialItemType`, `CategoryStatus`/`TagStatus`, y los Domain Services `CategoryDeletionService`/`TagDeletionService`.

> **Estado de implementación**: los casos de uso documentados tienen implementación y tests. La
> numeración incluye handlers de eventos (18–20), variantes de casos ya listados (27–28) y la
> query de Reporting `GetExpensesByPaymentMethod` (29), que no pertenece a este contexto.
> `ReactivateCategory` y `ReactivateTag` están expuestos por HTTP (`POST …/reactivate`). Los casos
> expuestos están compuestos en `financial-tracking.module.ts` y cubiertos por tests de aplicación,
> rutas HTTP, integración PostgreSQL y e2e según corresponda.

---

## FinancialItem

### 1. CreateFinancialItem

Registra un nuevo gasto o ingreso.

- **Actor**: un `Member` de la familia (cualquier rol — según la especificación original, todos los miembros pueden registrar movimientos).
- **Precondiciones**: la familia existe; la categoría indicada existe, pertenece a la familia y está `Active` (no `Deprecated`); si se indica tag, pertenece a esa categoría.
- **Entrada**: `familyId`, `recordedBy` (UserId, del token), `amount`, `currency` (opcional, default `family.defaultCurrency`), `categoryId`, `tagId` (opcional), `title`, `note` (opcional), `occurredOn`.
- **Regla de moneda**: el importe debe usar la moneda actual de la familia; una moneda explícita distinta se rechaza con `SHARED.CURRENCY_MISMATCH`.
- **Regla de fecha**: no puede ser futura. `TransactionDate` admite hasta 5 minutos de adelanto respecto al servidor, para que un dispositivo con el reloj adelantado pueda registrar un movimiento de "ahora"; vale también para editar, transferir y confirmar sugerencias.
- **Flujo principal**:
  1. Se valida cada campo como su Value Object correspondiente (`Money`, `Title`, `Note`, `TransactionDate`).
  2. Se busca la `Category` por `categoryId`; se valida que pertenezca a la familia y esté `Active`.
  3. Si hay `tagId`, se valida que el tag exista dentro de esa categoría y esté `Active`.
  4. Se construye `CategoryAssignment` con ambos.
  5. Se invoca `FinancialItem.create(props, category.type)` — el tipo del item ya **no** es un dato de entrada: se hereda siempre de `category.type`, resuelto por el caso de uso a partir de la categoría ya buscada en el paso 2.
  6. Se persiste vía `FinancialItemRepository.save()`.
- **Errores posibles**: `InvalidMoneyError`, `InvalidTitleError`, `InvalidNoteError`, `FutureTransactionDateError`, `CategoryNotFoundError`, `CategoryNotActiveError`, `TagNotFoundError`, `TagNotActiveError`, `TagDoesNotBelongToCategoryError`.
- **Eventos disparados**: `ItemRecorded`.
- **Nota de diseño (reajuste tipo-categoría)**: el tipo (`Expense`/`Income`) pasó a ser una propiedad inmutable de `Category`, no un dato que el usuario elija al registrar un movimiento — evita inconsistencias como un item `Income` con categoría `"Supermercado"`. Ver `plan-ajuste-tipo-categoria.md` para el detalle completo del rediseño.
- **Categorías por defecto**: al crearse una familia, `CreateDefaultCategoriesOnFamilyCreatedEventHandler` (consume `FamilyCreated`) crea 9 categorías `Expense` (Comestibles, Salud, Restaurantes, Servicios, Compras, Regalos, Familia, Tiempo Libre, Transporte) y 3 `Income` (Salario, Ventas, Otros). Es idempotente: no duplica una categoría si ya existe con el mismo tipo y nombre. Cada una nace con el color de su posición dentro del tipo; la migración `0022_category_colors` asignó el mismo criterio a las que no tenían.

---

### 2. UpdateFinancialItem

Corrige uno o más campos editables de un movimiento ya registrado: monto, fecha, título y/o nota. Unificado en un solo caso de uso (en vez de uno por campo) para reflejar mejor un formulario de edición típico.

- **Actor**: cualquier `Member` de la familia; las rutas actuales no exigen rol `Owner`.
- **Precondiciones**: el `FinancialItem` existe y pertenece a la familia del solicitante.
- **Entrada**: `familyId`, `itemId`, y de forma opcional (solo se aplican los campos presentes): `amount`, `occurredOn`, `title`, `note`.
- **Flujo principal**:
  1. Se busca el `FinancialItem`, validando que pertenezca a la familia.
  2. Por cada campo presente en la entrada, se valida como su Value Object correspondiente (`Money`, `TransactionDate`, `Title`, `Note`) y se aplica con el método de la entidad que corresponda (`updateAmount`, `updateOccurredOn`, `updateTitle`, `updateNote`).
  3. Se persiste.
- **Errores posibles**: `FinancialItemNotFoundError`, `ItemBelongsToTransferError`, `InvalidMoneyError`, `FutureTransactionDateError`, `InvalidTitleError`, `InvalidNoteError`.
- **Parte de una transferencia**: si las dos partes siguen unidas se rechaza con `ItemBelongsToTransferError`; si ya nadie pertenece a las dos familias se permite y las separa para siempre (ver 35–38).
- **Eventos disparados**: `ItemAmountChanged` (solo si `amount` fue parte de la entrada) y `ItemOccurredOnChanged` (solo si `occurredOn` cambia respecto de la fecha guardada; `Reporting` traslada el movimiento al mes nuevo). Los cambios de título/nota no disparan evento propio hoy — a confirmar si algún contexto necesitaría reaccionar a ellos (ver pendientes).
- **Nota de diseño**: este caso de uso **no acepta** `categoryId`/`tagId`. Para cambiar la categoría de un movimiento, el frontend debe invocar `ReclassifyFinancialItem` por separado (dos llamadas si el usuario edita ambos tipos de campo a la vez). El command/DTO de entrada debe tiparse de forma estricta (sin campos opcionales de categoría) para que enviar esos campos por error sea rechazado por TypeScript o por el esquema de validación HTTP, en vez de ignorarse en silencio.

---

### 3. ReclassifyFinancialItem

Cambia la categoría y/o tag de un movimiento.

- **Actor**: mismo criterio que `UpdateFinancialItem`.
- **Precondiciones**: el `FinancialItem` existe; la nueva categoría existe, pertenece a la familia y está `Active`; si hay tag, pertenece a esa categoría y está `Active`.
- **Entrada**: `familyId`, `itemId`, `newCategoryId`, `newTagId` (opcional).
- **Flujo principal**:
  1. Se busca el `FinancialItem`.
  2. Se valida la nueva categoría/tag (mismas reglas que en `CreateFinancialItem`, pasos 2–4).
  3. Se invoca `item.reclassify(newCategoryAssignment, newCategory.type)` — la entidad valida que `newCategory.type` coincida con el tipo actual del item antes de aplicar el cambio.
  4. Se persiste.
- **Errores posibles**: `FinancialItemNotFoundError`, `ItemBelongsToTransferError`, `CategoryNotFoundError`, `CategoryNotActiveError`, `TagNotFoundError`, `TagNotActiveError`, `TagDoesNotBelongToCategoryError`, `CannotReclassifyAcrossTypesError`.
- **Parte de una transferencia**: si las dos partes siguen unidas se rechaza con `ItemBelongsToTransferError`; si ya nadie pertenece a las dos familias se permite y las separa para siempre (ver 35–38).
- **Eventos disparados**: `ItemReclassified`.
- **Nota de diseño (reajuste tipo-categoría)**: no se puede reclasificar un item hacia una categoría de tipo distinto (mover un gasto a una categoría de ingreso) — cambiaría el tipo del item de forma implícita. Se rechaza con `CannotReclassifyAcrossTypesError`.

---

### 4. DeleteFinancialItem

Elimina un movimiento.

- **Actor**: mismo criterio que `UpdateFinancialItem`.
- **Precondiciones**: el `FinancialItem` existe y pertenece a la familia.
- **Entrada**: `familyId`, `itemId`.
- **Flujo principal**:
  1. Se busca el `FinancialItem`.
  2. Se elimina vía `FinancialItemRepository.delete()` (o se marca eliminado, según estrategia de persistencia a definir).
- **Errores posibles**: `FinancialItemNotFoundError`, `ItemBelongsToTransferError`.
- **Parte de una transferencia**: si las dos partes siguen unidas se rechaza con `ItemBelongsToTransferError`; si ya nadie pertenece a las dos familias se permite y las separa para siempre (ver 35–38).
- **Eventos disparados**: `ItemDeleted`.
- **Nota de impacto cruzado**: `Budgeting` y `Reporting` deben "revertir" el efecto que tuvo `ItemRecorded` sobre sus read models (`Budgeting` ya no acumula gasto).

---

## Category

### 5. CreateCategory

Crea una categoría nueva para la familia.

- **Actor**: únicamente el `Owner` de la familia. Decisión tomada para mantener la taxonomía de categorías bajo control administrativo — evita que cualquier miembro modifique una estructura compartida por toda la familia.
- **Precondiciones**: la familia existe; quien solicita es `Owner` de esa familia; no existe ya una categoría **del mismo tipo** con el mismo nombre en la familia, sin importar su estado (`Active` o `Deprecated` — comparación case-insensitive, según la regla que definimos en `CategoryName.equals()`).
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `type` (`Expense` | `Income`, obligatorio), `name`, `icon` (opcional), `color` (opcional). En HTTP, `icon` y `color` son claves string opacas (el color es una clave de la paleta de la app, que el backend solo guarda); si se omite `icon` nace con `icon = null`; si se omite `color` se guarda el que toca por su posición dentro del tipo (paleta de 16 claves, `CategoryColor.forPosition`), para que reordenar no se lo cambie.
- **Flujo principal**:
  1. Se consulta la membresía de `requestedBy` en la familia (`GetFamilyMembershipQuery`, de `Family & Access`) y se valida que su rol sea `Owner`.
  2. Se valida `name` como `CategoryName` y, si vienen, `icon` como `CategoryIcon` y `color` como `CategoryColor` (se recortan, no pueden quedar vacíos y tienen un máximo de 40 caracteres).
  3. Se verifica que no exista otra categoría del mismo tipo con el mismo nombre, sea `Active` o `Deprecated` (una categoría de ingreso puede llamarse igual que una de gasto).
  4. Se invoca `Category.create(familyId, type, name, icon, color, displayOrder)` con `displayOrder` = cantidad de categorías existentes del mismo tipo (queda al final); sin ícono, la entidad conserva `null`; sin color, recibe el de su posición.
  5. Se persiste.
- **Errores posibles**: `InsufficientRoleError`, `InvalidCategoryNameError`, `InvalidCategoryIconError`, `InvalidCategoryColorError`, `DuplicateCategoryNameError`.
- **Eventos disparados**: `CategoryCreated`.
- **Nota de diseño**: una categoría `Deprecated` con el mismo nombre **bloquea** la creación de una nueva — si se deprecó fue porque no se necesitaba, así que no tiene sentido crear un duplicado. Para volver a usarla, el flujo correcto es `ReactivateCategory` (caso de uso 6), no crear una categoría nueva con el mismo nombre.
- **Nota de diseño (reajuste tipo-categoría)**: `type` es obligatorio y sin valor por defecto — se fuerza al usuario a elegir explícitamente `Expense` o `Income` al crear la categoría. Una vez creada, `Category.type` es **inmutable**: no existe `changeType()` en la entidad, ya que cambiarlo dejaría inconsistentes los items históricos ya clasificados bajo esa categoría.

---

### 6. ReactivateCategory

Reactiva una categoría previamente deprecada, permitiendo volver a usarla en nuevos registros.

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Precondiciones**: la `Category` existe y pertenece a la familia; quien solicita es `Owner`.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`.
- **Flujo principal**:
  1. Se consulta la membresía de `requestedBy` y se valida que su rol sea `Owner`.
  2. Se busca la `Category`, validando que pertenezca a la familia.
  3. Se invoca `category.reactivate()` (idempotente — si ya estaba `Active`, no falla); limpia `deprecatedAt`.
  4. Se persiste.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`.
- **Eventos disparados**: `CategoryReactivated` (consumido por `AI Assistance`, simétrico a `CategoryDeprecated`, para volver a sugerir la categoría).

---

### 7. UpdateCategory

Actualiza el nombre y/o el ícono de una categoría existente.

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Precondiciones**: la `Category` existe y pertenece a la familia; quien solicita es `Owner`; si se recibe `newName`, no colisiona con otra categoría de la familia (comparación case-insensitive, sin importar su estado `Active` o `Deprecated` — mismo criterio que `CreateCategory`).
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`, `newName` (opcional) y `newIcon` (opcional) y `newColor` (opcional). `newIcon` y `newColor` pueden ser una clave válida para asignar/cambiarlos o `null` explícito para quitarlos. Al menos uno de los tres campos debe estar presente en HTTP.
- **Flujo principal**:
  1. Se consulta la membresía de `requestedBy` y se valida que su rol sea `Owner`.
  2. Se busca la `Category`, validando que pertenezca a la familia.
  3. Si llega `newName`, se valida como `CategoryName` y se comprueba que no colisione con otra categoría de la familia (excluyendo a la propia).
  4. Si llega `newIcon`, se valida como `CategoryIcon` cuando es string; `null` quita el ícono.
  5. Si llega `newColor`, se valida como `CategoryColor` cuando es string; `null` vuelve al automático: se guarda el que le toca por su posición actual dentro del tipo.
  6. Se invoca `category.rename(newName)`, `category.updateIcon(newIcon)` y/o `category.updateColor(newColor)` solo para los campos presentes.
  7. Se persiste.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `InvalidCategoryNameError`, `InvalidCategoryIconError`, `InvalidCategoryColorError`, `DuplicateCategoryNameError`.
- **Eventos disparados**: ninguno definido — a evaluar si `Reporting`/`AI Assistance` necesitan reaccionar a cambios de nombre, ícono o color.

---

### 8. DeleteCategory

Elimina físicamente una categoría, usando `CategoryDeletionService`.

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Precondiciones**: la `Category` existe y pertenece a la familia; quien solicita es `Owner`; la categoría no tiene `FinancialItem`s asociados.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`.
- **Flujo principal**:
  1. Se consulta la membresía de `requestedBy` y se valida que su rol sea `Owner`.
  2. Se busca la `Category`, validando que pertenezca a la familia.
  3. Se invoca `CategoryDeletionService.delete(category)` — internamente consulta `FinancialItemRepository.countByCategory()`.
  4. Si no tiene items asociados, se elimina físicamente vía `CategoryRepository.delete()`; si tiene, se rechaza.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `CategoryHasAssociatedItemsError`.
- **Eventos disparados**: `CategoryDeleted`; `Budgeting` lo escucha para eliminar los presupuestos de la categoría.
- **Nota de diseño**: una categoría **con items asociados nunca puede eliminarse físicamente** — la única forma de retirarla del uso activo preservando el histórico es `DeprecateCategory` (caso de uso 9). `DeleteCategory` solo aplica a categorías que nunca se usaron.

---

### 9. DeprecateCategory

Marca una categoría como no disponible para nuevos registros, preservando el histórico.

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Precondiciones**: la `Category` existe y pertenece a la familia; quien solicita es `Owner`.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`.
- **Flujo principal**:
  1. Se consulta la membresía de `requestedBy` y se valida que su rol sea `Owner`.
  2. Se busca la `Category`, validando que pertenezca a la familia.
  3. Se invoca `category.deprecate()` (siempre permitido, sin chequeo de items); registra `deprecatedAt`.
  4. Se persiste.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`.
- **Eventos disparados**: `CategoryDeprecated` (consumido por `AI Assistance`, para no sugerir categorías deprecadas).

---

### 10. AddTagToCategory

Agrega un tag nuevo dentro de una categoría.

- **Actor**: únicamente el `Owner` de la familia; la ruta HTTP actual exige `Role.owner()`.
- **Precondiciones**: la `Category` existe, pertenece a la familia y está `Active`; el nombre del tag no colisiona con otro tag existente en esa categoría (comparación case-insensitive).
- **Entrada**: `familyId`, `categoryId`, `tagName`.
- **Flujo principal**:
  1. Se busca la `Category`, validando que pertenezca a la familia y esté `Active` (¿se puede agregar un tag a una categoría deprecada? — se decidió que no, ver pendientes).
  2. Se valida `tagName` y que no colisione con otro tag existente en esa categoría.
  3. Se invoca `category.addTag(tagName)` (agrega al final, con el siguiente `displayOrder`).
  4. Se persiste.
- **Errores posibles**: `CategoryNotFoundError`, `CategoryNotActiveError`, `InvalidTagNameError`, `DuplicateTagNameError`.
- **Eventos disparados**: `TagCreated`.

---

### 11. ReorderCategoryTags

Reordena los tags de una categoría según la preferencia manual del usuario.

- **Actor**: únicamente el `Owner` de la familia; la ruta HTTP actual exige `Role.owner()`.
- **Precondiciones**: la `Category` existe y pertenece a la familia; `orderedTagIds` contiene exactamente los mismos tags que ya tiene la categoría (sin faltantes, sin extras, sin duplicados).
- **Entrada**: `familyId`, `categoryId`, `orderedTagIds` (array completo de `TagId` en el nuevo orden).
- **Flujo principal**:
  1. Se busca la `Category`, validando que pertenezca a la familia.
  2. Se invoca `category.reorderTags(orderedTagIds)` — valida que el array contenga exactamente los mismos tags que ya tiene la categoría, y reasigna `displayOrder` según la posición.
  3. Se persiste.
- **Errores posibles**: `CategoryNotFoundError`, `InvalidTagOrderError` (el array no coincide con los tags actuales de la categoría).
- **Eventos disparados**: ninguno.

---

## Tag

### 12. RenameTag

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`, `tagId`, `newName`.
- **Flujo principal**: análogo a `RenameCategory`, operando sobre el `Tag` dentro de la `Category` (incluyendo la validación de rol `Owner` vía `GetFamilyMembershipQuery`).
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `TagNotFoundError`, `InvalidTagNameError`, `DuplicateTagNameError`.
- **Eventos disparados**: ninguno definido (mismo pendiente que `RenameCategory`).

---

### 13. DeleteTag

Elimina físicamente un tag, usando `TagDeletionService`.

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`, `tagId`.
- **Flujo principal**: análogo a `DeleteCategory` (incluyendo la validación de rol `Owner` vía `GetFamilyMembershipQuery`), usando `TagDeletionService.delete(tag)` (consulta `FinancialItemRepository.countByTag()`).
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `TagNotFoundError`, `TagHasAssociatedItemsError`.
- **Eventos disparados**: ninguno definido.

---

### 14. DeprecateTag

- **Actor**: mismo criterio que `CreateCategory` — únicamente el `Owner`.
- **Entrada**: `familyId`, `requestedBy` (UserId, del token), `categoryId`, `tagId`.
- **Flujo principal**: análogo a `DeprecateCategory` (incluyendo la validación de rol `Owner` vía `GetFamilyMembershipQuery`), invocando `category.deprecateTag(tagId)` (busca el tag dentro de la categoría, invoca `tag.deprecate()` y registra el evento).
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `TagNotFoundError`.
- **Eventos disparados**: `TagDeprecated`.

---

## Queries

### 15. GetFinancialItems

Lista y filtra los movimientos financieros de la familia — corresponde a la "Consulta de items" de la especificación original.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, y filtros opcionales: `period` (rango de fechas), `categoryId`, `tagId`, `type` (Expense/Income).
- **Flujo principal**:
  1. Se consulta `FinancialItemRepository` con los filtros dados.
  2. Se devuelve la lista mapeada a DTO. La ruta añade `transfer` a cada movimiento con `GetTransferLinksQuery`, que resuelve transferencias y familias por lotes (una consulta de cada una).
- **Errores posibles**: ninguno propio (una familia sin movimientos devuelve lista vacía).

---

### 16. GetCategories

Lista las categorías (con sus tags) de la familia — para poblar selectores en la UI y la sección de administración de categorías.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `type` (opcional, `Expense` | `Income`), `includeDeprecated` (opcional, default `false`).
- **Flujo principal**:
  1. Se consulta `CategoryRepository.findByFamilyId()`.
  2. Se filtran las deprecadas si `includeDeprecated` es `false`.
  3. Si se especifica `type`, se filtran solo las categorías de ese tipo — es el filtro que alimenta las pantallas de "categorías de gasto"/"categorías de ingreso".
  4. Se ordena por `displayOrder` y se devuelve la lista (cada categoría con `type`, `icon` y `color` — clave o `null` —, `deprecatedAt` — fecha de archivado o `null` —, `displayOrder` y sus tags ya ordenados por `displayOrder`).
- **Errores posibles**: ninguno propio.

---

## PaymentMethod

### 17. CreateDefaultPaymentMethods

Crea los medios de pago iniciales de una familia y establece el medio predeterminado del creador.

- **Actor**: proceso interno ejecutado al crear una familia.
- **Precondiciones**: la familia y el usuario creador existen.
- **Entrada**: `familyId`, `creatorId`.
- **Flujo principal**:
  1. Se consultan los medios de pago existentes de la familia.
  2. Se crean los faltantes: `Efectivo`, `Tarjeta de Débito`, `Tarjeta de Crédito` y `Transferencia`.
  3. Se busca la preferencia del creador para esa familia.
  4. Si no existe, se crea apuntando a `Efectivo`.
- **Comportamiento repetido**: es idempotente; no duplica medios ni reemplaza una preferencia existente.
- **Eventos disparados**: ninguno.
- **Integración**: `OnFamilyCreatedHandler` consume `FamilyCreated` y ejecuta este caso de uso con el `familyId` y `creatorId` transportados por el evento.

### 18. SetInitialPaymentMethodPreference

Establece el medio de pago predeterminado inicial de un miembro dentro de una familia.

- **Actor**: proceso interno ejecutado al aceptar una membresía.
- **Entrada**: `userId`, `familyId`.
- **Flujo principal**:
  1. Se busca una preferencia existente para `(userId, familyId)`.
  2. Si no existe, se toman los medios de pago **activos** de la familia.
  3. Se elige `Efectivo` si está activo; si no existe o está deprecado, el primer medio activo
     ordenado por nombre (orden alfabético en español), para que la elección sea determinista.
  4. Se crea la preferencia apuntando al medio elegido.
- **Sin medios activos**: si la familia no tiene ningún medio activo, no se crea preferencia y
  el caso de uso termina sin error. El miembro queda sin predeterminado hasta que lo fije con
  `SetDefaultPaymentMethod`; mientras tanto, registrar un movimiento sin `paymentMethodId`
  responde `NoDefaultPaymentMethodSetError`.
- **Comportamiento repetido**: es idempotente y no reemplaza una preferencia existente.
- **Errores posibles**: ninguno de dominio. No lanza error si falta `Efectivo` o si está
  deprecado, para que aceptar una invitación (que publica `InvitationAccepted` después de
  confirmar la membresía) no falle por la preferencia.

### 19. OnInvitationAccepted

Establece automáticamente la preferencia inicial de un miembro cuando acepta una invitación.

- **Actor**: handler interno de `Financial Tracking`.
- **Entrada**: evento `InvitationAccepted` con `familyId` y `acceptedBy`.
- **Flujo principal**:
  1. Se recibe el evento publicado por `Family & Access`.
  2. Se invoca `SetInitialPaymentMethodPreferenceUseCase` con `familyId` y `acceptedBy`.
- **Efecto**: el miembro recibe `Efectivo` como medio predeterminado inicial o, si no está
  activo, otro medio activo de la familia (ver caso 18).
- **Comportamiento repetido**: la idempotencia pertenece al caso de uso invocado.
- **Integración**: handler suscrito en `financial-tracking.module.ts`; asigna la preferencia inicial al aceptar una invitación.

### 20. OnMemberRemoved

Elimina la preferencia de medio de pago de un miembro cuando deja una familia.

- **Actor**: handler interno de `Financial Tracking`.
- **Entrada**: evento `MemberRemoved` con `familyId` y `removedUserId`.
- **Flujo principal**:
  1. Se recibe el evento publicado por `Family & Access`.
  2. Se elimina la preferencia identificada por `(removedUserId, familyId)`.
- **Comportamiento repetido**: no falla si el miembro no tenía una preferencia.
- **Integración**: handler suscrito en `financial-tracking.module.ts`; elimina la preferencia al remover un miembro.

### 21. CreatePaymentMethod

Crea un medio de pago compartido dentro de una familia.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `requestedBy`, `name`.
- **Flujo principal**:
  1. Se valida que quien solicita pertenezca a la familia.
  2. Se verifica que no exista otro medio con el mismo nombre, sin distinguir mayúsculas.
  3. Se crea y persiste el `PaymentMethod` activo.
- **Errores posibles**: `InsufficientRoleError`, `DuplicatePaymentMethodNameError`.
- **Eventos disparados**: ninguno.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods`.

### 22. RenamePaymentMethod

Renombra un medio de pago compartido dentro de una familia.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `requestedBy`, `paymentMethodId`, `newName`.
- **Flujo principal**:
  1. Se valida que quien solicita pertenezca a la familia.
  2. Se busca el medio y se valida que pertenezca a la familia solicitada.
  3. Se verifica que el nuevo nombre no esté usado por otro medio de la familia, sin distinguir mayúsculas.
  4. Se renombra y persiste el `PaymentMethod`.
- **Errores posibles**: `InsufficientRoleError`, `PaymentMethodNotFoundError`, `DuplicatePaymentMethodNameError`.
- **Eventos disparados**: ninguno.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods/:paymentMethodId`.

### 23. GetPaymentMethods

Lista los medios de pago de una familia.

- **Actor**: cualquier `Member` de la familia, con autorización resuelta por la capa HTTP.
- **Entrada**: `familyId`, `includeDeprecated` opcional (por defecto `false`).
- **Flujo principal**:
  1. Se consultan los medios de pago de la familia.
  2. Se excluyen los deprecados por defecto.
  3. Si `includeDeprecated` es `true`, se incluyen medios activos y deprecados.
  4. Se devuelve un DTO con `id`, `familyId`, `name` y `status`.
- **Errores posibles**: ninguno propio; una familia sin medios devuelve una lista vacía.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods`.

### 24. DeprecatePaymentMethod

Marca un medio de pago como deprecado sin eliminarlo, preservando su referencia histórica.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `requestedBy`, `paymentMethodId`.
- **Flujo principal**:
  1. Se valida que quien solicita pertenezca a la familia.
  2. Se busca el medio y se valida que pertenezca a la familia solicitada.
  3. Se verifica que ninguna preferencia de usuario lo use como default.
  4. Se marca como `Deprecated` y se persiste.
- **Errores posibles**: `InsufficientRoleError`, `PaymentMethodNotFoundError`, `PaymentMethodIsSomeonesDefaultError`.
- **Eventos disparados**: ninguno definido.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods/:paymentMethodId/deprecate`.

### 25. DeletePaymentMethod

Elimina físicamente un medio de pago que ya no tiene referencias.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `requestedBy`, `paymentMethodId`.
- **Flujo principal**:
  1. Se valida que quien solicita pertenezca a la familia.
  2. Se busca el medio y se valida que pertenezca a la familia solicitada.
  3. Se verifica que ninguna preferencia lo use como default.
  4. `PaymentMethodDeletionService` verifica que no tenga items asociados.
  5. Se elimina físicamente mediante `PaymentMethodRepository.delete()`.
- **Errores posibles**: `InsufficientRoleError`, `PaymentMethodNotFoundError`, `PaymentMethodIsSomeonesDefaultError`, `PaymentMethodHasAssociatedItemsError`.
- **Eventos disparados**: ninguno definido.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods/:paymentMethodId`.

### 26. SetDefaultPaymentMethod

Establece el medio de pago predeterminado de un usuario dentro de una familia.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `userId`, `familyId`, `paymentMethodId`.
- **Flujo principal**:
  1. Se valida que el usuario pertenezca a la familia.
  2. Se busca el medio y se valida que pertenezca a la familia y esté activo.
  3. Se crea o actualiza la preferencia identificada por `(userId, familyId)`.
- **Errores posibles**: `InsufficientRoleError`, `PaymentMethodNotFoundError`, `PaymentMethodNotActiveError`.
- **Integración HTTP**: implementada en `/families/:familyId/me/default-payment-method`.

### 27. CreateFinancialItem con medio de pago predeterminado

Permite registrar un item sin enviar un medio de pago, resolviéndolo desde la preferencia del usuario.

- **Entrada modificada**: `paymentMethodId` es opcional.
- **Flujo adicional**:
  1. Si se indica `paymentMethodId`, se utiliza ese medio.
  2. Si se omite, se busca la preferencia de `(recordedBy, familyId)`.
  3. Se valida que el medio exista, pertenezca a la familia y esté activo.
  4. Se crea el item y `ItemRecorded` con el ID resuelto.
- **Errores adicionales**: `PaymentMethodNotFoundError`, `PaymentMethodNotActiveError`, `NoDefaultPaymentMethodSetError`.

### 28. UpdateFinancialItem con medio de pago

Permite cambiar opcionalmente el medio de pago de un item existente.

- **Entrada modificada**: `paymentMethodId` es opcional.
- **Flujo adicional**:
  1. Si no se indica, se conserva el medio actual.
  2. Si se indica, se valida que exista, pertenezca a la familia y esté activo.
  3. Se aplica el cambio y se publica `ItemPaymentMethodChanged`.
- **Errores adicionales**: `PaymentMethodNotFoundError`, `PaymentMethodNotActiveError`.

### 29. GetExpensesByPaymentMethod

Lista los gastos agrupados por medio de pago para una familia y período.

- **Entrada**: `familyId`, `period`.
- **Flujo principal**:
  1. Se consultan los agregados del período.
  2. Se resuelven los nombres de los medios, incluyendo deprecados para preservar históricos.
  3. Se usan únicamente los importes de gasto; los ingresos no se incluyen.
  4. Se descartan importes cero y medios ausentes del catálogo.
  5. Se ordena de mayor a menor importe.
- **Salida**: `paymentMethodId`, `paymentMethodName` y `amount`.
- **Errores posibles**: ninguno propio; una familia sin gastos devuelve una lista vacía.
- **Integración HTTP**: query construida en `reporting.module.ts` y ruta implementada en `/families/:familyId/reports/by-payment-method`.

### 30. ReactivateTag

Reactiva un tag previamente deprecado (inversa de `DeprecateTag`).

- **Actor**: únicamente el `Owner`.
- **Entrada**: `familyId`, `requestedBy`, `categoryId`, `tagId`.
- **Flujo principal**: valida rol `Owner`, busca la categoría de la familia, invoca `category.reactivateTag(tagId)` (lanza `TagNotFoundError` si no existe), persiste y publica `TagReactivated`.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `TagNotFoundError`.
- **Integración HTTP**: `POST /families/:familyId/categories/:categoryId/tags/:tagId/reactivate` (204).

---

### 31. ReorderCategories

Reordena las categorías de un tipo para la pantalla de administración.

- **Actor**: únicamente el `Owner`.
- **Entrada**: `familyId`, `requestedBy`, `orderedCategoryIds`.
- **Flujo principal**:
  1. Valida rol `Owner`.
  2. Rechaza listas vacías o con ids repetidos (`InvalidCategoryOrderError`).
  3. Verifica que cada categoría exista en la familia (`CategoryNotFoundError`) y que todas sean del mismo tipo (`InvalidCategoryOrderError`).
  4. Asigna `displayOrder` 0..n-1 a las recibidas; las demás del mismo tipo quedan después, conservando su orden relativo. Las de otro tipo no cambian.
- **Persistencia**: guardar una categoría hace upsert de sus tags (no los borra y reinserta), de modo que reordenar funciona aunque algún tag ya tenga movimientos asociados.
- **Errores posibles**: `InsufficientRoleError`, `CategoryNotFoundError`, `InvalidCategoryOrderError`.
- **Integración HTTP**: `PUT /families/:familyId/categories/order` (204).

### 32. GetDefaultPaymentMethod

Devuelve el medio de pago predeterminado del usuario autenticado en una familia. Es la lectura
simétrica de `SetDefaultPaymentMethod` (brecha BG-01 de la spec 006-payment-methods de la app):
permite preseleccionarlo al registrar movimientos o confirmar sugerencias de IA y advertir antes
de archivar o eliminar el predeterminado propio.

- **Actor**: cualquier `Member` de la familia, con autorización resuelta por la capa HTTP.
- **Entrada**: `userId`, `familyId`.
- **Flujo principal**:
  1. Se busca la preferencia `(userId, familyId)`.
  2. Si existe, se carga el medio de pago al que apunta.
  3. Se devuelve el mismo DTO que `GetPaymentMethods` (`id`, `familyId`, `name`, `status`).
- **Flujos alternativos**: sin preferencia, o si apunta a un medio que ya no existe o es de otra
  familia, devuelve `null` (no es un error: la app debe pedir que se elija uno).
- **Errores posibles**: ninguno propio.
- **Integración HTTP**: `GET /families/:familyId/me/default-payment-method` → `200` con
  `{ paymentMethodId, paymentMethod }`, ambos `null` si no hay predeterminado.

### 33. GetFinancialItem

Devuelve un movimiento de la familia por su id, o `null` si no existe o pertenece a otra familia.

- **Actor**: un miembro de la familia, por HTTP, para ver o enlazar un movimiento; y `AI Assistance`,
  para responder un reintento de `ConfirmSuggestion` con el movimiento ya creado (idempotencia).
- **Entrada**: `familyId`, `itemId`.
- **Errores posibles**: ninguno propio.
- **HTTP**: `GET /families/:familyId/items/:itemId` (miembro); responde `404 FINANCIAL_ITEM_NOT_FOUND` si la query devuelve `null`.

### 34. ReactivatePaymentMethod

Inversa de `DeprecatePaymentMethod`: devuelve a `Active` un medio de pago archivado.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`, `requestedBy`, `paymentMethodId`.
- **Flujo principal**:
  1. Se valida que quien solicita pertenezca a la familia.
  2. Se busca el medio y se valida que pertenezca a la familia solicitada.
  3. Se marca como `Active` y se persiste. Si ya estaba activo no cambia nada (idempotente).
- **Nota**: no se comprueban duplicados, porque `CreatePaymentMethod` y `RenamePaymentMethod` ya
  impiden repetir un nombre entre los medios activos y archivados de la familia.
- **Errores posibles**: `InsufficientRoleError`, `PaymentMethodNotFoundError`.
- **Eventos disparados**: ninguno definido.
- **Integración HTTP**: implementada en `/families/:familyId/payment-methods/:paymentMethodId/reactivate`
  (BG-02 de la spec 006 de la app).

## Transfer

Una transferencia mueve dinero entre dos familias de una misma persona (spec 021 de la app). El agregado
`Transfer` guarda las dos familias, quién la registró y si sus partes se separaron; cada parte es un
`FinancialItem` normal de su familia (gasto en el origen, ingreso en el destino) con `transferId`.

Si una de las dos familias se elimina, la parte de la otra se conserva: `FamilyTransfersStore` separa la
transferencia y guarda el nombre que tenía (`deletedFamilyName`), que `GetTransferLinksQuery` muestra con
`counterpartFamilyDeleted`.

**Unida o separada**: las partes están unidas mientras alguien pertenezca a las dos familias y no se haya
cambiado una por separado. Unidas, solo se cambian con estos casos de uso. Si ya nadie pertenece a las dos,
`UpdateFinancialItem`, `ReclassifyFinancialItem` y `DeleteFinancialItem` funcionan sobre cada parte, y el
primero fija `separatedAt` en la misma transacción (`TransferPartWriter`). La separación es definitiva.

### 35. CreateTransfer

- **Actor**: quien pertenece a las dos familias, con cualquier rol.
- **Entrada**: `id` (lo genera el cliente), `familyId`, `counterpartFamilyId`, `direction` (vista desde
  `familyId`), `requestedBy`, `amount`, `title`, `note`, `occurredOn` y, por cada lado, `categoryId`, `tagId`
  y `paymentMethodId`.
- **Flujo principal**:
  1. Se comprueba que las familias sean distintas y que la persona pertenezca a las dos.
  2. Si el `id` ya existe con el mismo contenido y la misma persona, se devuelve la existente.
  3. Se valida cada lado: moneda de su familia, categoría y etiqueta activas de esa familia y del tipo que
     corresponde, y medio de pago activo de esa familia.
  4. Se guardan la transferencia y las dos partes en una transacción.
- **Errores posibles**: `TransferBetweenSameFamilyError`, `CounterpartFamilyNotAccessibleError`,
  `TransferAlreadyExistsError` y, con el lado en `details.side` (`TransferSideError`), `CurrencyMismatchError`,
  `TransferCategoryTypeMismatchError` y los de categoría, etiqueta y medio de pago.
- **Eventos disparados**: un `ItemRecorded` por parte, después de la transacción.
- **Integración HTTP**: `POST /families/:familyId/transfers`.

### 36. GetTransfer

Devuelve las dos partes. Exige que la transferencia sea de la familia de la ruta, que siga unida y que quien
consulta pertenezca a las dos familias, igual que los casos 37 y 38.

- **Errores posibles**: `TransferNotFoundError`, `TransferNotManageableError`.
- **Integración HTTP**: `GET /families/:familyId/transfers/:transferId`.

### 37. UpdateTransfer

- **Entrada**: datos comunes opcionales (`amount`, `title`, `note`, `occurredOn`), que cambian en las dos partes,
  y por cada lado categoría con etiqueta y/o medio de pago, que cambian solo la suya.
- **Flujo principal**: se valida solo lo que cambia, así que lo archivado que no se toca se conserva; en una
  transacción se bloquea la transferencia, se comprueba que nadie la eliminó ni la separó, y se guardan las dos
  partes. Familias, sentido y quién la registró no cambian.
- **Errores posibles**: los del caso 36 y los de cada lado del caso 35.
- **Eventos disparados**: los de `UpdateFinancialItem` y `ReclassifyFinancialItem` por cada parte cambiada.
- **Integración HTTP**: `PATCH /families/:familyId/transfers/:transferId`.

### 38. DeleteTransfer

Elimina las dos partes y la transferencia en una transacción.

- **Errores posibles**: los del caso 36.
- **Eventos disparados**: un `ItemDeleted` por parte.
- **Integración HTTP**: `DELETE /families/:familyId/transfers/:transferId`.

### 39. GetLatestTransfer

Devuelve las dos partes de la última transferencia que registró quien consulta entre dos familias en un sentido, para
proponer los datos de la siguiente; nada si no hay ninguna.

- **Entrada**: `familyId`, `counterpartFamilyId`, `direction` (vista desde `familyId`) y `requestedBy`.
- **Orden**: por `occurredOn` y, con la misma fecha, por cuándo se registró. Las separadas no cuentan.
- **Errores posibles**: `CounterpartFamilyNotAccessibleError`.
- **Integración HTTP**: `GET /families/:familyId/transfers/latest` (`204` si no hay ninguna).

## Resumen de errores nuevos a definir

| Error | Casos de uso donde aparece | ¿Ya existe? |
|---|---|---|
| `FinancialItemNotFoundError` | UpdateFinancialItem, ReclassifyFinancialItem, DeleteFinancialItem | ✅ ya definido |
| `InsufficientRoleError` (propio de `Financial Tracking`) | CreateCategory, ReactivateCategory, UpdateCategory, DeleteCategory, DeprecateCategory, RenameTag, DeleteTag, DeprecateTag | ✅ ya definido |
| `CategoryNotFoundError` | Varios | ✅ ya definido |
| `CategoryNotActiveError` | CreateFinancialItem, ReclassifyFinancialItem, AddTagToCategory | ✅ ya definido |
| `TagNotFoundError` | Varios | ✅ ya definido |
| `TagNotActiveError` | CreateFinancialItem, ReclassifyFinancialItem | ✅ ya definido |
| `TagDoesNotBelongToCategoryError` | CreateFinancialItem, ReclassifyFinancialItem | ✅ ya definido |
| `DuplicateCategoryNameError` | CreateCategory, UpdateCategory | ✅ ya definido |
| `InvalidCategoryIconError` | CreateCategory, UpdateCategory | ✅ ya definido |
| `InvalidCategoryColorError` | CreateCategory, UpdateCategory | ✅ ya definido |
| `DuplicateTagNameError` | AddTagToCategory, RenameTag | ✅ ya definido |
| `InvalidTagOrderError` | ReorderCategoryTags | ✅ ya definido |
| `InvalidCategoryOrderError` | ReorderCategories | ✅ ya definido |
| `CategoryHasAssociatedItemsError` | DeleteCategory | ✅ ya definido |
| `TagHasAssociatedItemsError` | DeleteTag | ✅ ya definido |
| `CannotReclassifyAcrossTypesError` | ReclassifyFinancialItem | ✅ ya definido (reajuste tipo-categoría) |
| `InvalidMoneyError`, `InvalidTitleError`, `InvalidNoteError`, `FutureTransactionDateError`, `InvalidCategoryNameError`, `InvalidTagNameError` | CreateFinancialItem y afines | ✅ ya definidos |
| `InvalidPaymentMethodNameError`, `DuplicatePaymentMethodNameError`, `PaymentMethodNotFoundError`, `PaymentMethodNotActiveError` | PaymentMethod y FinancialItem | ✅ ya definidos |
| `PaymentMethodHasAssociatedItemsError` | DeletePaymentMethod | ✅ ya definido |
| `PaymentMethodIsSomeonesDefaultError` | DeprecatePaymentMethod, DeletePaymentMethod | ✅ ya definido |
| `NoDefaultPaymentMethodSetError` | CreateFinancialItem | ✅ ya definido |
| `ItemBelongsToTransferError` | UpdateFinancialItem, ReclassifyFinancialItem, DeleteFinancialItem | ✅ ya definido |
| `TransferNotFoundError`, `TransferNotManageableError` | GetTransfer, UpdateTransfer, DeleteTransfer | ✅ ya definidos |
| `TransferBetweenSameFamilyError`, `CounterpartFamilyNotAccessibleError`, `TransferAlreadyExistsError` | CreateTransfer (la segunda, también GetLatestTransfer) | ✅ ya definidos |
| `TransferCategoryTypeMismatchError`, `TransferSideError` | CreateTransfer, UpdateTransfer | ✅ ya definidos |

## Pendientes y mejoras futuras

> Nota: los casos de uso de medios de pago están disponibles end-to-end. Los pendientes de esta sección son mejoras futuras, no bloqueos de implementación.

1. **Permisos** — **resuelto**: `CreateCategory`, `ReactivateCategory`, `UpdateCategory`, `DeleteCategory`, `DeprecateCategory`, `RenameTag`, `DeleteTag` y `DeprecateTag` quedaron restringidos a `Owner` (validan vía `GetFamilyMembershipQuery` y lanzan `InsufficientRoleError`); `AddTagToCategory` y `ReorderCategoryTags` quedaron abiertos a cualquier `Member` (sin chequeo de rol en el caso de uso). `CreateFinancialItem`, `UpdateFinancialItem`, `ReclassifyFinancialItem` y `DeleteFinancialItem` tampoco validan rol — cualquier `Member` de la familia puede operar sobre los movimientos, incluyendo los registrados por otro miembro.
2. **Eventos de actualización de categoría** — **resuelto**: se implementó sin evento propio, tal como estaba definido; `UpdateCategoryUseCase` y `RenameTagUseCase` no reciben `EventBus` ni publican eventos. Si Reporting necesitara reaccionar a cambios de nombre o ícono en el futuro, sería una mejora posterior.
3. **Eventos de `DeleteCategory`/`DeleteTag`** — `DeleteTag` no publica eventos. `DeleteCategory` publica `CategoryDeleted` porque una categoría sin movimientos puede tener presupuestos.
4. **`AddTagToCategory` sobre categoría deprecada** — **resuelto e implementado**: se rechaza con `CategoryNotActiveError`; una categoría debe reactivarse primero (`ReactivateCategory`) antes de poder agregarle tags nuevos.
5. **Estrategia de borrado de `FinancialItem`** — **resuelto**: borrado físico. `DeleteFinancialItemUseCase` invoca `FinancialItemRepository.delete()` y publica `ItemDeleted` para que `Budgeting`/`Reporting` reviertan el efecto de `ItemRecorded`.
6. **Resolución de `Currency` por defecto**: ✅ resuelto en la ruta HTTP de creación. `CreateFinancialItemUseCase` recibe un `Money` ya construido y la ruta consulta `GetFamilyDefaultCurrencyQuery` cuando el cliente no envía moneda.
7. **El tipo (`Expense`/`Income`) pertenece a la categoría, no al item** — **resuelto e implementado** (ver `plan-ajuste-tipo-categoria.md`): `Category.type` es inmutable, `CreateFinancialItemUseCase` lo resuelve desde la categoría, `ReclassifyFinancialItem` rechaza cambios entre tipos y `GetCategories` admite filtro por tipo. Budgeting valida categorías `Expense`; la simplificación de `CategoryPeriodAggregate` sigue siendo opcional.