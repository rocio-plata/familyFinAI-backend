# Family & Access — Casos de uso

Documentación de los casos de uso del contexto `Family & Access`, actualmente implementado. Sirve
como contrato funcional entre el dominio (`Family`, `Member`, `Invitation`, `Role`) y la capa de
aplicación; los pendientes reales se indican al final del documento.

Convención: cada caso de uso indica **actor**, **precondiciones**, **flujo principal**, **flujos alternativos/errores**, y **eventos de dominio disparados**.

La moneda familiar se puede consultar mediante `GET /families/:familyId/settings`. El cambio de
moneda requiere rol `OWNER` y se bloquea cuando existen movimientos o presupuestos del mes en curso o futuros; las
razones se devuelven como `ITEMS_EXIST` y/o `ACTIVE_BUDGETS_EXIST`.

`GET /me/profile` devuelve también `userId`. `GET /me/families` devuelve `defaultCurrency` y
`memberCount`. `GET /families/:familyId/members` devuelve `displayName`; el email solo se incluye
cuando quien consulta tiene rol `OWNER`. Los perfiles ausentes se representan con
`displayName: null`.

Las invitaciones pendientes propias se consultan con `GET /me/invitations`. Un usuario puede
declinar una invitación con `POST /invitations/:invitationId/decline`, que cambia su estado a
`DECLINED` y valida el email del usuario autenticado. `GET /families/:familyId/invitations` queda
reservado a `OWNER` y permite filtrar entre `PENDING` y `ALL`.

Las notificaciones de invitaciones (sección 13) se consultan con `GET /me/notifications`.

---

## 1. CreateFamily

Crea una nueva familia y establece al usuario creador como su primer `Owner`.

- **Actor**: cualquier usuario autenticado sin familia previa (o que quiere crear una adicional, si el modelo lo permite).
- **Precondiciones**: el usuario está autenticado (`authenticate` ya pasó).
- **Entrada**: `name` (nombre de la familia), `createdBy` (UserId, viene del token).
- **Flujo principal**:
  1. Se valida `name` como `FamilyName`: se recortan los espacios al inicio y al final y el
     resultado debe tener entre 1 y 60 caracteres. No se exige unicidad.
  2. Se invoca `Family.create(name, createdBy)`.
  3. El creador queda como único `Member` con rol `Owner`.
  4. La moneda por defecto se fija en `Currency.default()` (CLP).
  5. Se persiste la familia vía `FamilyRepository.save()`.
- **Errores posibles**: `InvalidFamilyNameError` (nombre vacío, solo espacios o de más de 60
  caracteres después de recortar).
- **Eventos disparados**: `FamilyCreated`.

---

## 2. InviteMember

Invita a una persona (por email) a unirse a la familia con un rol determinado.

- **Actor**: un `Member` con rol que permita invitar (por ahora, definido igual que `canRemoveMembers()` — solo `Owner`; a revisar si se separa en un permiso propio).
- **Precondiciones**: la familia existe; quien invita es miembro de la familia.
- **Entrada**: `familyId`, `email`, `role` (rol propuesto para el invitado).
- **Flujo principal**:
  1. Se busca la `Family` por `familyId`.
  2. Se consulta `UserDirectoryPort.findUserIdByEmail(email)` para saber si el email ya tiene cuenta.
  3. Si existe `UserId` y ya es miembro de la familia (`family.findMembership()`), se rechaza.
  3b. Si ya existe una invitación `Pending` y no vencida para el mismo correo en la familia, se rechaza con `InvitationAlreadyPendingError` (409).
  4. Se llama `family.inviteMember(email, role)`, que crea una `Invitation` en estado `Pending` (expira en 7 días).
  5. Se persiste la `Invitation` vía `InvitationRepository.save()`.
- **Errores posibles**: `FamilyNotFoundError`, `AlreadyMemberError`, `InvitationAlreadyPendingError`, `InsufficientRoleError` (si quien invita no tiene permisos), `InvalidEmailError` (formato o más de 255 caracteres).
- **Eventos disparados**: `MemberInvited`.
- **Pendiente de definir**: envío real de la invitación (email/notificación) — fuera de alcance del dominio, correspondería a un contexto de notificaciones futuro que escuche `MemberInvited`.

---

## 3. AcceptInvitation

El usuario invitado acepta la invitación y se convierte en miembro de la familia.

