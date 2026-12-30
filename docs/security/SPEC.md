# SPEC: Endurecimiento de seguridad (backend y web)

**Estado:** Aprobada <!-- Borrador | En revisión | Aprobada -->

> Publicado el 2026-12-29, con las correcciones ya desplegadas.

## Qué construimos y para quién

Protección de las cuentas y de la disponibilidad del servicio para quienes usan la app y la web: frenar
intentos masivos, corregir debilidades conocidas y tener una lista verificable de requisitos. Referencia:
**OWASP ASVS nivel 1**. No es una certificación.

## Situación actual

Revisión del código del 2026-12-29, no una auditoría: no hay límite de peticiones; hay dependencias con
avisos publicados; el servidor arranca aunque falte su secreto de firma; los tokens de renovación se
guardan legibles; muchas rutas no declaran longitud máxima (el dominio limita varios textos, no
correo ni contraseña); no se registran los intentos fallidos; la web
no envía política de contenido. Ya se cumple: contraseñas con `scrypt` y sal, consultas parametrizadas,
comprobación de pertenencia a la familia, cookie de sesión no legible y cuota diaria de IA.

## Dentro del alcance

- **RF-01:** Los intentos repetidos de entrar, registrarse, renovar y cambiar la contraseña se limitan; al
  superar el límite se responde «demasiadas peticiones» indicando cuándo reintentar. Límites: 5 accesos
  fallidos cada 15 minutos por correo y origen, y 5 registros por hora por origen. Cambiar la contraseña usa el mismo
  límite que entrar, y renovar la sesión solo el general de RF-02.
  Además, 30 contraseñas incorrectas cada 15 minutos por origen, sumando todas las cuentas; acertar
  no reinicia este total (añadido el 2026-12-29 a pedido de la persona usuaria).
- **RF-02:** Todo el servicio tiene un límite general de 300 peticiones por minuto por origen.
- **RF-03:** El límite no permite dejar bloqueada la cuenta de otra persona de forma indefinida.
- **RF-04:** No quedan dependencias de producción con avisos altos o moderados sin justificar, y la
  integración continua falla si aparece uno.
- **RF-05:** El servidor no arranca sin un secreto de firma propio y suficientemente largo.
- **RF-06:** Leer la base de datos no permite usar las sesiones guardadas. Las abiertas no se cierran.
- **RF-07:** Toda entrada de texto tiene una longitud máxima.
- **RF-08:** Se rechazan las contraseñas nuevas muy comunes, con una lista local y sin consultar
  servicios externos.
- **RF-09:** Quedan registrados los accesos fallidos, los límites superados y los posibles robos de sesión,
  sin contraseñas ni credenciales.
- **RF-10:** La web no puede incrustarse en otras páginas y solo carga contenido propio.
- **RF-11:** Existe una lista de ASVS nivel 1 con cada requisito marcado como cumple, no cumple o no
  aplica, con su evidencia.

## Fuera de alcance

- Protección frente a ataques masivos desde muchos orígenes (depende del proveedor de alojamiento).
- Verificación de correo, recuperación de contraseña, segundo factor y ocultar si un correo ya está
  registrado: requieren envío de correos.
- Cerrar las demás sesiones al cambiar la contraseña: queda para después porque exige cambiar la app.
- Prueba de penetración externa.

## Flujo de usuario

El uso normal no cambia. Quien supera un límite ve un error y puede reintentar más tarde.

## Datos y reglas de negocio

- La app publicada debe seguir funcionando sin actualizarse: ante un límite mostrará su error genérico.
- Las reglas de RF-07 no deben rechazar datos ya guardados ni entradas que la app permite hoy.

## Comportamiento y casos alternativos

| Situación | Comportamiento esperado |
| --- | --- |
| Varias personas desde la misma red | El uso normal no alcanza los límites |
| Reinicio del servidor | Se acepta que los contadores vuelvan a cero |
| Falla el registro de eventos | La petición se atiende igual |
| Contraseña común ya en uso | Se puede seguir entrando; solo se exige al crear o cambiar |

## Restricciones del pedido

- Cumplir OWASP (pedido de la persona usuaria, 2026-12-29).
- Sin cambios incompatibles para la app. Se aprueba añadir `@fastify/rate-limit`; otras dependencias,
  solo con aprobación.

