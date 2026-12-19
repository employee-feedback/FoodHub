/**
 * FoodHub — estructura de la base de datos en Google Sheets.
 *
 * Cada hoja es una tabla: fila 1 = encabezados, columna 1 = clave primaria.
 * Las tablas editables llevan además las columnas de control STD.
 * Los catálogos CAT_/AUD_Secciones/AUD_Puntos/IND_Indicadores toman sus columnas de Seed.gs.
 */

var STD = ['creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'version', 'activo'];

var SCHEMA = {
  // ---- Sistema ----
  SYS_Usuarios:      ['usuario_id', 'correo', 'nombre', 'rol', 'plantas', 'planta_base'],
  SYS_Sesiones:      ['sesion_id', 'usuario_id', 'token_hash', 'recordar', 'emitida', 'vence', 'ultimo_uso', 'revocada', 'dispositivo'],
  SYS_Idempotencia:  ['request_id', 'accion', 'usuario_id', 'resultado', 'expira'],
  SYS_Contadores:    ['contador_id', 'valor'],
  SYS_Notificaciones:['notificacion_id', 'clave', 'plantilla', 'destinatarios', 'entidad', 'entidad_id', 'programada', 'enviada', 'estado', 'error', 'intentos', 'datos'],
  CFG_Contactos:     ['contacto_id', 'tipo', 'planta_id', 'correo', 'nombre'],
  CFG_Parametros:    ['clave', 'valor', 'descripcion'],
  SYS_SyncEncuesta:  ['sync_id', 'inicio', 'fin', 'leidas', 'nuevas', 'actualizadas', 'faltantes', 'estado', 'error'],

  // ---- Transacciones ----
  TRX_Incidencias:         ['folio', 'planta_id', 'servicio_id', 'tipo_id', 'categoria_id', 'reporta_usuario_id', 'detectada', 'registrada', 'notificada', 'primera_respuesta', 'solucion_reportada', 'solucion_verificada', 'cerrada', 'estado', 'critica', 'comensales_afectados', 'descripcion', 'datos', 'auditoria_respuesta_id',
                            'dia_operativo', 'turno', 'tipo_original', 'cerrada_por', 'nota_cierre', 'cancelada', 'cancelada_por', 'motivo_cancelacion',
                            'fecha_compromiso', 'recordatorio_respuesta', 'recordatorio_compromiso'],
  TRX_HistorialIncidencia: ['historial_id', 'folio', 'fecha', 'actor', 'accion', 'campo', 'antes', 'despues'],
  TRX_EventosAfectacion:   ['evento_id', 'folio', 'inicio', 'fin', 'puesto_id', 'faltantes', 'comensales_afectados'],
  TRX_RespuestasProveedor: ['respuesta_id', 'folio', 'fecha', 'tipo', 'causa', 'accion', 'responsable', 'texto', 'autor', 'datos'],
  TRX_Compromisos:         ['compromiso_id', 'folio', 'numero', 'fecha_compromiso', 'estado', 'solicitado', 'resuelto_por', 'resuelto_en', 'motivo', 'nota_resolucion'],
  TRX_TokensAcceso:        ['token_id', 'folio', 'token_hash', 'emitido', 'vence', 'revocado', 'usos', 'ultimo_uso'],
  TRX_Evidencias:          ['evidencia_id', 'entidad', 'entidad_id', 'archivo_id', 'nombre', 'tipo', 'bytes', 'visible_proveedor', 'retirada', 'motivo_retiro'],

  // ---- Auditoría ----
  // Una fila por planta y mes: es la programación y la auditoría misma (AUD_Auditorias quedó sin uso).
  AUD_Programacion: ['programacion_id', 'planta_id', 'periodo', 'fecha', 'responsable_enfermeria', 'responsable_servicios', 'contacto_proveedor', 'estado',
                     'fecha_original', 'programada_en', 'iniciada', 'finalizada', 'finalizada_por', 'resultado', 'hallazgos',
                     'cancelada', 'cancelada_por', 'motivo_cancelacion', 'recordatorio_previo', 'recordatorio_dia', 'aviso_proveedor'],
  AUD_Auditorias:   ['auditoria_id', 'programacion_id', 'evaluador', 'participante_proveedor', 'inicio', 'fin', 'avance', 'estado'],
  // auditoria_id = programacion_id. Las fotos de cada punto están en TRX_Evidencias (entidad 'auditoria', entidad_id = respuesta_id).
  AUD_Respuestas:   ['respuesta_id', 'auditoria_id', 'punto_id', 'resultado', 'observacion', 'justificacion', 'folio_generado', 'respondido_en', 'respondido_por'],

  // ---- Indicadores y encuesta ----
  IND_MetasPonderaciones:  ['meta_id', 'indicador_id', 'grupo', 'meta', 'peso', 'vigencia', 'estado', 'aprobado_por'],
  IND_ResultadosMensuales: ['resultado_id', 'planta_id', 'periodo', 'indicador_id', 'numerador', 'denominador', 'valor', 'version_calculo'],
  ENC_Respuestas:          ['enc_id', 'huella', 'ocurrencia', 'fecha', 'planta_id', 'calificacion', 'etiqueta', 'motivos', 'comentario', 'servicio_id', 'esquema', 'positiva', 'origen_servicio', 'vista_primera', 'vista_ultima', 'en_origen', 'dia_operativo'],
  // Evaluación mensual: una fila por planta y mes, solo cuando se congela (cerrada). El mes en curso se calcula al vuelo.
  EVA_Mensual:             ['evaluacion_id', 'planta_id', 'periodo', 'estado', 'global', 'clasificacion', 'plan_accion', 'resultado', 'calculada_en', 'cerrada_en', 'cerrada_por', 'reabierta_en', 'reabierta_por', 'motivo_reapertura']
};

/** Tablas sin columnas STD (registros de solo inserción o técnicos). */
var NO_STD = { SYS_Sesiones: 1, SYS_Idempotencia: 1, SYS_Contadores: 1, TRX_HistorialIncidencia: 1, SYS_SyncEncuesta: 1 };

/** La bitácora vive en un libro aparte para no crecer el principal. */
var LOG_SCHEMA = { SYS_Bitacora: ['bitacora_id', 'fecha', 'actor', 'accion', 'entidad', 'entidad_id', 'antes', 'despues'],
  SYS_Correos: ['correo_id', 'fecha', 'modulo', 'entidad_id', 'plantilla', 'destinatarios', 'asunto', 'proveedor', 'proveedor_id', 'estado', 'error'] };

/** Roles fijos y sus permisos. Las plantas de cada usuario se configuran en SYS_Usuarios. */
var ROLES = {
  adm: { nombre: 'Administrador', permisos: ['*'] },
  enf: { nombre: 'Enfermería', permisos: [
    'catalogo.ver', 'incidencia.crear', 'incidencia.editar', 'incidencia.ver', 'incidencia.afectacion', 'incidencia.nota', 'incidencia.cancelar',
    'enlace.revocar', 'auditoria.ver', 'auditoria.realizar', 'auditoria.programar', 'evidencia.subir', 'solucion.verificar', 'evaluacion.ver', 'reporte.ver'] },
  ser: { nombre: 'Servicios', permisos: [
    'catalogo.ver', 'incidencia.crear', 'incidencia.editar', 'incidencia.ver', 'incidencia.afectacion', 'incidencia.nota', 'incidencia.cancelar',
    'incidencia.reclasificar', 'incidencia.cerrar',
    'auditoria.ver', 'auditoria.corregir', 'compromiso.revisar', 'prorroga.aprobar', 'solucion.validar',
    'enlace.revocar', 'evidencia.subir', 'solucion.verificar', 'evaluacion.ver', 'reporte.ver', 'config.responsables'] }
};

/** Pantallas del frontend por permiso (el backend vuelve a validar cada acción). */
var SCREENS = [
  ['inicio', 'evaluacion.ver'], ['nueva', 'incidencia.crear'], ['seguimiento', 'incidencia.ver'],
  ['auditoria', 'auditoria.ver'], ['calendario', 'auditoria.ver'], ['evaluacion', 'evaluacion.ver'],
  ['reportes', 'reporte.ver'], ['configuracion', 'config.responsables']
];

/**
 * Quién aprueba prórrogas, valida soluciones y cierra no está fijo en el código:
 * lo define el parámetro roles_validan (Configuración → Parámetros). El administrador siempre puede.
 */
var PERMISOS_VALIDACION = { 'prorroga.aprobar': 1, 'solucion.validar': 1, 'incidencia.cerrar': 1, 'compromiso.revisar': 1 };

function hasPerm_(user, perm) {
  var r = ROLES[user.rol];
  if (!r) return false;
  if (PERMISOS_VALIDACION[perm] && user.rol !== 'adm') return paramList_('roles_validan').indexOf(user.rol) >= 0;
  return r.permisos.indexOf('*') >= 0 || r.permisos.indexOf(perm) >= 0;
}

/** Plantas visibles para el usuario: '*' = todas. */
function userPlants_(user) {
  var p = String(user.plantas || '').trim();
  if (user.rol === 'adm' || p === '*') return '*';
  return p.split(',').map(function (s) { return s.trim(); }).filter(String);
}

function canSeePlant_(user, plantaId) {
  var p = userPlants_(user);
  return p === '*' || p.indexOf(plantaId) >= 0;
}
