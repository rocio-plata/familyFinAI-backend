# PLAN: Endurecimiento de seguridad

**SPEC:** `docs/security/SPEC.md` (aprobada el 2026-12-29)

**Estado:** Aprobado <!-- Borrador | En revisión | Aprobado -->

> Publicado el 2026-12-29, con las correcciones ya desplegadas.

## Contexto técnico verificado

| Elemento | Situación |
| --- | --- |
| `src/platform/app.ts`, `server.ts` | Composición; sin límites; `JWT_SECRET` con valor por defecto en el código |
| `platform/http/error-handler.ts` | Todo error que no sea de dominio o de validación acaba en 500 |
| `identity/infrastructure/password-hasher.ts` | `scryptSync`: bloquea el proceso mientras calcula |
| `platform/auth/persistence/drizzle-refresh-token.repository.ts` | Guarda el token tal cual, en `varchar(64)` |
| Dominio | Ya limita título (100), observación (500), etiqueta (30), medio de pago (40), pregunta (500) |
| Migraciones | Se aplican a mano con `npm run db:migrate` antes de publicar (`README.md`) |
| CI | El backend no tiene |

**Verificado el 2026-12-29 (T-05):** el origen real llega en `cf-connecting-ip`, no falsificable.

## Solución propuesta

- **Origen:** `cf-connecting-ip`; si no está (local), la dirección de la conexión. No se usa
  `X-Forwarded-For`. Si cambia el alojamiento, hay que volver a medirlo.
- **Límites:** `@fastify/rate-limit` (11.x) para el general. El registro usa el mismo contador propio que los fallos,
  porque app y web deben compartirlo. Los accesos fallidos, que solo
  cuentan si fallan, con un contador propio en memoria por correo y origen, comprobado antes de verificar
  la contraseña. Error `HTTP.TOO_MANY_REQUESTS` (429) con `Retry-After`. Los límites se pasan a
  `buildApp`; los tests actuales siguen sin ellos.
- **Disponibilidad:** `scrypt` asíncrono, para que calcular una contraseña no detenga a los demás.
- **Secreto:** el arranque falla si falta, mide menos de 32 caracteres o es uno de los de ejemplo.
- **Sesiones guardadas:** el repositorio guarda y busca el SHA-256 del token; una migración convierte los
  existentes, así nadie pierde la sesión.
- **Longitudes:** `maxLength` en los esquemas, nunca menor que la regla del dominio ni que lo que permite
  la app. Correo 254; contraseña nueva 128; contraseña al entrar 1024.
- **Contraseñas comunes:** lista local en el repositorio, revisada al registrar y al cambiar. Si se toma
  de una fuente pública, se pide permiso para descargarla y se anota su licencia.
- **Registro de eventos:** avisos con un nombre de evento, el origen y el correo en forma de huella (HMAC con una clave nueva en cada arranque: no se puede adivinar
  el correo, pero las huellas solo se comparan dentro del mismo arranque).
- **Dependencias y CI:** `npm audit fix`; flujo de GitHub Actions con auditoría, lint, compilación y tests
  unitarios, de integración y e2e con PostgreSQL.
- **Web:** en `render.yaml`, `Content-Security-Policy` (solo contenido propio, `frame-ancestors 'none'`),
  `X-Frame-Options`, `Referrer-Policy` y `Permissions-Policy`; el acceso muestra «Demasiados intentos».
- **ASVS:** `docs/security/ASVS-L1.md`.

## Datos y contratos

Respuesta nueva 429 en las rutas; se actualizan `api-contract.md` y `openapi.yaml`. Sin cambios de
esquema: la migración solo reescribe valores.

## Riesgos

- **Migración de sesiones:** entre migrar y publicar, la versión anterior no reconoce los valores nuevos.
  Se hace en un momento sin uso y seguido; como mucho habría que volver a entrar.
- **Secreto corto en Render:** la versión nueva no arrancaría. Comprobar antes que mide 32 o más.
- **Entorno local:** el secreto de ejemplo de `.env` dejará de servir.
- **Límites en memoria:** se reinician al suspenderse el servidor y no se comparten entre instancias.
- **Cabeceras de la web:** si el sitio de Render no aplica `render.yaml`, se añaden a mano.

## Estrategia de validación

| Criterio | Método |
| --- | --- |
| CA-01 a CA-03, CA-07 a CA-09 | Tests unitarios de rutas, con reloj controlado |
| CA-04 | CI |
| CA-05 | Test del arranque |
| CA-06 | Test de integración: sesión creada antes de migrar |
| CA-10 | Cabeceras y consola del sitio publicado |
| CA-11 | Revisión |
| CA-12 | Prueba con la app tras cada publicación |

Los límites se prueban en local, nunca contra producción.

## Orden de implementación

Cada entrega lleva su rama, su pull request y su prueba con la app.

1. **Urgente:** dependencias, secreto obligatorio y CI.
2. **Fuerza bruta:** medir el origen, límites, `scrypt` asíncrono y eventos.
3. **Datos:** longitudes, contraseñas comunes y sesiones guardadas.
4. **Web y cierre:** cabeceras, mensaje, ASVS y documentación.

## Decisiones pendientes

Ninguna. Ramas acordadas: `security/1-deps-secret`, `security/2-rate-limit`, `security/3-data` y
`security/4-asvs`.

## Ampliación: cierre efectivo de sesiones (RF-12 y RF-13)

**Estado de la ampliación:** Aprobada (2026-12-29) · Rama `security/5-sessions`

### Solución

- **Versión de sesión:** tabla nueva `session_versions` (`user_id` clave, `version` entero) en
  `platform/auth`, con un puerto y dos implementaciones (Drizzle y memoria). Sin fila, la versión es 0.
  No se toca el contexto de identidad.
- **Token de acceso:** incluye la versión (`ver`). Sin ella cuenta como 0, así los emitidos antes de
  publicar siguen valiendo.
- **Comprobación:** `authenticate` compara `ver` con la versión guardada; si no coincide responde
  `401 AUTH.INVALID_TOKEN`, que app y web ya resuelven renovando.
- **Cierres:** cerrar sesión (app y web) y detectar un posible robo aumentan la versión, de forma
  atómica y después de revocar el token de renovación.
- **Entrar de nuevo en la web (RF-12):** tras validar las credenciales, si llegaba una cookie de sesión
  se cierra esa sesión y se vuelve a firmar el token de acceso de la nueva, para que no nazca vencido.
- **Contrato:** se anota en `api-contract.md`.

### Publicación

La migración `0021` solo crea una tabla y la versión anterior la ignora: se puede aplicar en cualquier
momento antes del merge, sin prisa y sin ventana de riesgo. Si el código se publicara sin ella, todas
las peticiones con sesión fallarían.

### Riesgos

- Una consulta más por petición autenticada (por clave primaria).
- Cerrar sesión en la web hace que los demás dispositivos renueven una vez. Sigue pendiente el riesgo
  conocido de la web: recargar durante una renovación lenta puede cerrar todas las sesiones.

### Validación

| Criterio | Método |
| --- | --- |
| CA-14 | Prueba de rutas web |
| CA-15, CA-16 | Pruebas de rutas y de `TokenService`; integración para el aumento atómico |
| CA-12 | App y web tras publicar |

### Orden

1. Versión de sesión: repositorios, migración y pruebas.
2. Token de acceso, comprobación y cierres.
3. Sustitución de la sesión en la web.
4. Documentación y lista ASVS.
