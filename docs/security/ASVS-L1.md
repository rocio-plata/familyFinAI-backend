# OWASP ASVS 5.0.0, nivel 1

**Fecha de revisión:** 2026-12-29 · **SPEC:** `SPEC.md` (RF-11, CA-11)

Revisión propia del código del backend, la web y la app, con comprobaciones en producción donde se indica. **No es una auditoría ni una certificación.** El texto de cada requisito está resumido; el oficial está en [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0).

## Resultado

| Estado | Requisitos |
| --- | --- |
| Cumple | 59 |
| No cumple | 0 |
| No aplica | 11 |
| Total | 70 |

**Según esta revisión, se cumplen todos los requisitos aplicables**, ya publicados (PR 192 y 193).

## Riesgos conocidos fuera del nivel 1 o del alcance

- El correo no se verifica: alguien puede registrarse con el correo de otra persona y aceptar sus invitaciones.
- Cambiar la contraseña no cierra las demás sesiones.
- Los límites de intentos se guardan en memoria y se reinician con el servidor.
- No hay recuperación de contraseña ni segundo factor.

## Requisitos

### V1: Codificación y saneamiento

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 1.2.1 | Cumple | Codificación según contexto | La API responde JSON serializado; la web (React) y la app (Compose) escapan el texto. Sin `dangerouslySetInnerHTML` ni `innerHTML`. |
| 1.2.2 | Cumple | URL construidas de forma segura | La web usa rutas fijas; la app arma rutas con identificadores del servidor. Sin URL formadas con texto libre. |
| 1.2.3 | Cumple | Sin inyección en JavaScript o JSON | Las respuestas se serializan con Fastify; no se genera JavaScript con datos. |
| 1.2.4 | Cumple | Consultas parametrizadas | Drizzle; las plantillas `sql` pasan los valores como parámetros. |
| 1.2.5 | Cumple | Sin inyección de comandos | El servidor no ejecuta comandos del sistema. |
| 1.3.1 | No aplica | Sanear HTML de editores | No se admite HTML. |
| 1.3.2 | Cumple | Sin ejecución dinámica | Sin `eval` ni `new Function`. |
| 1.5.1 | No aplica | Analizadores XML seguros | No se procesa XML. |

### V2: Validación y lógica de negocio

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 2.1.1 | Cumple | Reglas de validación documentadas | `docs/api-contract.md` (longitudes, formatos, imágenes) y esquemas de cada ruta. |
| 2.2.1 | Cumple | Validación de entradas | Esquemas de Fastify, `platform/http/input-limits.ts` y objetos de valor del dominio. |
| 2.2.2 | Cumple | Validación en el servidor | La app y la web no son la única comprobación. |
| 2.3.1 | Cumple | Flujos en el orden previsto | Invitaciones y sugerencias solo cambian desde su estado pendiente. |

### V3: Seguridad del navegador

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 3.2.1 | Cumple | Impedir que el navegador interprete respuestas fuera de contexto | `security-headers.ts`: CSP con `sandbox` y `nosniff` en todas las respuestas. Publicado (PR 192). |
| 3.2.2 | Cumple | Texto mostrado como texto | React y Compose. |
| 3.3.1 | Cumple | Cookie segura | `__Host-ff_refresh` con `Secure`, `HttpOnly` y `SameSite=Strict`. |
| 3.4.1 | Cumple | HSTS en todas las respuestas | `security-headers.ts`: HSTS de un año. La web estática ya lo enviaba. Publicado (PR 192). |
| 3.4.2 | Cumple | CORS restringido | La API no envía `Access-Control-Allow-Origin`. |
| 3.5.1 | Cumple | Protección contra peticiones falsificadas | La API usa `Authorization`; las rutas con cookie exigen la cabecera `x-familyfin-web`. |
| 3.5.2 | Cumple | No eludir la comprobación previa de CORS | `x-familyfin-web` obliga a la comprobación previa y no hay CORS que la autorice. |
| 3.5.3 | Cumple | Métodos adecuados | Los cambios usan POST, PUT, PATCH o DELETE. |

### V4: API

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 4.1.1 | Cumple | `Content-Type` correcto | JSON y HTML con `charset=utf-8`. |
| 4.4.1 | No aplica | WebSocket cifrado | No se usa WebSocket. |

### V5: Archivos

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 5.2.1 | Cumple | Tamaño de archivos limitado | Un recibo por petición, máximo 10 MB. |
| 5.2.2 | Cumple | Contenido de archivos comprobado | Se valida la firma JPEG, PNG o WebP. La extensión no se usa para nada. |
| 5.3.1 | No aplica | Archivos subidos no ejecutables | No se guardan archivos en el servidor. |
| 5.3.2 | Cumple | Rutas de archivo seguras | El servidor no crea rutas con datos del usuario; la app usa nombres propios. |

