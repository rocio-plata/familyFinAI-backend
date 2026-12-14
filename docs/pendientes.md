# Pendientes del proyecto

Este documento reúne la situación real del repositorio y clasifica cada punto por su estado actual:
`Resuelto`, `Pendiente` u `Opcional`.

## Checklist global

### Resuelto

- [x] Duplicación del query `GetFamilyMembershipQuery` eliminada del árbol de `application`.
- [x] Ruta real de `Financial Tracking` corregida y alineada con el código: `src/contexts/financial-tracking/infrastructure/http/financial-tracking.routes.ts`.
- [x] `UnitOfWork` implementado en `src/platform/db/unit-of-work.ts` y usado en la composición de la app.
- [x] Endpoints de `Budgeting` y `Reporting` implementados y registrados en la app.
- [x] Soporte dual InMemory/Postgres según `PERSISTENCE_MODE`.
- [x] Autenticación + `requireFamilyMembership` funcionando en rutas de familia.
- [x] Validación HTTP por JSON Schema en rutas de Fastify.
- [x] Orden de persistencia/publicación en `CreateFinancialItemUseCase` corregido.
- [x] Migración inicial aplicada desde una base vacía vía `npm run db:reset`.
- [x] Casos de uso y rutas HTTP de medios de pago compuestos en `financial-tracking.module.ts` y expuestos en `financial-tracking.routes.ts` (ver detalle en sección `Financial Tracking`).
- [x] Suite de tests de integración contra PostgreSQL real: 19 tests cubriendo los repositorios Drizzle del proyecto, incluidos los de AI Assistance, en `tests/integration/` (`npm run test:integration`, se salta sin `DATABASE_URL`).
- [x] Suite de tests end-to-end: 6 flujos HTTP completos contra Postgres real en `tests/e2e/` (`npm run test:e2e`, helper compartido `build-e2e-app.ts`): ciclo de vida de un movimiento (con read model de Reporting), presupuesto reaccionando vía `EventBus`, invitación y aceptación de miembro, ciclo de vida de medios de pago, dashboard/trend/comparison y reporte por medio de pago.
- [x] `resolveHttpStatus` no mapeaba `PAYMENT_METHOD_IS_SOMEONES_DEFAULT` a un status de conflicto (caía al 400 por defecto). Corregido agregando la regla de sufijo `IS_SOMEONES_DEFAULT` → 409, detectado por `tests/e2e/payment-method-lifecycle.test.ts`.
- [x] `OnFamilyCreatedHandler`, `OnInvitationAcceptedHandler` y `OnMemberRemovedHandler` de medios de pago suscritos al `EventBus` (ver detalle en sección `Financial Tracking` → `Medios de pago`). Los tests e2e ya no crean el medio de pago manualmente; dependen del que se crea automáticamente al registrar la familia.

### AI Assistance

#### Resuelto

- [x] Dominio: value objects, entidades, errores, eventos, puertos y repositorios.
- [x] Adaptadores fake determinísticos: `FakeNaturalLanguageParser` y `FakeReceiptScanner`.
- [x] Casos de uso `ParseNaturalLanguageExpense`, `ScanReceipt`, `ConfirmSuggestion` y `DiscardSuggestion`.
- [x] Rutas HTTP de texto, recibos multipart, confirmación y descarte, con autenticación y membresía familiar.
- [x] Persistencia Drizzle/in-memory, migración `0008_cynical_kabuki.sql` y composición en `buildAiAssistanceModule()`.
- [x] Tests unitarios HTTP/dominio y tests de integración de los repositorios AI Assistance.
- [x] Proveedor real para texto: `GroqLlmClient` + `LlmNaturalLanguageParser`, elegido con `AI_PROVIDER=groq` y `GROQ_API_KEY`. `AI_ASSISTANCE.PROVIDER_UNAVAILABLE` responde 503 (antes 400 por defecto).
- [x] Segundo proveedor para texto: `GeminiLlmClient` (API nativa `generateContent`), elegido con `AI_PROVIDER=gemini` y `GEMINI_API_KEY`; modelo por defecto `gemini-3.5-flash-lite`.
- [x] Brechas de la spec 015-ai-text-entry de la app (rama `feature/ai-text-gaps`):
  - BG-02: el parser `fake` propone en la moneda de la familia (monto siempre entero en la unidad menor) y un monto editado sin `currency` al confirmar toma la moneda de la sugerencia, no CLP.
  - BG-03: `confirm` acepta `paymentMethodId` y `note`, con las mismas validaciones que `POST /items`.
  - BG-04: las sugerencias devuelven `type` (`EXPENSE`/`INCOME`).
  - BG-05: `confirm` es idempotente: la sugerencia guarda `confirmedItemId` (migración `0017`) y un reintento devuelve el mismo movimiento (`GetFinancialItemQuery`).
  - BG-06: todos los códigos del contexto usan `AI_ASSISTANCE.*` (`CATEGORY_REQUIRED`, `SUGGESTION_EXPIRED`, `USAGE_LIMIT_EXCEEDED`, `UNSUPPORTED_IMAGE_TYPE` dejaron `AI.*`).
  - BG-08: `resetsAt` es la medianoche siguiente en `AI_USAGE_TIMEZONE` (contempla los cambios de hora).
  - BG-09: el parser con IA propone una etiqueta activa de la categoría propuesta.
  - BG-10: la confianza se gradúa según lo resuelto (categoría, etiqueta, título y señales de duda) en vez de ser solo 0,8/0,5.
  - E2E `ai-text-suggestion-flow.test.ts`: texto → confirmar con medio de pago y observación → reintento.
