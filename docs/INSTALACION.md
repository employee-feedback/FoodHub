# FoodHub – Guía de instalación

Tiempo estimado: 15 a 20 minutos. Todo se hace con la **cuenta Gmail de FoodHub**, no con una cuenta personal.

Al terminar tendrás:

- La base de datos en Google Sheets, creada automáticamente con los catálogos de la Fase 2.
- El backend en Apps Script, publicado como aplicación web.
- El frontend en GitHub Pages, con inicio de sesión por código al correo (igual que TalentHub).

---

## 1. Cuenta de FoodHub

1. Crea una cuenta Gmail dedicada, por ejemplo `foodhub.comedor@gmail.com`.
2. Activa la verificación en dos pasos en esa cuenta.
3. Guarda la contraseña donde guarden las credenciales del área. Esta cuenta será dueña de los datos.

## 2. Backend en Apps Script

1. Con la cuenta de FoodHub, entra a <https://script.google.com> y crea un **Proyecto nuevo** llamado `FoodHub backend`.
2. En **Configuración del proyecto** (engrane):
   - Marca **Mostrar el archivo de manifiesto "appsscript.json"**.
   - Zona horaria: **(GMT-06:00) Chihuahua**.
3. En el **Editor**, reemplaza el contenido de `appsscript.json` con el de `backend/appsscript.json`.
4. Crea un archivo de secuencia de comandos por cada `.gs` de la carpeta `backend/` con el mismo nombre (sin `.gs`) y pega su contenido:
   `Config`, `Schema`, `Db`, `Auth`, `Bitacora`, `Api`, `Setup`, `Seed`. Borra el `Código.gs` vacío.
5. En **Configuración del proyecto > Propiedades del script**, agrega:

   | Propiedad | Valor |
   | --- | --- |
   | `ADMIN_EMAIL` | Tu correo (por ejemplo el de Teleflex), que será el primer administrador |

6. En el editor, abre `Setup`, elige la función `setup` y pulsa **Ejecutar**.
   - Google pedirá autorizar: acceso a hojas de cálculo y a enviar correo (para los códigos de acceso). Acepta con la cuenta de FoodHub.
   - Como la app no está verificada, aparece "Google no ha verificado esta app": pulsa **Configuración avanzada > Ir a FoodHub backend**. Es tu propio script.
   - El registro de ejecución muestra los enlaces a la base de datos y la bitácora y lo que creó.
7. **Implementar > Nueva implementación**:
   - Tipo: **Aplicación web**.
   - Ejecutar como: **Yo** (la cuenta de FoodHub).
   - Quién tiene acceso: **Cualquier usuario**.
   - Copia la **URL de la aplicación web** (termina en `/exec`).

> **Por qué "Cualquier usuario" es seguro aquí:** desde GitHub Pages el navegador no puede enviar las cookies de Google, así que el modo "solo usuarios con cuenta" no funciona. Por eso cada acción del backend exige una sesión válida que solo se obtiene con un correo dado de alta. Sin sesión, la API solo responde `sys.health` y las dos acciones para pedir y validar el código.

## 3. GitHub Pages

1. En el repositorio, abre `frontend/config.js` y reemplaza `PEGAR_AQUI_URL_EXEC` por la URL `/exec` del paso 2.7.
2. Guarda el cambio en la rama `main`.
3. En el repositorio: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
4. El flujo `Publicar frontend` se ejecuta solo con cada cambio en `frontend/`. Al terminar, la app queda en `https://TU_USUARIO.github.io/NOMBRE_DEL_REPO/`.

## 4. Primera prueba

1. Abre la URL de GitHub Pages, escribe el correo que pusiste en `ADMIN_EMAIL` y pulsa **Enviarme un código**. El código llega desde la cuenta de FoodHub (revisa también correo no deseado) y vence en 10 minutos.
2. Escribe el código. Con **Recordar este equipo 30 días** marcado, no vuelve a pedirlo en esa computadora durante 30 días.
3. Ve a **Configuración > Usuarios** y da de alta a las personas de Enfermería y Servicios, con sus plantas.
4. En la tablet compartida, desmarca **Recordar este equipo**: la sesión dura 6 horas y se borra al cerrar el navegador.

> Gmail personal permite unos 100 correos al día. Cada código usa uno; con sesiones de 30 días alcanza de sobra.

Si algo falla, la pantalla de inicio de sesión muestra el motivo. Los errores del servidor quedan en Apps Script, en **Ejecuciones**.