- **Actor**: el usuario dueño del email invitado, ya autenticado.
- **Precondiciones**: existe una `Invitation` con el id/token recibido.
- **Entrada**: `invitationId` (o token de invitación), `acceptingUserId` (UserId del usuario autenticado que acepta).
- **Flujo principal**:
  1. Dentro de una transacción se busca la `Invitation` por su id y se comprueba que el email
     del usuario autenticado sea el invitado.
  2. Se carga la `Family` y se rechaza si el usuario ya es miembro.
  3. Se invoca `invitation.accept(acceptingUserId)` — valida que esté `Pending` y no expirada —
     y `family.addMemberFromInvitationData(...)`.
  4. Se persisten ambos agregados (`Invitation` aceptada y `Family` con el nuevo `Member`) en la
     misma transacción.
  5. Tras el commit se publica `InvitationAccepted`. `Financial Tracking` lo usa para asignar el
     medio de pago predeterminado inicial del nuevo miembro.
- **Errores posibles**: `InvitationNotFoundError`, `InvitationNotForUserError` (403, el email no
  coincide), `FamilyNotFoundError`, `InvitationNotPendingError`, `InvitationExpiredError`,
  `AlreadyMemberError` (409, el usuario ya es miembro: se rechaza antes de modificar la
  invitación, que sigue `PENDING`).
- **Eventos disparados**: `InvitationAccepted`.

---

## 4. RevokeInvitation

Cancela una invitación pendiente antes de que sea aceptada.

- **Actor**: un `Member` con permisos suficientes (mismo criterio que `InviteMember`).
- **Precondiciones**: la `Invitation` existe y está `Pending`.
- **Entrada**: `invitationId`.
- **Flujo principal**:
  1. Se busca la `Invitation`.
  2. Se invoca `invitation.revoke()`.
  3. Se persiste el cambio de estado.
- **Errores posibles**: `InvitationNotPendingError` (no se puede revocar una ya aceptada/expirada).
- **Eventos disparados**: ninguno por ahora (no hay otro contexto que necesite reaccionar).

---

## 5. RemoveMember

Remueve a un miembro de la familia.

- **Actor**: un `Owner` (para quitar a otra persona) o cualquier `Member` de la familia que quiera **salir** (se quita a sí mismo; `memberId == removedBy`). **Implementado**.
- **Precondiciones**: quien ejecuta es miembro de la familia; para quitar a otra persona debe ser `Owner`; el miembro a remover existe en la familia.
- **Entrada**: `familyId`, `memberId` (UserId a remover), `removedBy` (UserId de quien ejecuta la acción).
- **Flujo principal**:
  1. Se busca la `Family`.
  2. Se invoca `family.removeMember(memberId, removedBy)`.
  3. La entidad valida que quien ejecuta sea miembro y, si quita a otra persona, que tenga permisos (`InsufficientRoleError` si no). Salir por sí mismo no exige rol `Owner`.
  4. La entidad valida que quede al menos un `Owner` tras la remoción (`CannotRemoveLastOwnerError` si no).
  5. Se persiste la familia actualizada.
- **Errores posibles**: `InsufficientRoleError`, `CannotRemoveLastOwnerError`, `MemberNotFoundError`.
- **Eventos disparados**: `MemberRemoved`.
- **Nota de impacto cruzado**: `Financial Tracking` no elimina ni reasigna los `FinancialItem` ya registrados por el miembro removido — el dato histórico de `recordedBy` se preserva.

---

## 6. ChangeMemberRole

Cambia el rol de un miembro existente.

- **Actor**: un `Member` con rol `Owner`.
- **Precondiciones**: quien ejecuta es `Owner`; el miembro objetivo existe en la familia.
- **Entrada**: `familyId`, `memberId`, `newRole`.
- **Flujo principal**:
  1. Se busca la `Family`.
  2. Se invoca `family.changeRole(memberId, newRole)`.
  3. La entidad valida que, tras el cambio, siga quedando al menos un `Owner`.
  4. Se persiste la familia actualizada.
- **Errores posibles**: `MemberNotFoundError`, `CannotRemoveLastOwnerError` (si el cambio dejaría a la familia sin `Owner`).
- **Eventos disparados**: `MemberRoleChanged`.

---

## 7. ChangeDefaultCurrency

Cambia la moneda por defecto de la familia (usada al crear nuevos `FinancialItem` sin moneda explícita).

- **Actor**: un `Member` con rol `Owner`.
- **Precondiciones**: la familia existe.
- **Entrada**: `familyId`, `newCurrency`, `changedBy`.
- **Flujo principal**:
  1. Se busca la `Family`.
  2. Se valida que `changedBy` tenga rol `Owner`.
  3. Se invoca `family.changeDefaultCurrency(newCurrency)`.
  4. Se persiste la familia actualizada.
- **Errores posibles**: `InsufficientRoleError`, `UnsupportedCurrencyError` (si la moneda no está soportada).
- **Eventos disparados**: ninguno por ahora — es un dato de configuración sin efecto en otros contextos hasta que se cree un nuevo `FinancialItem`.

---

## 8. GetFamilyMembership (query)