- [x] Leer el medio de pago predeterminado del usuario: `GET /families/:familyId/me/default-payment-method` (`GetDefaultPaymentMethodQuery`; BG-01 de la spec 006-payment-methods de la app), cubierto en el E2E de medios de pago.

#### Pendiente

- [x] `AskFinancialQuestion`: `POST /families/:familyId/assistant/questions` (BG-01 a BG-09 de la spec 018 de la app). Set fijo de intents calculados sobre los movimientos, cifras citadas por marcadores, cuota compartida, `AI_ASSISTANT_PROVIDER`. Tests unitarios, de ruta y E2E (`assistant-question-flow.test.ts`).
- [x] `AskFinancialQuestion`: el modelo a veces citaba la cifra de otra categoría o escribía el año con palabras (visto con `gemini-3.5-flash-lite` el 2026-12-14). Los desgloses traen el total, cada porcentaje dice qué mide, `renderAnswer` rechaza un marcador junto al nombre de otra cifra y los números en palabras, y la redacción rechazada se pide una vez más. El modelo recibe además el nombre de cada cifra y el orden de la lista (con `openai/gpt-oss-120b` de Groq respondía que no podía saber cuál categoría era la mayor). Con los mismos datos, todas las respuestas de `gemini-3.5-flash-lite` y de `openai/gpt-oss-120b` que llegaron fueron correctas; `gemini-3.8-flash` también, pero tardó más de lo que espera el backend.
- [ ] `AskFinancialQuestion`: probar con el proveedor real (≥ 10 preguntas en español chileno, cifras comparadas con la app, una con instrucciones inyectadas) y fijar `AI_ASSISTANT_PROVIDER` / modelo en producción.
- [ ] `GenerateInsights`: decidir entre plantillas determinísticas e IA real para el MVP.
- [ ] Medir la calidad del parser con Groq y con Gemini sobre textos reales, elegir el proveedor y fijar el modelo (`GROQ_MODEL` / `GEMINI_MODEL`). Fijar `AI_PROVIDER` en producción (sigue `fake` por defecto; BG-01 de la spec 015 de la app).
- [ ] Proteger `confirm` frente a dos confirmaciones **simultáneas** de la misma sugerencia (hoy la idempotencia cubre reintentos secuenciales; requeriría bloquear la fila o una restricción única sobre `confirmed_item_id`).
- [x] Probar Gemini contra la API real (2026-12-07, `gemini-3.5-flash-lite`, razonamiento `low`): monto, fecha relativa ("ayer"), categoría y tipo correctos en 5 textos con modismos chilenos ("15 lucas", "23 mil", "1.250.000"); un texto sin datos financieros da `UNPARSEABLE_TEXT`. Latencia típica de 0,7 a 1,4 s (un pico de 5,6 s).
- [x] Proveedor real para `ScanReceipt` (BG-01 a BG-05 de la spec 017-ai-receipt-entry de la app): `LlmReceiptScanner` sobre Groq o Gemini, configurado con `AI_RECEIPT_PROVIDER` independiente del texto; moneda de la familia, categoría y etiqueta, confianza graduada y 503 documentado.
- [ ] Probar la lectura de recibos con fotos reales en Groq y Gemini, y fijar `AI_RECEIPT_PROVIDER` en producción (sigue `fake` por defecto). El modelo de visión por defecto de Groq está en "preview".
- [ ] Informar en la app que la foto del recibo se envía a un proveedor externo.
- [ ] Informar en la app que el texto de una sugerencia se envía a un proveedor externo cuando `AI_PROVIDER` es `groq` o `gemini`.
- [x] Rate limiting de uso de IA: `AiUsagePolicy` (30 sugerencias diarias por usuario, `AI_DAILY_LIMIT`/`AI_USAGE_TIMEZONE`), `GET /families/:familyId/ai-usage` y `AI_ASSISTANCE.USAGE_LIMIT_EXCEEDED` (429).

### Pendiente

