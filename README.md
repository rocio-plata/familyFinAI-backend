# FamilyFin AI — Backend

> Smarter family finances.

## Entrega del proyecto final

| Qué | Dónde |
|---|---|
| Repositorio del backend (este) | https://github.com/rocio-plata/familyFinAI-backend |
| Repositorio de la app Android | https://github.com/rocio-plata/FamilyFinAIApp |
| Backend desplegado (Render + Neon) | https://familyfinai-backend.onrender.com · estado en [`/health`](https://familyfinai-backend.onrender.com/health) |
| APK de la app | [Release v1.0](https://github.com/rocio-plata/FamilyFinAIApp/releases/tag/v1.0) · descarga directa: [`FamilyFinAI-1.0.apk`](https://github.com/rocio-plata/FamilyFinAIApp/releases/download/v1.0/FamilyFinAI-1.0.apk) |
| Presentación (slides) | [PDF de la presentación](https://github.com/rocio-plata/FamilyFinAIApp/blob/main/docs/presentacion/FamilyFinAI_Presentacion_TFM.pdf), en el repositorio de la app · 19 diapositivas |
| Vídeo de demostración | [Vídeo en Google Drive](https://drive.google.com/file/d/1MwUxkMbNwI8OwJFvALhu619_9dcRb2A6/view) · 14 min |

El backend es una API REST sin interfaz propia: se usa desde la app Android.

> [!NOTE]
> El servicio usa el plan gratuito de Render, que lo suspende tras unos 15 minutos sin uso. La primera petición después de una pausa puede tardar alrededor de un minuto; las siguientes responden con normalidad.

## a. Descripción general

**FamilyFin AI** es una aplicación móvil para la gestión colaborativa de las finanzas familiares. Varios miembros de una misma familia registran gastos e ingresos, consultan una economía compartida y reciben asistencia de inteligencia artificial para simplificar el registro y generar insights — siempre bajo la filosofía de **"la IA propone, el usuario confirma"**.

Este repositorio corresponde al **backend**: expone la API que consume la app móvil (Kotlin), gestiona la persistencia de datos y orquesta la comunicación con los proveedores de IA, manteniendo el control de acceso y aislamiento de datos entre familias.

El proyecto sigue **Domain-Driven Design (DDD)** con **arquitectura hexagonal** (puertos y adaptadores), organizado en bounded contexts independientes. Ver la sección [Arquitectura](#arquitectura) más abajo para el detalle técnico completo.

## b. Stack tecnológico

Criterio guía: **minimizar dependencias externas** para mantener control sobre la superficie de seguridad del proyecto.

| Capa | Tecnología | Motivo |
|---|---|---|
| Runtime | Node.js LTS + npm | Mejor soporte y estabilidad en despliegue cloud frente a Bun; npm es suficiente para un buen control de dependencias (lockfile, auditoría) |
| Framework HTTP | [Fastify](https://fastify.dev) | Core pequeño, validación de esquemas integrada |
| ORM | [Drizzle ORM](https://orm.drizzle.team) | TypeScript puro, sin binario/engine externo (a diferencia de Prisma) |
| Base de datos | PostgreSQL ([Neon](https://neon.tech)) | Free tier permanente, sin pausas por inactividad, conexión Postgres pura sin capas de plataforma extra |
| Autenticación | JWT propio con [`jose`](https://github.com/panva/jose) | Librería pequeña y auditada, sin SDK de auth de terceros |
| Testing | [`node:test`](https://nodejs.org/api/test.html) (nativo) | Incluido en Node, sin dependencias nuevas ni configuración de bundler |
| Lint / formato | [Biome](https://biomejs.dev) | Un solo binario que reemplaza ESLint + Prettier, sin árbol de plugins |
| App móvil | Kotlin + Jetpack Compose + Ktor Client | Librerías del ecosistema JetBrains/Google, mínima dependencia externa |

## c. Instalación y ejecución

### Requisitos previos

- Node.js LTS (20.x o 22.x) instalado (`node -v` para verificar).
- Una base de datos PostgreSQL — se recomienda [Neon](https://neon.tech) (free tier).
- Cuenta en GitHub con el repositorio clonado localmente.

### Pasos

1. **Clonar el repositorio**
   ```bash
   git clone https://github.com/rocio-plata/familyFinAI-backend.git
   cd familyFinAI-backend
   ```

2. **Instalar dependencias**
   ```bash
   npm install
   ```

3. **Variables de entorno**

   El servidor permite ejecutar el backend con repositorios en memoria o con PostgreSQL. Para desarrollo local con PostgreSQL, crea un archivo `.env`:

   ```dotenv
   PERSISTENCE_MODE=postgres
   DATABASE_URL=postgresql://familyfin:familyfin_dev_password@localhost:5432/familyfin
   JWT_SECRET=<32 caracteres o más: openssl rand -hex 32>
   JWT_ACCESS_TOKEN_EXPIRY=15m
   LOG_LEVEL=debug
   # Opcionales: REPORTING_TIMEZONE, AI_DAILY_LIMIT, AI_USAGE_TIMEZONE (ver .env.example)
   ```

   `.env` no se versiona. También puedes omitir `PERSISTENCE_MODE` para usar `memory`; en ese modo los datos se pierden al reiniciar el proceso. `JWT_SECRET` es obligatorio en ambos modos.

   La IA usa por defecto adaptadores *fake* deterministas, sin red ni costo. Para usar un proveedor real, elige `groq` o `gemini` en `AI_PROVIDER` (texto), `AI_RECEIPT_PROVIDER` (recibos) y `AI_ASSISTANT_PROVIDER` (Asistente), y define su API key (`GROQ_API_KEY` o `GEMINI_API_KEY`). Todas las variables, con sus modelos y valores por defecto, están documentadas en `.env.example`.

4. **Inicializar PostgreSQL local** (opcional)
   ```bash
   npm run db:init
   ```

   Este comando levanta el contenedor definido en `docker-compose.yml`, espera a que PostgreSQL esté disponible y aplica las migraciones. Para detenerlo:
   ```bash
   npm run db:down
   ```

5. **Levantar el servidor en modo desarrollo**
   ```bash
   npm run dev
   ```
   El servidor escucha en `http://localhost:3000`. Comprueba su estado con:
   ```bash
   curl http://localhost:3000/health
   ```

6. **Correr las suites de tests**
   ```bash
   npm test                  # unitarios, sin PostgreSQL
   npm run test:integration  # integración, requiere DATABASE_URL y una base migrada
   npm run test:e2e          # E2E, requiere DATABASE_URL y una base migrada
   ```

7. **Correr el lint**
   ```bash
   npm run lint          # solo reporta
   npm run lint:fix      # corrige lo que pueda automáticamente
   ```

8. **Build de producción**
   ```bash
   npm run build
   npm start
   ```

### Despliegue

El servicio desplegado corre en Render con la base de datos en Neon. Para desplegarlo en Render o en un servicio similar de Node.js:

- **Build:** `npm ci && npm run build`. **Arranque:** `npm start` (escucha en `PORT`, que define la plataforma).
- **Variables de entorno:** `PERSISTENCE_MODE=postgres`, `DATABASE_URL` (connection string de Neon con `sslmode=require`), un `JWT_SECRET` aleatorio de 32 caracteres o más (sin él el servidor no arranca), y las de IA si se usa un proveedor real. Ninguna se versiona.
- **Migraciones:** aplicarlas sobre la base de producción con `npm run db:migrate` y su `DATABASE_URL` antes de arrancar una versión que las necesite.
- **Comprobación:** `GET /health` responde `{"status":"ok"}`.

### Scripts disponibles (`package.json`)

| Script | Descripción |
|---|---|
| `npm run dev` | Servidor en modo desarrollo con recarga automática (`tsx watch`) |
| `npm run build` | Compila TypeScript a `dist/` |
| `npm start` | Corre el build compilado (producción) |
| `npm test` | Corre los tests unitarios (`node:test`) |
| `npm run test:integration` | Corre los tests de integración contra PostgreSQL |
| `npm run test:e2e` | Corre los tests end-to-end contra PostgreSQL |
| `npm run lint` | Revisa el código con Biome (sin modificar archivos) |
| `npm run lint:fix` | Revisa y corrige automáticamente lo que Biome pueda resolver |
| `npm run db:up` | Levanta PostgreSQL local con Docker |
| `npm run db:down` | Detiene los servicios de Docker |
| `npm run db:wait` | Espera a que PostgreSQL acepte conexiones |
| `npm run db:init` | Levanta PostgreSQL y aplica las migraciones |
| `npm run db:reset` | Elimina el volumen local, recrea PostgreSQL y aplica las migraciones |
| `npm run db:generate` | Genera una migración Drizzle a partir del schema |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:studio` | Abre Drizzle Studio |
| `npm run db:setup` | Prepara la base local y lista las tablas resultantes |

## d. Estructura del proyecto

El backend está organizado por **bounded contexts** (módulos verticales autocontenidos), cada uno con su propio `domain/` → `application/` → `infrastructure/`:

```
src/
├── contexts/
│   ├── identity/             # Registro, login, perfil y cambio de contraseña
│   ├── family-access/        # Familias, miembros, invitaciones y roles
│   ├── financial-tracking/   # Items financieros, categorías y tags — core domain
│   ├── budgeting/            # Presupuestos por categoría y mes
│   ├── reporting/            # Read models para agregaciones y consultas
│   └── ai-assistance/        # Sugerencias de texto y recibos, Asistente y cuota de IA
├── shared-kernel/            # Primitivas y errores compartidos entre contextos
└── platform/                 # Fastify, PostgreSQL/Drizzle, auth y event bus

tests/
├── unit/                     # Dominio, aplicación y rutas con dobles in-memory
├── integration/              # Repositorios Drizzle contra PostgreSQL
├── e2e/                      # Flujos HTTP completos con app.inject()
├── platform/                 # Tests transversales de plataforma
└── shared-kernel/            # Tests de primitivas compartidas
```

Cada contexto sigue internamente:

```
<contexto>/
├── domain/
│   ├── entities/           # Aggregate roots y entidades
│   ├── value-objects/      # VOs inmutables
│   ├── events/              # Eventos de dominio publicados por este contexto
│   ├── errors/               # Errores de dominio (extienden DomainError)
│   ├── repositories/          # Puertos de persistencia (interfaces)
│   └── ports/                  # Puertos hacia servicios externos (solo en ai-assistance)
├── application/
│   ├── commands/                # Casos de uso de escritura
│   ├── queries/                   # Casos de uso de lectura
│   └── event-handlers/             # Reacciones a eventos de otros contextos
└── infrastructure/
    ├── persistence/                 # Implementaciones con Drizzle
    ├── http/                         # Rutas Fastify
    └── providers/                     # Adaptadores externos (solo en ai-assistance)
```

Para el detalle del estado de cada contexto, ver `docs/estructura-proyecto.md`.

## e. Funcionalidades principales

- **Economía familiar compartida**: múltiples usuarios de una misma familia, cada uno con su propio login, registrando y consultando la misma información financiera.
- **Registro de gastos e ingresos**: cada movimiento (`FinancialItem`) tiene tipo derivado de su categoría, categoría obligatoria, tag opcional, título, observación, monto, moneda y fecha. La moneda y el medio de pago pueden resolverse desde las preferencias/defaults de la familia y del usuario.
- **Categorías y tags personalizables**: creación, edición y baja (con protección — no se puede eliminar una categoría/tag con movimientos asociados; en su lugar se marca como deprecada). Las categorías admiten un ícono opcional como clave de texto compartida con el frontend; el backend valida su formato y lo persiste para toda la familia.
- **API de identidad y acceso**: registro, login, perfil, cambio de contraseña, familias, invitaciones y membresías.
- **Registro financiero**: categorías, tags y movimientos de gastos/ingresos, con filtros y protección de datos por familia.
- **Medios de pago**: entidades, preferencias por usuario y familia, casos de uso, rutas HTTP, tests unitarios HTTP, tests de integración PostgreSQL, read model por período y repositorios Drizzle. Al crear una familia se generan los medios por defecto y al aceptar una invitación se asigna el default del nuevo miembro. La migración está aplicada; `npm run db:reset` no conserva datos anteriores ni requiere backfill.
- **Presupuestos**: presupuestos por categoría y mes, copia del mes anterior, persistencia InMemory/Drizzle y cinco rutas HTTP bajo `/families/:familyId/budgets`.
- **Reportes**: read models materializados por categoría y medio de pago, seis queries, diez handlers, persistencia InMemory/Drizzle, seis rutas HTTP y tests HTTP/e2e, incluida `/families/:familyId/reports/by-payment-method`.
- **Asistencia con IA**: sugerencias a partir de texto libre y de fotos de recibos bajo la filosofía "la IA propone, el usuario confirma": nada se guarda hasta que la persona confirma, y la confirmación pasa por `CreateFinancialItem` de `Financial Tracking`. Incluye historial comercio-categoría y persistencia PostgreSQL.
- **Asistente**: responde preguntas en lenguaje natural sobre las finanzas de la familia (`POST /families/:familyId/assistant/questions`). Las cifras las calcula el servidor y el modelo solo redacta citándolas; una respuesta con cifras propias del modelo se rechaza.
- **Proveedores de IA intercambiables**: Groq o Gemini para texto, recibos y Asistente, configurados por separado, con adaptadores *fake* deterministas por defecto. Cuota diaria por persona compartida entre sugerencias y Asistente (`GET /families/:familyId/ai-usage`, 30 por defecto; `429` al agotarse).
- **Seguridad y aislamiento**: autenticación por JWT, refresh tokens rotables y autorización mediante pertenencia a la familia.

---

## Arquitectura

El backend sigue **Domain-Driven Design (DDD)** con **arquitectura hexagonal** (puertos y adaptadores). El dominio de cada contexto nunca depende de Fastify, Drizzle ni de proveedores externos.

### Bounded Contexts

| Contexto | Responsabilidad | Rol |
|---|---|---|
| **Identity** | Registro, login, perfil y contraseña | Soporte — identidad de cada persona |
| **Family & Access** | Familias, miembros, invitaciones, roles | Upstream — ancla al resto |
| **Financial Tracking** | Items financieros, categorías, tags | Core domain |
| **Budgeting** | Presupuestos mensuales por categoría | Soporte |
| **Reporting & Analytics** | Agregaciones, comparaciones, drill-down | Consumidor (read models) |
| **AI Assistance** | Interpretación de texto, recibos, clasificación, consultas e insights | Genérico — nunca escribe directo en el dominio financiero |

### Reglas de negocio clave

- Una **Category** o **Tag** no puede eliminarse físicamente si ya tiene items asociados — se marca como **deprecada** (`deprecate()`), preservando el histórico.
- El orden de los tags dentro de una categoría es **manual** (`displayOrder`), controlado por el usuario.
- Un recibo escaneado siempre genera **un único** `FinancialItem`.
- `Family` es el único agregado que gestiona su membresía: siempre debe quedar al menos un `Owner`.
- La moneda por defecto de una familia es **CLP** y cada `FinancialItem` guarda su propia moneda vía el Value Object `Currency` (en `shared-kernel`).

### Comunicación entre contextos

- **Síncrona** (llamada a caso de uso público de otro contexto): cuando el origen necesita el resultado para continuar. Ej.: `AI Assistance` confirmando una sugerencia llama al caso de uso `CreateFinancialItem` de `Financial Tracking`.
- **Asíncrona** (eventos de dominio vía event bus in-process): cuando el destino solo reacciona. Ej.: `ItemRecorded` es escuchado por `Reporting`.

`Financial Tracking`, como core domain, publica los eventos financieros. Además, su módulo compone handlers de automatización que reaccionan a `FamilyCreated`, `InvitationAccepted` y `MemberRemoved` para mantener las preferencias de medios de pago.

#### Principales eventos publicados

- `Family & Access`: `FamilyCreated`, `MemberInvited`, `InvitationAccepted`, `InvitationDeclined`, `MemberRemoved`, `MemberRoleChanged`
- `Financial Tracking`: `ItemRecorded`, `ItemAmountChanged`, `ItemReclassified`, `ItemDeleted`, `ItemPaymentMethodChanged`, `ItemOccurredOnChanged`, `CategoryCreated`, `CategoryDeprecated`, `CategoryReactivated`, `CategoryDeleted`, `TagCreated`, `TagDeprecated`, `TagReactivated`
- `Budgeting`: `BudgetCreated`
- `AI Assistance`: `SuggestionGenerated`, `SuggestionConfirmed`, `SuggestionDiscarded`, `MerchantCategoryLearned`

### IA — Anticorruption Layer

`AI Assistance` nunca escribe directamente en el dominio financiero ni expone formatos de proveedores externos al resto del sistema. Cada capacidad de IA se define como un **puerto**, implementado por un **adaptador** que traduce la respuesta cruda del proveedor a conceptos propios del dominio:

- `NaturalLanguageParserPort` → interpretación de texto libre.
- `ReceiptScannerPort` → escaneo de recibos, siempre produce una única `ReceiptSuggestion`.
- `FinancialQuestionModelPort` → preguntas en lenguaje natural sobre las finanzas familiares: interpreta la pregunta y redacta la respuesta con las cifras que calcula el servidor (`AssistantDataPort`).

Cada puerto tiene un adaptador sobre un LLM (Groq o Gemini) y un doble *fake* determinista, que es el predeterminado.

Al confirmar una sugerencia de recibo se guarda qué categoría y etiqueta eligió la familia para ese comercio (`MerchantCategoryHistory`). En el siguiente recibo del mismo comercio, esa elección pesa más que la categoría que propone el modelo.

### Autenticación y autorización

- **Autenticación** (identidad): JWT de acceso de corta duración (15 min) + refresh token opaco de larga duración (30 días), con rotación y detección de reuso. Vive en `platform/auth`.
- **Autorización** (pertenencia y rol dentro de una familia): consulta al agregado `Family` vía su fachada pública (`GetFamilyMembershipQuery`).

```
authenticate (¿quién eres?) → requireFamilyMembership (¿perteneces y con qué rol?) → handler del contexto
```

### Seguridad

- La app móvil no maneja credenciales de base de datos ni API keys de proveedores de IA.
- Aislamiento de datos a nivel de familia: `User → Family → Family Data`.
- Refresh tokens revocables y rotación con detección de robo.
- Uso de IA limitado a lo estrictamente necesario para controlar costes en free tiers.

### Metodología de desarrollo

El desarrollo de casos de uso sigue **TDD** (Red → Green → Refactor), con `node:test` y dobles de prueba (in-memory repositories, fakes) para aislar el dominio de la infraestructura real.

## Estado actual

**Implementado (dominio, aplicación e infraestructura, con TDD y dobles in-memory):**

- **Identity** — registro, login, perfil y cambio de contraseña, con JWT de acceso y refresh tokens rotatorios.
- **Family & Access** — familias, miembros, invitaciones, roles, moneda, orden de familias y notificaciones dentro de la app, con rutas HTTP, repositorios in-memory y adaptadores Drizzle sobre PostgreSQL.
- **Financial Tracking** (core domain) — movimientos, categorías (con reactivar, reordenar, ícono y color), tags y medios de pago (con reactivar), con rutas HTTP, tests HTTP dedicados y cobertura de integración y E2E. Sus handlers de ciclo de vida de medios de pago están suscritos al `EventBus`.
- **Budgeting** — presupuestos por categoría y mes, copia del mes anterior y limpieza al eliminar categorías, con persistencia InMemory/Drizzle y cinco rutas HTTP.
- **Reporting & Analytics** — read models por categoría y por medio de pago, seis queries, diez event handlers y seis rutas HTTP. La app no los usa: calcula el dashboard y los reportes con los movimientos.
- **AI Assistance** — sugerencias de texto y de recibos, confirmación idempotente, descarte, sugerencias pendientes, Asistente de preguntas y cuota diaria por persona, con proveedores Groq y Gemini y dobles deterministas.
- Eventos de dominio entre contextos con un event bus in-process (`platform/events`) y autenticación/autorización (`authenticate` y `requireFamilyMembership`) en `platform/auth`.
- Despliegue en Render con PostgreSQL en Neon.

**Pendiente** (detalle en [`docs/pendientes.md`](docs/pendientes.md)):

- `GenerateInsights` no se implementa en el backend: lo destacado del mes se calcula en la app.
- Revocar las demás sesiones al cambiar la contraseña.
- Notificaciones por correo para las invitaciones (hoy solo existen dentro de la app).
- Proteger la confirmación frente a dos confirmaciones simultáneas de la misma sugerencia.
- Automatizar en CI las suites de integración y E2E y la verificación de las migraciones.
- Revisar si `Budgeting` y `Financial Tracking` necesitan permisos más granulares por rol.

## Licencia y autoría

Proyecto académico (fin de máster) desarrollado por **Rocío Plata**.
Licencia: todos los derechos reservados. El código se publica para su evaluación académica; no se concede permiso para copiarlo, modificarlo ni distribuirlo.