### V6: Autenticación

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 6.1.1 | Cumple | Defensa contra fuerza bruta documentada | `docs/api-contract.md`: límites por origen y cuenta; no bloquean a la persona dueña desde otro origen. |
| 6.2.1 | Cumple | Contraseñas de 8 o más | `password-hash.ts`. |
| 6.2.2 | Cumple | Se puede cambiar la contraseña | `PATCH /me/password`, usado por la app (la web aún no tiene perfil). |
| 6.2.3 | Cumple | Cambiar exige la actual | `change-password.usecase.ts`. |
| 6.2.4 | Cumple | Rechazo de contraseñas comunes | Unas 46.000 contraseñas en `common-passwords.ts`. |
| 6.2.5 | Cumple | Sin reglas de composición | Solo longitud y lista. |
| 6.2.6 | Cumple | Campos ocultos | `type=password` en la web y `PasswordVisualTransformation` en la app, con opción de mostrar. |
| 6.2.7 | Cumple | Se permite pegar y usar gestores | La web declara `autocomplete`; nada bloquea pegar. |
| 6.2.8 | Cumple | Contraseña sin modificar | No se recorta ni se cambia en app, web ni servidor. |
| 6.3.1 | Cumple | Controles aplicados según lo documentado | `rate-limits.ts`, con pruebas locales. |
| 6.3.2 | Cumple | Sin cuentas por defecto | Las migraciones no crean usuarios. |
| 6.4.1 | No aplica | Contraseñas iniciales generadas | No existen. |
| 6.4.2 | Cumple | Sin preguntas secretas ni pistas | No existen. |

### V7: Sesiones

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 7.2.1 | Cumple | Sesión verificada en el servidor | `authenticate.middleware.ts`. |
| 7.2.2 | Cumple | Tokens dinámicos | JWT y tokens de renovación generados en cada acceso. |
| 7.2.3 | Cumple | Tokens de referencia aleatorios | 32 bytes de `randomBytes` (256 bits). |
| 7.2.4 | Cumple | Token nuevo al autenticar y fin del anterior | Cada acceso crea uno nuevo. La web cierra la sesión anterior del navegador; la app solo permite entrar sin sesión. Publicado (PR 193). |
| 7.4.1 | Cumple | Una sesión cerrada no se puede usar | Versión de sesión comprobada en cada petición (`authenticate.middleware.ts`). Publicado (PR 193). |
| 7.4.2 | No aplica | Cerrar sesiones al desactivar una cuenta | No existe desactivar ni eliminar cuentas. |

### V8: Autorización

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 8.1.1 | Cumple | Reglas de autorización documentadas | `docs/api-contract.md`, apartado 2.2. |
| 8.2.1 | Cumple | Acceso por función restringido | `requireFamilyMembership` (con rol) y comprobaciones en casos de uso. |
| 8.2.2 | Cumple | Acceso por dato restringido | Los casos de uso comprueban que el recurso sea de la familia; las sugerencias, además, del usuario. Revisión de código. |
| 8.3.1 | Cumple | Autorización en el servidor | Ninguna depende del cliente. |

### V9: Tokens autocontenidos

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 9.1.1 | Cumple | Firma del JWT verificada | `jwtVerify` en `jwt.ts`. |
| 9.1.2 | Cumple | Lista explícita de algoritmos | `jwt.ts` solo acepta `HS256`, con prueba. Publicado (PR 192). |
| 9.1.3 | Cumple | Claves de origen confiable | Solo `JWT_SECRET`; no se leen claves de las cabeceras del token. |
| 9.2.1 | Cumple | Vigencia comprobada | `jose` rechaza tokens vencidos. |

### V10: OAuth

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 10.4.1 | No aplica | URI de redirección | No hay servidor de autorización OAuth. |
| 10.4.2 | No aplica | Código de autorización de un solo uso | Igual. |
| 10.4.3 | No aplica | Código de autorización breve | Igual. |
| 10.4.4 | No aplica | Tipos de concesión permitidos | Igual. |
| 10.4.5 | No aplica | Reuso de tokens de renovación | No es OAuth; aun así hay rotación y se revoca todo ante un reuso. |

### V11: Criptografía

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 11.3.1 | Cumple | Sin modos de cifrado inseguros | El servidor no cifra datos; la app usa AES-GCM. |
| 11.3.2 | Cumple | Cifrados aprobados | AES-GCM en la app. |
| 11.4.1 | Cumple | Funciones hash aprobadas | `scrypt`, SHA-256 y HMAC-SHA-256. |

### V12: Comunicación segura

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 12.1.1 | Cumple | Solo TLS 1.2 o superior | TLS 1.0 y 1.1 rechazados en producción. |
| 12.2.1 | Cumple | Todo el tráfico cifrado | HTTP redirige a HTTPS; la app solo permite texto plano hacia la máquina local de desarrollo. |
| 12.2.2 | Cumple | Certificados públicos | Los gestiona Render. |

### V13: Configuración

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 13.4.1 | Cumple | Sin metadatos del repositorio accesibles | `/.git/config` responde 404 en la web y la API. |

### V14: Protección de datos

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 14.2.1 | Cumple | Datos sensibles fuera de la URL | Credenciales en el cuerpo, la cabecera o la cookie. |
| 14.3.1 | Cumple | Datos borrados al cerrar sesión | La web descarta el token en memoria; la app borra sesión y cachés. |

### V15: Código y arquitectura

| Requisito | Estado | Resumen | Evidencia |
| --- | --- | --- | --- |
| 15.1.1 | Cumple | Plazos documentados para actualizar dependencias | `DEPENDENCIAS.md`: plazos por gravedad, revisión trimestral y cómo se detectan. |
| 15.2.1 | Cumple | Componentes dentro de esos plazos | 2026-12-29: 0 avisos en producción en backend, web y app; una excepción anotada en una herramienta de desarrollo. |
| 15.3.1 | Cumple | Respuestas con solo lo necesario | Las rutas eligen los campos; el correo de otros miembros solo lo ve quien es propietario. |