Consulta si un usuario pertenece a una familia y con qué rol. Es el caso de uso que ya conecta con el middleware HTTP `requireFamilyMembership`.

- **Actor**: infraestructura (`platform/auth`), no un usuario directamente.
- **Entrada**: `familyId`, `userId`.
- **Flujo principal**:
  1. Se busca la `Family` por `familyId`.
  2. Se invoca `family.findMembership(userId)`.
  3. Devuelve `Membership` (rol + fecha de ingreso) o `null` si no pertenece.
- **Errores posibles**: ninguno propio — la ausencia de membresía es un resultado válido (`null`), no una excepción.

---

## 9. GetFamilyMembers (query)

Lista todos los miembros de una familia, para pantallas de administración dentro de la app.

- **Actor**: cualquier `Member` de la familia.
- **Entrada**: `familyId`.
- **Flujo principal**:
  1. Se busca la `Family`.
  2. Se devuelve `family.members` (solo lectura) mapeado a un DTO de salida (probablemente enriquecido con datos del usuario — nombre, email — que viven fuera de este contexto).
- **Errores posibles**: `FamilyNotFoundError`.

---

## 10. DeclineInvitation

> Estado de implementación: implementado en `DeclineInvitationUseCase`; ruta `POST /invitations/:invitationId/decline`.

- **Actor**: usuario autenticado invitado.
- **Flujo principal**: se busca la invitación, se resuelve el email del usuario autenticado vía `UserDirectoryPort` y la invitación pasa a `DECLINED`.
- **Eventos**: publica `InvitationDeclined` (`family-access.invitation-declined`).
- **Errores**: `InvitationNotFoundError`, `InvitationNotForUserError` (el email no coincide, 403), `InvitationNotPendingError`.

## 11. ReorderMyFamilies

> Estado de implementación: implementado en `ReorderMyFamiliesUseCase`; ruta `PUT /me/families/order`.

- **Actor**: usuario autenticado.
- **Flujo principal**: la lista enviada debe contener exactamente las familias del usuario, sin duplicados; se guarda el `displayOrder` de su membresía en cada familia.
- **Errores**: `InvalidFamilyOrderError` (`FAMILY_ACCESS.INVALID_FAMILY_ORDER`).

## 12. Queries adicionales

| Query | Ruta | Resultado |
|---|---|---|
| `GetFamiliesForUserQuery` | `GET /me/families` | `familyId`, `name`, `role`, `defaultCurrency`, `memberCount`, ordenadas por `displayOrder` y luego por fecha de ingreso |
| `GetMyPendingInvitationsQuery` | `GET /me/invitations` | Invitaciones `PENDING` no vencidas del email del usuario autenticado, con `familyName` e `invitedBy { userId, displayName }` |
| `GetFamilyInvitationsQuery` | `GET /families/:familyId/invitations` | Invitaciones de la familia; `status=PENDING` (por defecto) o `ALL`; requiere `OWNER`. Las vencidas conservan `PENDING`: el cliente las distingue por `expiresAt` |
| `GetFamilySettingsQuery` | `GET /families/:familyId/settings` | `defaultCurrency`, `currencyLocked`, `currencyLockReasons` |
| `GetFamilyDefaultCurrencyQuery` | uso interno | Moneda familiar, usada por Financial Tracking y Budgeting para validar monedas |

---

## 13. Notificaciones de invitaciones

> Estado de implementación: implementado (BG-01 a BG-07 de la app, spec 012). Rutas en
> `notification.routes.ts`; contrato en `docs/api-contract.md` §3.3.

- **Actor**: usuario autenticado.
- **Modelo**: `INVITATION_RECEIVED` no se persiste, se deriva de las invitaciones del correo del
  usuario (funciona aunque la cuenta se creara después). `INVITATION_ACCEPTED` /
  `INVITATION_DECLINED` son la entidad `Notification` (tabla `notifications`), con `readAt`.
- **Generación**: `CreateInvitationResponseNotificationHandler` se suscribe a `InvitationAccepted` e
  `InvitationDeclined` y crea la notificación **solo para `invitation.invitedBy`**; si esa persona ya
  no es miembro de la familia no crea nada (decisión del backend, RF-04).
- **Retención y página**: 90 días, 20 por defecto, máximo 50 (`notification-policy.ts`).

| Caso de uso / query | Ruta | Comportamiento |
|---|---|---|
| `GetMyNotificationsQuery` | `GET /me/notifications` | Mezcla ambos orígenes, orden descendente, `limit`/`offset`; sin correos |
| `GetUnreadNotificationsCountQuery` | `GET /me/notifications/unread-count` | Pendientes vigentes + respuestas sin leer |
| `MarkNotificationReadUseCase` | `POST /me/notifications/:id/read` | Idempotente; ajena o inexistente → `NotificationNotFoundError` (404); una `INVITATION_RECEIVED` propia no cambia |
| `MarkAllNotificationsReadUseCase` | `POST /me/notifications/read-all` | Idempotente; no afecta invitaciones pendientes |