## Criterios de aceptación

- **CA-01 · RF-01:** Superado el límite de accesos fallidos, el siguiente intento se rechaza con el tiempo
  de espera, sin comprobar la contraseña.
- **CA-13 · RF-01:** Tras 30 fallos repartidos entre distintos correos desde un origen, ese origen se
  rechaza y los demás no.
- **CA-02 · RF-02:** Superado el límite general, se rechaza; el uso normal de la app y la web no lo alcanza.
- **CA-03 · RF-03:** Pasado el plazo, la persona dueña de la cuenta puede entrar.
- **CA-04 · RF-04:** La auditoría de dependencias no informa avisos altos ni moderados y se ejecuta en CI.
- **CA-05 · RF-05:** Sin secreto, o con el de ejemplo, el arranque falla con un mensaje claro.
- **CA-06 · RF-06:** El valor guardado no sirve para renovar, y una sesión abierta antes sigue renovando.
- **CA-07 · RF-07:** Una entrada demasiado larga se rechaza.
- **CA-08 · RF-08:** Registrarse o cambiar a una contraseña común se rechaza.
- **CA-09 · RF-09:** Los tres eventos aparecen en el registro sin datos sensibles.
- **CA-10 · RF-10:** La web publicada envía las cabeceras y funciona sin errores en consola.
- **CA-11 · RF-11:** La lista está completa.
- **CA-12:** La app publicada registra, entra, renueva y cierra sesión como antes.

## Cómo se comprueba el comportamiento

| Criterio | Condiciones y pasos | Resultado esperado |
| --- | --- | --- |
| CA-01 a CA-03, CA-05, CA-07 a CA-09 | Tests automáticos, y en local; nunca contra producción | Según cada criterio |
| CA-04 | Auditoría en CI | Según CA-04 |
| CA-06 | Migrar una base con sesiones abiertas | Según CA-06 |
| CA-10 | Revisar cabeceras y consola del sitio publicado | Según CA-10 |
| CA-11 | Revisión del documento | Según CA-11 |
| CA-12 | Prueba con la app | Según CA-12 |

## Decisiones pendientes

Ninguna.

- Resuelto (2026-12-29): límites de RF-01 y RF-02; contraseñas comunes rechazadas; cerrar otras sesiones
  al cambiar la contraseña, para después; el documento no se sube hasta desplegar las correcciones.

## Ampliación: cierre efectivo de sesiones (H-02 y H-03)

**Estado de la ampliación:** Aprobada (2026-12-29)

Corrige los requisitos 7.2.4 y 7.4.1 de `ASVS-L1.md`. Lo aprobado arriba no cambia.

### Requisitos

- **RF-12:** Entrar o registrarse en un navegador que ya tenía una sesión cierra esa sesión anterior.
- **RF-13:** Al cerrar sesión, o al detectar un posible robo, los tokens de acceso ya emitidos dejan de
  valer de inmediato.

### Comportamiento

| Situación | Comportamiento esperado |
| --- | --- |
| Cerrar sesión en la app (todos los dispositivos) | Ningún token anterior vale; cada dispositivo debe volver a entrar |
| Cerrar sesión en la web (solo ese navegador) | Los demás dispositivos renuevan su token sin que la persona lo note y siguen dentro |
| Publicación | Nadie pierde la sesión |
| Entrar fallando la contraseña | La sesión anterior no se toca |

La app publicada no necesita cambios: solo permite entrar sin sesión abierta y, ante un token
rechazado, ya renueva y reintenta. La web también.

### Criterios de aceptación

- **CA-14 · RF-12:** Tras entrar de nuevo en la web, el token de renovación anterior no sirve.
- **CA-15 · RF-13:** Tras cerrar sesión, una petición con el token de acceso anterior recibe
  `401 AUTH.INVALID_TOKEN`.
- **CA-16 · RF-13:** Tras cerrar sesión en la web, otro dispositivo renueva y sigue funcionando.

### Cómo se haría (se detallará en el PLAN)

Un número de versión de sesión por usuario, guardado en la base de datos e incluido en el token de
acceso. Cerrar sesión lo aumenta. Requiere una migración y una consulta más por petición. Los tokens
sin número cuentan como versión 0, para no cerrar sesiones al publicar.
