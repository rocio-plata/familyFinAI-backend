# TASKS: Endurecimiento de seguridad

**SPEC:** `SPEC.md` (aprobada) · **PLAN:** `PLAN.md` (aprobado el 2026-12-29)

Estados: `Pendiente` · `En curso` · `Bloqueada` · `Hecha`. Publicado tras desplegar las
correcciones.

| ID | Objetivo | Estado |
| --- | --- | --- |
| T-01 | Dependencias sin avisos | Hecha |
| T-02 | Secreto obligatorio | Hecha |
| T-03 | CI del backend | Hecha |
| T-04 | Publicar la entrega 1 | Hecha |
| T-05 | Medir el origen de las peticiones | Hecha |
| T-06 | Límites y contador de fallos | Hecha |
| T-07 | `scrypt` asíncrono y registro de eventos | Hecha |
| T-08 | Publicar la entrega 2 | Hecha |
| T-09 | Longitudes máximas | Hecha |
| T-10 | Contraseñas comunes | Hecha |
| T-11 | Proteger las sesiones guardadas | Hecha |
| T-12 | Publicar la entrega 3 | Hecha |
| T-13 | Cabeceras y mensaje en la web | Hecha |
| T-14 | Lista ASVS nivel 1 y cierre | Hecha |
| T-15 | Versión de sesión y migración | Hecha |
| T-16 | Token de acceso, comprobación y cierres | Hecha |
| T-17 | Sustituir la sesión en la web | Hecha |
| T-18 | Documentar, lista ASVS y publicar | Hecha |

## T-01: Dependencias sin avisos

- **Alcance:** `npm audit fix`.
- **Depende de:** —
- **Criterios:** CA-04, CA-12
- **Validación:** Auditoría y las cinco comprobaciones.
- **Evidencia:** 2026-12-29: `npm audit fix` (solo `package-lock.json`); `npm audit --omit=dev`: 0. Quedan 4 moderadas en `drizzle-kit`, de desarrollo, sin corrección compatible. Unitarios 1348, integración 41, e2e 13, build y lint en verde.

## T-02: Secreto obligatorio

- **Alcance:** El arranque falla sin un secreto propio de 32 o más; `.env.example` y README.
- **Depende de:** —
- **Criterios:** CA-05
- **Validación:** Test.
- **Evidencia:** 2026-12-29: test en rojo y luego en verde; sin secreto el servidor no arranca; `npm run token` funciona con `.env`.

## T-03: CI del backend

- **Alcance:** Auditoría, lint, compilación y tests con PostgreSQL.
- **Depende de:** T-01
- **Criterios:** CA-04
- **Validación:** Ejecución en GitHub.
- **Evidencia:** CI en verde en el PR 187 y en `main` (2026-12-29).

## T-04: Publicar la entrega 1

- **Alcance:** Pull request, despliegue y prueba con la app. Antes, secreto de Render de 32 o más.
- **Depende de:** T-01 a T-03
- **Criterios:** CA-12
- **Validación:** App y `/health`.
- **Evidencia:** 2026-12-29: PR 187 fusionado (`bcd0127`), `/health` 200 y la app probada por la persona usuaria.

## T-05: Medir el origen de las peticiones

- **Alcance:** Registro temporal publicado, leer en Render y retirarlo.
- **Depende de:** T-04
- **Criterios:** CA-02
- **Validación:** Cabeceras anotadas.
- **Evidencia:** 2026-12-29, en producción. `cf-connecting-ip` y `true-client-ip` traen el origen real, directo y a través de la web; `true-client-ip` falsificado se sobrescribe y `cf-connecting-ip` falsificado recibe 403 antes del servidor. `X-Forwarded-For` varía de longitud y admite entradas falsas: no usarlo. La conexión llega como `127.0.0.1`. El registro temporal se retira con la T-06.

## T-06: Límites y contador de fallos

- **Alcance:** 429 con `Retry-After`; contrato.
- **Depende de:** T-05
- **Criterios:** CA-01, CA-02, CA-03, CA-13
- **Validación:** Tests con reloj controlado.
- **Evidencia:** 2026-12-29, en local: tests en rojo y luego en verde; unitarios 1363 (incluye el límite de 30 fallos por origen, CA-13), integración 41, e2e 13, build y lint en verde; con el servidor local, el sexto intento fallido responde 429. Registro temporal retirado. Publicado con el PR 189 (2026-12-29) y probado por la persona usuaria.

## T-07: `scrypt` asíncrono y registro de eventos

- **Alcance:** Huella del correo en los registros.
- **Depende de:** T-06
- **Criterios:** CA-09
- **Validación:** Tests.
- **Evidencia:** 2026-12-29, en local: pruebas en verde (ver cifras en el PR). `scrypt` asíncrono con los mismos parámetros, así que las contraseñas guardadas siguen valiendo. Eventos `failed-password`, `rate-limited` y `token-theft`. Publicado con el PR 190.

## T-08: Publicar la entrega 2

- **Alcance:** Pull request y prueba con la app.
- **Depende de:** T-07
- **Criterios:** CA-12
- **Validación:** App.
- **Evidencia:** 2026-12-29: PR 189 y 190 fusionados; la persona usuaria entró en la app y la web.

## T-09: Longitudes máximas