- [ ] Implementar notificaciones reales por email para invitaciones.
- [ ] Revisar `plan-*.md`, `hallazgos-codex.md` y `revision-ai-assistance-main.md`: son históricos y pueden contener estados o códigos de error obsoletos. (`api-contract.md`, `openapi.yaml`, Postman y los casos de uso ya se sincronizaron con el código.)
- [ ] Completar el campo de sugerencias de IA `classificationOrigin` (no existe en el dominio).
  `paymentMethodId` y `note` ya se aceptan en `confirm` y llegan a `CreateFinancialItemUseCase`;
  no forman parte de la sugerencia, así que `serializeSuggestion` no los devuelve.
- [ ] Exponer `POST /auth/refresh` y `POST /auth/logout` (documentados, sin ruta HTTP; `TokenService.refresh` ya existe).
- [ ] Test dedicado de rechazo por moneda distinta a la familiar al confirmar una sugerencia (`C1-IA`; la validación ocurre en `CreateFinancialItemUseCase`).
- [x] Exponer `ReactivateCategory` por HTTP (`POST /families/:familyId/categories/:categoryId/reactivate`) y `ReactivateTag`. Además: `deprecatedAt` y `displayOrder` en categorías, `PUT /families/:familyId/categories/order` y duplicado de nombre por tipo (brechas BG-01, 03, 04 y 07 de la spec 005-categories del frontend).
- [ ] El E2E `notifications-flow.test.ts` falla de forma intermitente (≈1 de 8 corridas, también en `main`) con un `500` al crear la invitación cuando corre en paralelo con los demás E2E; investigar la carrera.
- [ ] Automatizar en CI la ejecución de `npm run test:integration` / `npm run test:e2e` y la verificación reproducible de `db:reset`/`db:migrate` (ver detalle en sección `Persistencia y plataforma`).
- [x] Tests HTTP dedicados para las rutas de medios de pago (ver detalle en sección `Financial Tracking` → `Medios de pago`).
- [x] Tests HTTP/e2e dedicados para el reporte por medio de pago (ver detalle en sección `Reporting`).
- [x] Mantener documentada la decisión actual de permisos para movimientos: membresía sí, rol `Owner` no obligatorio.
- [ ] Revisar si `Budgeting`/`Financial Tracking` necesitan permisos más granulares en producto.
- [x] `Money` vive en `shared-kernel/domain/money.ts`, usa unidades menores enteras y se serializa como `{ amount, currency }`; los errores de importe usan `SHARED.INVALID_AMOUNT`.
- [x] Las suites se ejecutan con scripts separados: `npm test`, `npm run test:integration` y `npm run test:e2e`. Los recuentos concretos deben obtenerse ejecutando los comandos, no mantenerse como cifras fijas en esta guía.

### Opcional

- [ ] Revisar índices adicionales usando métricas reales de consultas.
- [ ] Evaluar la estrategia de pool de conexiones si el despliegue final es serverless.
- [ ] Revisar y estabilizar DTOs HTTP de consultas como `GetFamilyMembers` para la app móvil.

### Decisiones de producto ya cerradas

- [x] Los presupuestos serán modificables por cualquier `Member` de la familia; no se exige rol `Owner`.
- [x] `CategoryPeriodAggregate` mantendrá separados `totalExpense`, `totalIncome`, `count` y otros valores por categoría, en lugar de un único total agregado.
- [x] `Reporting` no hará backfill histórico; el read model se alimenta solo con eventos nuevos tras reset.

## Budgeting

### Pendiente

- Eliminar las tablas `budget_configurations` y `budget_period_statuses` del modelo anterior.
- Reintento o transacción para la limpieza de presupuestos al eliminar una categoría.

### Resuelto

- [x] Presupuestos por mes (2026-12-03), con e2e en `tests/e2e/budgeting-lifecycle.test.ts`.

### Decisión cerrada

- Los presupuestos serán modificables por cualquier `Member` de la familia; no se exige rol
  `Owner` para estas operaciones.

## Family & Access

### Resuelto

- Notificaciones de invitaciones para la app (spec 012, BG-01 a BG-07): `GET /me/notifications`,
  `GET /me/notifications/unread-count`, `POST /me/notifications/:id/read` y
  `POST /me/notifications/read-all`. `INVITATION_RECEIVED` se deriva de las invitaciones;
  `INVITATION_ACCEPTED`/`INVITATION_DECLINED` se guardan solo para quien invitó (migración `0015`).

### Pendiente

- Implementar notificaciones reales por email para las invitaciones; actualmente están fuera del
  alcance funcional inmediato.
- Revisar y estabilizar los DTOs HTTP de consultas como `GetFamilyMembers` según las necesidades de
  la app móvil.

### Opcional

