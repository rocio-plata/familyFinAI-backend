# Actualización de dependencias

**Aplica a:** backend, web y app · **Desde:** 2026-12-29 (ASVS 15.1.1 y 15.2.1)

## Plazos para corregir avisos de seguridad

Se cuentan desde que se publica el aviso y afectan a las dependencias que llegan a producción.

| Gravedad | Plazo |
| --- | --- |
| Crítica | 2 días |
| Alta | 7 días |
| Moderada | 30 días |
| Baja | En la siguiente revisión trimestral |

Si no hay corrección a tiempo: se sustituye o desactiva lo afectado, o se anota abajo una excepción con
su motivo y fecha de revisión.

## Actualización general

Cada tres meses se revisan las versiones de las tres aplicaciones, incluidas las herramientas de
desarrollo y las excepciones. Próxima revisión: **2027-03-29**.

## Cómo se detectan

| Aplicación | Detección |
| --- | --- |
| Backend | `npm audit --omit=dev` en la CI de cada PR y de `main` (falla desde moderada) |
| Web | `npm audit --omit=dev` en la CI de cada PR y de `main` (falla desde moderada) y revisión mensual manual |
| App | Consulta de las librerías de `releaseRuntimeClasspath` en [OSV](https://osv.dev), revisión mensual manual |

## Última revisión (2026-12-29)

- Backend: 0 avisos en producción.
- Web: 0 avisos, también en desarrollo.
- App: 169 librerías consultadas en OSV, 0 avisos.

## Excepciones

| Aviso | Motivo | Revisar |
| --- | --- | --- |
| 4 moderadas en `drizzle-kit` / `esbuild` (backend) | Solo herramienta de desarrollo, no se despliega; sin corrección compatible | 2027-03-29 |
