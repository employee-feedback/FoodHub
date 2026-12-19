/**
 * FoodHub — configuración general del backend.
 *
 * Propiedades del Script (Proyecto > Configuración > Propiedades del script):
 *   ADMIN_EMAIL        Correo del primer administrador; solo lo usa setup().
 *   DB_ID              ID de la hoja de cálculo principal (lo escribe setup()).
 *   LOG_ID             ID de la hoja de bitácora (lo escribe setup()).
 *   PEPPER             Secreto aleatorio para hashear tokens (lo escribe setup(); no compartir).
 *   EVID_FOLDER_ID     Carpeta privada de Drive para evidencias (la crea setup()).
 *   ALLOWED_ORIGIN     Opcional. URL de GitHub Pages; solo informativo en /health.
 *   FRONTEND_URL       Opcional. Dirección de la página de FoodHub para los enlaces de los correos
 *                      (si falta, se usa APP.FRONTEND_URL).
 *   RESEND_API_KEY     Clave de Resend para enviar desde notificaciones@foodtrack.com.mx. Solo aquí;
 *                      nunca en la hoja, el frontend ni el repositorio. Si falta, se envía por Gmail.
 *   MAIL_FROM          Opcional. Otro remitente del dominio verificado en Resend.
 */

var APP = {
  NAME: 'FoodHub',
  VERSION: '0.9.7',
  FRONTEND_URL: 'https://employee-feedback.github.io/FoodHub/',
  RESUMEN_HORA: 8,                    // resumen diario a Enfermería y Servicios (lunes a viernes)
  COLA_MINUTOS: 15,                   // cada cuánto se revisa la cola de correos
  TZ: 'America/Chihuahua',
  SESSION_REMEMBER_DAYS: 30,          // "Recordar este equipo" (como TalentHub)
  SESSION_HOURS: 6,                   // sin recordar, por ejemplo la tablet compartida
  CODE_MINUTES: 10,                   // vigencia del código enviado por correo
  CODE_ATTEMPTS: 5,                   // intentos antes de pedir otro código
  CODES_PER_HOUR: 5,                  // códigos por correo en una hora
  CACHE_USERS_SEC: 60,
  CACHE_CATALOG_SEC: 300,
  CACHE_SESSION_SEC: 21600,           // 6 h (máximo de CacheService)
  IDEMPOTENCY_HOURS: 24,
  LOCK_WAIT_MS: 20000
};

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
}

function requireProp_(key) {
  var v = prop_(key);
  if (!v) throw new AppError('CONFIG', 'Falta la propiedad del script ' + key + '. Revisa la guía de instalación.');
  return v;
}

/** Error controlado: su mensaje se muestra al usuario. */
function AppError(code, message, status) {
  this.code = code;
  this.message = message;
  this.status = status || 400;
}
AppError.prototype = Object.create(Error.prototype);
AppError.prototype.name = 'AppError';