## 14. RenameFamily

- **Ruta**: `PATCH /families/:familyId`, solo `OWNER`.
- **Entrada**: `familyId`, `name`, `renamedBy`.
- **Flujo**: valida el nombre (`FamilyName`), lee la familia con bloqueo, `family.rename(...)` y la guarda.
- **Errores**: `InvalidFamilyNameError`, `InsufficientRoleError`, `FamilyNotFoundError`.

## 15. DeleteFamily

- **Rutas**: `GET /families/:familyId/deletion-impact` (`GetFamilyDeletionImpactQuery`) y
  `POST /families/:familyId/deletion` (`DeleteFamilyUseCase`), solo `OWNER`.
- **Entrada**: `familyId`, `confirmationName`, `deletedBy`.
- **Flujo**, en una sola transacción:
  1. Bloquea la familia y comprueba sobre esa lectura el rol y el nombre escrito.
  2. Cada `FamilyDataStore` borra lo de su contexto. Primero `FamilyTransfersStore`: conserva la parte de la
     otra familia, separada y con el nombre de la eliminada, o borra la transferencia si no queda ninguna.
  3. Borra la familia, que arrastra miembros, invitaciones y notificaciones.
- **Escrituras simultáneas**: las tablas con `family_id` tienen clave foránea a `families`, así que nada se
  puede guardar en una familia eliminada (`404 FAMILY_ACCESS.FAMILY_NOT_FOUND`). `FamilyRepository.save` solo
  actualiza: un cambio que llega tarde no la vuelve a crear. Un movimiento que se guarda a la vez puede causar un
  interbloqueo; PostgreSQL cancela una de las dos operaciones y `DeadlockRetryUnitOfWork` repite la eliminación.
- **Errores**: `DeletionNameMismatchError`, `InsufficientRoleError`, `FamilyNotFoundError`.
- **No publica eventos**: los datos de los demás contextos se borran en la misma transacción.
- **Tabla nueva con datos de una familia**: necesita la clave foránea y borrarse en un `FamilyDataStore`. La prueba
  E2E `family-deletion-flow.test.ts` recorre todas las tablas con `family_id` y falla si se olvida.

## Resumen de errores del contexto usados en estos casos de uso

| Error | Casos de uso donde aparece |
|---|---|
| `InvalidFamilyNameError` | CreateFamily, RenameFamily |
| `DeletionNameMismatchError` | DeleteFamily (`FAMILY_ACCESS.DELETION_NAME_MISMATCH`, 409) |
| `InvalidEmailError` | InviteMember |
| `AlreadyMemberError` | InviteMember, AcceptInvitation |
| `InvitationAlreadyPendingError` | InviteMember |
| `InsufficientRoleError` | InviteMember, RemoveMember, ChangeDefaultCurrency, RenameFamily, DeleteFamily |
| `CannotRemoveLastOwnerError` | RemoveMember, ChangeMemberRole |
| `MemberNotFoundError` | RemoveMember, ChangeMemberRole |
| `InvitationNotPendingError` | AcceptInvitation, RevokeInvitation |
| `InvitationExpiredError` | AcceptInvitation |
| `FamilyNotFoundError` | InviteMember, GetFamilyMembers, RenameFamily, DeleteFamily |
| `UnsupportedCurrencyError` | ChangeDefaultCurrency |
| `InvitationNotForUserError` | AcceptInvitation, DeclineInvitation |
| `InvalidFamilyOrderError` | ReorderMyFamilies |
| `NotificationNotFoundError` | MarkNotificationRead (`FAMILY_ACCESS.NOTIFICATION_NOT_FOUND`, 404) |
| `InvalidNotificationIdError` | MarkNotificationRead (`FAMILY_ACCESS.INVALID_NOTIFICATION_ID`, 400) |
| `CurrencyLockedError` | ChangeDefaultCurrency (`FAMILY.CURRENCY_LOCKED`, 409) |

## Pendientes antes de implementar

1. **Permisos de `InviteMember`/`RemoveMember`** — hoy usan el mismo criterio que `Owner` puro; falta decidir si se separan en permisos más granulares (ver nota que dejamos abierta en `Role`).
2. **Notificación real de invitaciones** (email) — fuera del alcance de este contexto, pero condiciona si `MemberInvited` necesita más datos en el payload del evento.
3. **DTOs de salida** — revisar y ampliar los contratos HTTP si la app móvil necesita campos adicionales en consultas como `GetFamilyMembers`.