## 5. Cómo actualizar el backend sin cambiar la URL

Cada vez que cambie el código de Apps Script:

1. Pega los archivos nuevos.
2. Si cambió `Schema.gs` o `Seed.gs`, ejecuta `setup()` otra vez. Solo agrega lo que falte; nunca borra datos.
3. **Implementar > Gestionar implementaciones > Editar (lápiz) > Versión: Nueva versión > Implementar.** La URL `/exec` se mantiene.

### Actualización de incidencias (versión 0.5.0)

Esta actualización agrega el registro y seguimiento de incidencias y las fotos de evidencia.

1. En Apps Script, **crea dos archivos de secuencia de comandos** (botón **+** > *Secuencia de comandos*): `Incidencias` y `Evidencias`. Pega en cada uno el contenido de `backend/Incidencias.gs` y `backend/Evidencias.gs`.
2. **Reemplaza** el contenido de `Api.gs`, `Config.gs`, `Schema.gs` y `Setup.gs` con los de esta versión.
3. Reemplaza `appsscript.json` (si no lo ves: *Configuración del proyecto* > marca *Mostrar el archivo de manifiesto "appsscript.json"*). Ahora incluye el permiso de Google Drive.
4. Elige la función `setup` y **Ejecutar**. Google pedirá autorizar el acceso a Drive: *Revisar permisos* > tu cuenta FoodHub > *Configuración avanzada* > *Ir a FoodHub* > *Permitir*. En el registro debe aparecer **Carpeta de evidencias creada** y **Columnas agregadas en TRX_Incidencias**.
5. **Implementar > Gestionar implementaciones > Editar > Versión: Nueva versión > Implementar.**
6. Abre la URL `/exec`: debe decir `"version":"0.5.0"`.

La carpeta **FoodHub – Evidencias** queda en el Drive de la cuenta FoodHub. **No la compartas**: las fotos solo deben verse desde FoodHub, que revisa la sesión y la planta de quien las pide.

### Actualización del concesionario (versión 0.6.0)

Esta actualización agrega el enlace del concesionario por folio, su respuesta con fecha compromiso, prórrogas, validación de la solución, correos automáticos y el resumen diario.

1. En Apps Script, **crea dos archivos de secuencia de comandos**: `Proveedor` y `Notificaciones`. Pega en cada uno el contenido de `backend/Proveedor.gs` y `backend/Notificaciones.gs`.
2. **Reemplaza** el contenido de `Api.gs`, `Config.gs`, `Db.gs`, `Evidencias.gs`, `Incidencias.gs`, `Schema.gs` y `Setup.gs`.
3. Reemplaza `appsscript.json`. Ahora incluye el permiso para crear tareas programadas.
4. Ejecuta `setup`. Google pedirá autorizar el permiso nuevo (*Permitir*). En el registro deben aparecer **Tarea creada: cola de correos cada 15 min** y **Tarea creada: resumen diario a las 8:00**, además de las columnas y hojas nuevas (`CFG_Contactos`, `CFG_Parametros`).
5. **Implementar > Gestionar implementaciones > Editar > Versión: Nueva versión > Implementar.** La URL `/exec` debe decir `"version":"0.6.0"`.
6. En FoodHub, **Configuración > Contactos**: agrega el correo del comedor de cada planta (tipo *Comedor*), el del coordinador (tipo *Coordinador*, planta *Todas*) y el de Servicios (tipo *Servicios*, planta *Todas*).
7. En **Configuración > Usuarios**, pon la **planta base** a cada enfermera para que reciba el resumen de su planta.

Solo los folios registrados desde este momento se avisan al concesionario. Para mandar uno anterior, ábrelo y usa **Enviar enlace nuevo**.

Para revisar los correos: **Configuración > Correos** muestra los enviados, los pendientes y la cuota del día. Si un aviso se detuvo (por ejemplo, porque falta el correo de una planta), ahí aparece el motivo.

### Actualización de auditoría mensual y calendario (versión 0.7.0)

Agrega el calendario de auditorías, la captura en tablet con fotos, la calificación y los hallazgos al comedor.