- Evaluar permisos más granulares para `InviteMember` y `RemoveMember`.

## Financial Tracking

### Pendiente

- Mantener documentada la decisión actual de permisos: las operaciones sobre movimientos requieren
  membresía, pero no un rol `Owner`; revisar si el producto necesita permisos más granulares.

### Resuelto

- [x] Pruebas de integración contra PostgreSQL para los repositorios Drizzle de `Financial Tracking` (categorías, movimientos, medios de pago, preferencias) en `tests/integration/contexts/financial-tracking/`.

### Medios de pago

- [x] Casos de uso y rutas HTTP de medios de pago compuestos en `financial-tracking.module.ts` (`CreatePaymentMethodUseCase`, `RenamePaymentMethodUseCase`, `DeprecatePaymentMethodUseCase`, `DeletePaymentMethodUseCase`, `SetDefaultPaymentMethodUseCase`, `GetPaymentMethodsQuery`) y expuestos por HTTP en `financial-tracking.routes.ts` (crear, listar, renombrar, deprecar, borrar, fijar default).
- [x] `OnFamilyCreatedHandler`, `OnInvitationAcceptedHandler` y `OnMemberRemovedHandler` (medios de pago) suscritos al `EventBus` en `financial-tracking.module.ts`. Al crear una familia se generan automáticamente 4 medios de pago por defecto (Efectivo, Tarjeta de Débito, Tarjeta de Crédito, Transferencia) y se fija "Efectivo" como preferencia del creador; al aceptar una invitación se fija "Efectivo" como preferencia inicial del nuevo miembro (o el primer medio activo por nombre si "Efectivo" no está activo; sin medios activos no se fija ninguno y la aceptación no falla); al remover un miembro se borra su preferencia. Probado con test de composición (`tests/unit/contexts/financial-tracking/financial-tracking.module.test.ts`, publica los eventos sobre un `FakeEventBus` y verifica los efectos) y validado end-to-end (los tests de `tests/e2e/` ya no crean el medio de pago manualmente, dependen del que se crea al registrar).
- [x] Tests HTTP dedicados (`.route.test.ts`) para las 6 rutas de medios de pago y default por usuario: `create-payment-method.route.test.ts`, `get-payment-methods.route.test.ts`, `rename-payment-method.route.test.ts`, `deprecate-payment-method.route.test.ts`, `delete-payment-method.route.test.ts`, `set-default-payment-method.route.test.ts` (30 tests). Cubren éxito, autenticación, membresía, duplicados, no encontrado, conflictos (asociado a items / default de un usuario) y medio de pago deprecado.
- [x] Migración `0006_icy_shriek.sql` aplicada mediante `npm run db:reset`; queda pendiente automatizar en CI la verificación de que `db:reset`/`db:migrate` siguen siendo reproducibles (ver sección Persistencia y plataforma).

## Reporting

### Resuelto

- [x] Test HTTP dedicado `get-expenses-by-payment-method.route.test.ts` para `/families/:familyId/reports/by-payment-method`: agrupación por medio de pago, período sin movimientos, validación de `period` requerido y con formato inválido.
- [x] Test end-to-end dedicado `tests/e2e/reporting-by-payment-method.test.ts`: dos movimientos con medios de pago distintos (uno con el "Efectivo" automático, otro con uno creado explícitamente) se reflejan correctamente en `/reports/by-payment-method` contra Postgres real.

### Decisiones cerradas

- No se hará backfill histórico en `Reporting`; después de un reset, el read model comienza vacío y
  solo se alimenta con eventos nuevos.
- `CategoryPeriodAggregate` se mantiene con los valores por separado (`totalExpense`, `totalIncome`,
  `count` y otros datos de agregación) en lugar de un único total global.

## Persistencia y plataforma

### Resuelto

- [x] Estrategia de pruebas contra PostgreSQL real definida y en uso local: `tests/integration/` (repositorios Drizzle, `npm run test:integration`) y `tests/e2e/` (flujos HTTP completos, `npm run test:e2e`); ambas requieren `DATABASE_URL` y se saltan automáticamente si no está definida.

### Pendiente

- Automatizar en CI la ejecución de `npm run test:integration` y `npm run test:e2e` (hoy solo se ejecutan localmente; no hay job de CI que levante Postgres y las corra).
- Verificar de forma automatizada en CI que `db:reset`, `db:migrate` y la migración inicial siguen siendo reproducibles desde una base vacía.

### Opcional

- Revisar índices adicionales usando métricas reales de consultas.
- Evaluar la estrategia de pool de conexiones si el despliegue final es serverless.

## Criterio de cierre

Un punto se considera resuelto cuando su implementación, pruebas y documentación reflejan el
comportamiento real del sistema. Si un ítem no está en código ni en tests ni en documentación,
no debe aparecer como `Resuelto`.