- **Alcance:** `maxLength` en las rutas, contrastado con la app.
- **Depende de:** T-08
- **Criterios:** CA-07
- **Validación:** Tests de rutas.
- **Evidencia:** 2026-12-29: `maxLength` aplicado a todas las rutas con esquema (`platform/http/input-limits.ts`); el historial del Asistente lo sigue limitando el dominio. Unitarios 1375, integración 43, e2e 13, build y lint en verde. Publicado con el PR 191.

## T-10: Contraseñas comunes

- **Alcance:** Lista local; pedir permiso si se descarga.
- **Depende de:** T-08
- **Criterios:** CA-08
- **Validación:** Tests.
- **Evidencia:** 2026-12-29: 46 mil contraseñas de 8 o más de `100k-most-used-passwords-NCSC.txt` (SecLists, MIT), descarga autorizada. Unitarios 1375, integración 43, e2e 13, build y lint en verde. Publicado con el PR 191.

## T-11: Proteger las sesiones guardadas

- **Alcance:** SHA-256 y migración.
- **Depende de:** T-08
- **Criterios:** CA-06
- **Validación:** Test de integración.
- **Evidencia:** 2026-12-29: Huella SHA-256 y migración `0020`; probada con una sesión previa dentro de una transacción y aplicada en local. Unitarios 1375, integración 43, e2e 13, build y lint en verde. Publicado con el PR 191.

## T-12: Publicar la entrega 3

- **Alcance:** Migrar en un momento sin uso y publicar.
- **Depende de:** T-09 a T-11
- **Criterios:** CA-06, CA-12
- **Validación:** App: sigue con sesión.
- **Evidencia:** 2026-12-29: la persona usuaria aplicó la migración `0020` en producción y fusionó el PR 191; CI de `main` en verde, `/health` 200 (directo y a través de la web) y una contraseña de 2000 caracteres recibe 400, así que el código nuevo está desplegado. La persona usuaria confirmó que la app y la web siguen con la sesión iniciada.

## T-13: Cabeceras y mensaje en la web

- **Alcance:** `render.yaml` y aviso de demasiados intentos (repositorio web).
- **Depende de:** T-12
- **Criterios:** CA-10
- **Validación:** Sitio publicado.
- **Evidencia:** 2026-12-29, repositorio web, rama `security/4-headers`: cabeceras en `render.yaml` (aplicadas también en `preview`), mensajes para 429 y contraseña común. Lint, build, 46 pruebas de componentes y 36 de navegador (Chrome y WebKit) en verde; Firefox y Edge quedan para la CI. Adelantada antes de la T-12 a pedido de la persona usuaria. Publicada con el PR 5 de la web; en producción llegan las cuatro cabeceras y `/api/health` responde 200.

## T-14: Lista ASVS nivel 1 y cierre

- **Alcance:** `ASVS-L1.md` y documentación.
- **Depende de:** T-13
- **Criterios:** CA-11
- **Validación:** Revisión.
- **Evidencia:** 2026-12-29: `ASVS-L1.md` con los 70 requisitos de ASVS 5.0.0 nivel 1: 52 cumplen, 7 no cumplen (H-01 a H-05, sin corregir) y 11 no aplican. `api-contract.md` y `openapi.yaml` actualizados. Sin commit.
  Después se corrigieron H-01 (`security-headers.ts`) y H-04 (algoritmo `HS256`), con pruebas primero en rojo: 55 cumplen, 4 no cumplen (H-02, H-03, H-05) y 11 no aplican.
  2026-12-29: publicado con el PR 192; CI en verde y en producción llegan las tres cabeceras, directo y por `/api` de la web.

## T-15: Versión de sesión y migración

- **Alcance:** Puerto, repositorios y migración `0021`.
- **Depende de:** T-14
- **Criterios:** CA-15
- **Validación:** Prueba de integración.
- **Evidencia:** 2026-12-29: Migración `0021` generada y aplicada en local; integración 44 en verde.

## T-16: Token de acceso, comprobación y cierres

- **Alcance:** `ver` en el JWT, `authenticate` y cierres.
- **Depende de:** T-15
- **Criterios:** CA-15, CA-16
- **Validación:** Pruebas unitarias.
- **Evidencia:** 2026-12-29: Unitarios 1389, integración 44, e2e 13, build y lint en verde. Las pruebas se escribieron antes que el código, pero no se ejecutaron en rojo.

## T-17: Sustituir la sesión en la web

- **Alcance:** Entrar o registrarse con sesión previa.
- **Depende de:** T-16
- **Criterios:** CA-14
- **Validación:** Pruebas de rutas.
- **Evidencia:** 2026-12-29: Pruebas de rutas en verde.

## T-18: Documentar, lista ASVS y publicar

- **Alcance:** Contrato, lista, migración en producción y PR.
- **Depende de:** T-17
- **Criterios:** CA-11, CA-12
- **Validación:** App y web.
- **Evidencia:** 2026-12-29: Contrato y lista actualizados. Sin commit; falta la migración en producción.
  H-05: `DEPENDENCIAS.md` con los plazos; lista en 59 cumplen, 0 no cumplen y 11 no aplican. Pendiente: PR 193 y comprobación en app y web.
  Auditoría añadida a la CI de la web (RF-04); `npm audit` en local sin avisos. Sin commit.
  2026-12-29: PR 193 fusionado, migración `0021` aplicada por la persona usuaria, CI de `main` en verde y `/health` 200. La persona usuaria hizo las comprobaciones en app y web: todo bien.