1. En Apps Script, **crea un archivo de secuencia de comandos** llamado `Auditoria` y pega el contenido de `backend/Auditoria.gs`.
2. **Reemplaza** el contenido de `Api.gs`, `Config.gs`, `Db.gs`, `Evidencias.gs`, `Incidencias.gs`, `Notificaciones.gs`, `Schema.gs` y `Setup.gs`.
3. Ejecuta `setup`. En el registro deben aparecer **Columnas agregadas en AUD_Programacion**, **Columnas agregadas en AUD_Respuestas** y **se agregó CAT-AUD / TIP-AUD** (la categoría y el tipo "Hallazgo de auditoría").
4. **Implementar > Gestionar implementaciones > Editar > Versión: Nueva versión > Implementar.** La URL `/exec` debe decir `"version":"0.7.0"`.

Quién hace qué: Enfermería programa y realiza la auditoría; Servicios la consulta y es quien puede corregir una auditoría finalizada (con motivo). El administrador puede todo.

### Actualización 0.7.2: aviso al supervisor del comedor y periodo como texto

- 0.7.1: el mes de la auditoría (aaaa-mm) se guarda como texto; Sheets lo convertía a fecha y la auditoría no aparecía en el calendario.
- 0.7.2: el mismo día de la auditoría, 2 horas antes (o a las 8:00 si la auditoría es más tarde y las 2 horas caen antes), se avisa al correo del concesionario de esa planta (Configuración → Contactos) para que asigne a alguien que acompañe. No se avisa al programarla.

1. **Reemplaza** `Auditoria.gs`, `Config.gs`, `Db.gs` y `Schema.gs`.
2. Ejecuta `setup`: debe aparecer **Columnas agregadas en AUD_Programacion** (`aviso_proveedor`).
3. **Nueva versión.** La URL `/exec` debe decir `"version":"0.7.2"`.

### Actualización 0.8.0: evaluación mensual y encuesta

Agrega la evaluación mensual automática por planta (incidencias por días, auditoría y encuesta), el histórico, y la lectura de la encuesta de satisfacción.

1. En Apps Script **crea dos archivos** de secuencia de comandos: `Encuesta` y `Evaluacion`, con el contenido de `backend/Encuesta.gs` y `backend/Evaluacion.gs`.
2. **Reemplaza** `Api.gs`, `Config.gs`, `Db.gs`, `Notificaciones.gs` y `Schema.gs`.
3. Ejecuta `setup`. Debe aparecer **Columnas agregadas en ENC_Respuestas**, la hoja **EVA_Mensual** y **Tarea creada: lectura de la encuesta cada hora**. Si pide permisos, acéptalos.
4. **Nueva versión.** La URL `/exec` debe decir `"version":"0.8.1"` (0.8.1: lectura más rápida y "Leer respuestas desde").
5. En FoodHub: **Configuración → Encuesta**, pega la dirección de la hoja de la encuesta, pestaña `Respuestas`, **Guardar** y **Leer ahora**. La primera lectura trae todo el histórico y puede tardar uno o dos minutos.
6. Revisa que el número de respuestas por planta coincida con tu tablero actual.

La hoja de la encuesta solo se lee: FoodHub nunca escribe en ella. El ID de la hoja se guarda en la base de FoodHub, no en el código.

### Actualización 0.9.0: reportes

1. En Apps Script **crea el archivo** `Reportes` con el contenido de `backend/Reportes.gs`.
2. **Reemplaza** `Api.gs` y `Config.gs`.
3. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.0"`.

En FoodHub, **Reportes**: elige mes y planta (o todas), **Imprimir o guardar PDF** o **Descargar Excel** (hojas Resumen, Indicadores, Incidencias, Auditorías, Hallazgos y Encuesta).

### Actualización 0.9.1: carga más rápida

Las consultas pesadas (Inicio, Seguimiento, Auditoría, Evaluación y Reportes) se guardan 5 minutos en la caché del servidor. Cualquier registro, respuesta o cambio las renueva de inmediato, así que nunca se muestran datos viejos después de una modificación.

1. **Reemplaza** `Api.gs`, `Config.gs` y `Db.gs`.
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.1"`.

### Actualización 0.9.2: incidencias por servicio afectado

En la evaluación mensual, cada servicio afectado (cada horario de la matriz) resta una vez en su indicador: si en un mismo día fallan el desayuno y la comida, o la cena de 18:00 y la de 20:00, restan 2. El mismo servicio reportado varias veces cuenta una. Se sigue dividiendo entre los días de operación y cada planta se evalúa por separado.

1. **Reemplaza** `Evaluacion.gs` y `Config.gs` (si no aplicaste la 0.9.1, reemplaza también `Api.gs` y `Db.gs`).
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.2"`.

### Actualización 0.9.3: el coordinador recibe el aviso inicial

El aviso de cada incidencia nueva y el correo de hallazgos de auditoría van al supervisor del comedor de la planta con copia al coordinador del concesionario (cada aviso usa un correo más de la cuota diaria).

1. **Reemplaza** `Notificaciones.gs`, `Auditoria.gs` y `Config.gs`.
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.3"`.

### Actualización 0.9.4: "Plato fuerte" en lugar de "Proteína"

En el tipo Cambio de menú, el componente "Proteína" ahora se llama "Plato fuerte". Las incidencias que ya decían "Proteína" se guardan como "Plato fuerte" si se editan.

1. **Reemplaza** `Incidencias.gs` y `Config.gs`.
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.4"`.

### Actualización 0.9.5: eliminar auditorías (solo administrador)

En el detalle de una auditoría, el administrador ve **Eliminar auditoría** (p. ej. para las de prueba). Antes hay que cancelar sus hallazgos. Borra la auditoría, sus respuestas, fotos, historial y hallazgos, y deja de contar en la evaluación. Queda en la bitácora.

1. **Reemplaza** `Auditoria.gs` y `Config.gs`.
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.5"`.

### Actualización 0.9.6: editar el registro de una incidencia

Mientras el folio está **Registrada** (el comedor no ha respondido), Enfermería, Servicios y el administrador pueden **Editar registro**: planta, servicio, fecha y hora, tipo, descripción y datos del tipo, con motivo. Si cambia la planta, el folio toma la clave de la planta correcta, el anterior queda cancelado con la referencia, el supervisor anterior recibe un aviso de que fue un error (sin enlace) y el de la planta correcta recibe el aviso normal.

1. **Reemplaza** `Incidencias.gs`, `Notificaciones.gs`, `Schema.gs` y `Config.gs`.
2. **Nueva versión** (no hace falta setup). La URL `/exec` debe decir `"version":"0.9.6"`.

### Actualización 0.9.7: correos con Resend (FoodTrack <notificaciones@foodtrack.com.mx>)

Todos los correos (código de acceso, avisos al concesionario, recordatorios, auditoría, resumen diario y alertas) salen por un solo servicio (`Correo.gs`): primero por Resend con el dominio propio y, si falta la clave, Resend falla o se llega al tope del plan (100 al día / 3,000 al mes, contando cada destinatario), por Gmail. Cada envío queda en la hoja **SYS_Correos** del libro de bitácora (sin guardar códigos de acceso) y se ve en **Configuración → Correos**, donde también hay una prueba de envío.

1. **Clave:** en Apps Script → ⚙️ Configuración del proyecto → Propiedades de la secuencia de comandos → **Agregar propiedad**: nombre `RESEND_API_KEY`, valor la clave de Resend. No la pegues en ningún otro lugar.
2. **Archivo nuevo** `Correo.gs` (copia su contenido).
3. **Reemplaza** `Api.gs`, `Auth.gs`, `Auditoria.gs`, `Config.gs`, `Db.gs`, `Encuesta.gs`, `Notificaciones.gs`, `Proveedor.gs`, `Schema.gs` y el manifiesto `appsscript.json` (para verlo: Configuración del proyecto → "Mostrar el archivo de manifiesto appsscript.json"). Agrega el permiso para conectarse a servicios externos.
4. Ejecuta **setup** y **autoriza** el permiso nuevo (crea la hoja SYS_Correos).
5. **Nueva versión**. La URL `/exec` debe decir `"version":"0.9.7"`.
6. En **Configuración → Parámetros**, escribe en "Las respuestas a los correos llegan a" el correo de Servicios.
7. En **Configuración → Correos**, envía una prueba: debe decir "Prueba enviada por Resend".

## Reglas de seguridad

- No compartas la hoja **FoodHub – Base de datos** ni la carpeta **FoodHub – Evidencias** con nadie. Quien pueda editarla se salta las validaciones y la bitácora.
- No copies la propiedad `PEPPER` fuera del proyecto. Si se filtra, bórrala y ejecuta `setup()`: se genera otra y todas las sesiones se cierran.
- Para quitar el acceso a alguien, desactívalo en **Configuración > Usuarios**. Sus sesiones se cierran de inmediato.
- El enlace del concesionario abre un solo folio. Si llegó a quien no debía, abre el folio y usa **Enviar enlace nuevo**: los anteriores dejan de funcionar.
- `config.js` solo contiene datos públicos. Nunca pongas contraseñas ni claves ahí.
