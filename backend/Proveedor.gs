/**
 * FoodHub — el concesionario responde cada folio desde un enlace, sin usuario ni contraseña.
 *
 * - Cada correo trae un enlace con un código aleatorio de 256 bits. En la base solo queda su huella
 *   (SHA-256 con PEPPER); el código no se guarda en ninguna hoja, ni siquiera en la cola de correos:
 *   se genera en el momento de enviar.
 * - El enlace abre solo su folio y solo permite acciones del concesionario. Se revisa en cada petición.
 * - Deja de servir si se revoca (Enfermería/Servicios mandan uno nuevo), si el folio se cancela,
 *   o N días después del cierre (parámetro enlace_dias_tras_cierre).
 * - El concesionario no puede cambiar el reporte de Enfermería ni ver notas o fotos internas.
 * - La fecha compromiso original nunca se borra: cada prórroga es un compromiso nuevo (2, 3…).
 */

var COMP = { ORI: 'Original', PEN: 'Pendiente', APR: 'Aprobada', REC: 'Rechazada', SIN: 'Sin efecto' };
var PROV_ACTOR = 'concesionario';
var PROV_RATE = 60;   // peticiones por minuto por enlace

var PARAM_DEFAULTS = {
  plazo_respuesta_horas: ['24', 'Horas que tiene el concesionario para la primera respuesta, desde que sale el aviso.'],
  enlace_dias_tras_cierre: ['30', 'Días que el enlace sigue abriendo el folio después del cierre (solo consulta).'],
  roles_validan: ['enf,ser', 'Roles que aprueban prórrogas, validan soluciones y cierran: enf, ser o ambos.'],
  correo_responder_a: ['', 'Si alguien contesta un correo de FoodTrack, la respuesta llega a este correo (por ejemplo, Servicios). Vacío: no se pueden contestar.']
};

function param_(k) {
  var rows = cachedAll_('CFG_Parametros');
  for (var i = 0; i < rows.length; i++) if (rows[i].clave === k && rows[i].activo !== 'NO') return String(rows[i].valor);
  return PARAM_DEFAULTS[k] ? PARAM_DEFAULTS[k][0] : '';
}

function paramList_(k) {
  return param_(k).split(',').map(function (x) { return x.trim(); }).filter(String);
}

// ---------------- enlaces ----------------

function issueToken_(folio) {
  var t = randomToken_();
  insert_('TRX_TokensAcceso', { token_id: uid_('TOK'), folio: folio, token_hash: hashToken_('prov|' + t), emitido: nowIso_(), vence: '', revocado: 'NO', usos: 0, ultimo_uso: '' }, 'sistema');
  return t;
}

function revokeTokens_(folio) {
  var n = 0;
  all_('TRX_TokensAcceso').forEach(function (t) {
    if (t.folio === folio && t.revocado !== 'SI') { updateQuiet_('TRX_TokensAcceso', t.token_id, { revocado: 'SI', vence: nowIso_() }); n++; }
  });
  return n;
}

function provLink_(token) {
  return String(prop_('FRONTEND_URL') || APP.FRONTEND_URL).replace(/\/?$/, '/') + 'proveedor.html#t=' + token;
}

var LINK_INVALID = 'Este enlace ya no es válido. Si necesitas responder este folio, pide un enlace nuevo a Enfermería del comedor.';

/** Valida el enlace y devuelve el folio. Se llama en cada petición del concesionario. */
function provAuth_(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new AppError('ENLACE', LINK_INVALID, 401);
  var h = hashToken_('prov|' + token);
  rateLimit_('prov|' + h, PROV_RATE, 60, 'Demasiadas solicitudes seguidas. Espera un minuto e intenta de nuevo.');
  var tk = findBy_('TRX_TokensAcceso', 'token_hash', h);
  if (!tk || tk.revocado === 'SI') throw new AppError('ENLACE', LINK_INVALID, 401);
  var inc = findBy_('TRX_Incidencias', 'folio', tk.folio);
  if (!inc || inc.estado === INC.CAN) throw new AppError('ENLACE', LINK_INVALID, 401);
  if (inc.estado === INC.CER) {
    var dias = Number(param_('enlace_dias_tras_cierre')) || 30;
    if (Date.parse(inc.cerrada) + dias * 86400e3 < Date.now()) throw new AppError('ENLACE', 'Este enlace venció porque el folio se cerró hace más de ' + dias + ' días.', 401);
  }
  updateQuiet_('TRX_TokensAcceso', tk.token_id, { usos: Number(tk.usos || 0) + 1, ultimo_uso: nowIso_() });
  return { tk: tk, inc: inc };
}

// ---------------- consulta del concesionario ----------------

function compromisos_(folio) {
  return all_('TRX_Compromisos').filter(function (c) { return c.folio === folio; }).sort(function (a, b) { return Number(a.numero) - Number(b.numero); });
}

function datosLegibles_(r) {
  var datos = parseJson_(r.datos);
  return (TIPO_CAMPOS[r.tipo_id] || []).filter(function (f) { return datos[f.k] !== undefined && datos[f.k] !== ''; }).map(function (f) {
    var v = datos[f.k];
    if (f.t === 'turno') { var t = catRow_('CAT_TurnosConcesionario', 'turno_conc_id', v); v = t ? t.inicio + '–' + t.fin + ' · ' + t.dias : v; }
    if (f.t === 'puesto') { var pu = catRow_('CAT_Puestos', 'puesto_id', v); v = pu ? pu.nombre : v; }
    if (f.k === 'minutos_retraso') v = v + ' min';
    return [f.l, String(v)];
  });
}

function provAllowed_(inc) {
  var pend = compromisos_(inc.folio).some(function (c) { return c.estado === COMP.PEN; });
  var open = isOpen_(inc);
  return {
    responder: inc.estado === INC.REG,
    comentar: open,
    prorroga: inc.estado === INC.RES && !pend,
    solucion: inc.estado === INC.RES,
    evidencia: open
  };
}

function apiProvGet_(p) {
  var a = provAuth_(p.token), r = a.inc;
  var planta = catRow_('CAT_Plantas', 'planta_id', r.planta_id) || {};
  var srv = catRow_('CAT_Servicios', 'servicio_id', r.servicio_id) || {};
  var tipo = catRow_('CAT_TiposIncidencia', 'tipo_id', r.tipo_id) || {};
  var cat = catRow_('CAT_Categorias', 'categoria_id', r.categoria_id) || {};
  var flags = incFlags_(r, {});
  logEvent_(PROV_ACTOR, 'concesionario.ver', 'incidencia', r.folio, null, { token_id: a.tk.token_id });
  return {
    folio: r.folio, planta: planta.nombre || r.planta_id, servicio: srv.servicio ? srv.servicio + ' · ' + srv.inicio + '–' + srv.fin : '',
    tipo: tipo.nombre || r.tipo_id, tipo_id: r.tipo_id, categoria: cat.nombre || '', critica: r.critica === 'SI',
    detectada: r.detectada, dia_operativo: r.dia_operativo, descripcion: r.descripcion, datos: datosLegibles_(r),
    comensales_afectados: r.comensales_afectados, estado: r.estado, cerrada: r.cerrada,
    limite_respuesta: flags.limite_respuesta, primera_respuesta: r.primera_respuesta, fecha_compromiso: r.fecha_compromiso,
    compromisos: compromisos_(r.folio).map(function (c) {
      return { numero: Number(c.numero), fecha: c.fecha_compromiso, estado: c.estado, solicitado: c.solicitado, motivo: c.motivo, resuelto_en: c.resuelto_en, nota: c.nota_resolucion };
    }),
    respuestas: all_('TRX_RespuestasProveedor').filter(function (x) { return x.folio === r.folio; }).map(function (x) {
      return { fecha: x.fecha, tipo: x.tipo, autor: x.autor === PROV_ACTOR ? 'Concesionario' : 'Teleflex', causa: x.causa, accion: x.accion,
        responsable: x.responsable, texto: x.texto, datos: parseJson_(x.datos) };
    }),
    evidencias: all_('TRX_Evidencias').filter(function (e) {
      return e.entidad === 'incidencia' && e.entidad_id === r.folio && e.visible_proveedor === 'SI' && e.retirada !== 'SI';
    }).map(function (e) {
      return { evidencia_id: e.evidencia_id, nombre: e.nombre, tipo: e.tipo, subida: e.creado_en, propia: e.creado_por === PROV_ACTOR,
        subida_por: e.creado_por === PROV_ACTOR ? 'Concesionario' : 'Teleflex' };
    }),
    motivos_ausencia: r.tipo_id === 'TIP-07' ? MOTIVOS_AUSENCIA : null,
    motivo_ausencia_reportado: r.tipo_id === 'TIP-07' ? (parseJson_(r.datos).motivo_ausencia || '') : '',
    puede: provAllowed_(r)
  };   // no se expone quién registró ni quién validó (solo "Teleflex")
}

function apiProvEvidGet_(p) {
  var a = provAuth_(p.token);
  var e = findBy_('TRX_Evidencias', 'evidencia_id', String(p.evidencia_id || ''));
  if (!e || e.entidad !== 'incidencia' || e.entidad_id !== a.inc.folio || e.visible_proveedor !== 'SI' || e.retirada === 'SI') {
    throw new AppError('NOT_FOUND', 'No se encontró el archivo.', 404);
  }
  var blob = DriveApp.getFileById(e.archivo_id).getBlob();
  return { evidencia_id: e.evidencia_id, nombre: e.nombre, tipo: e.tipo, data: Utilities.base64Encode(blob.getBytes()) };
}

// ---------------- acciones del concesionario ----------------

function cleanDate_(v, label) {
  var s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || addDays_(s, 0) !== s) throw new AppError('VALIDATION', 'Indica ' + label + ' (día, mes y año).');
  var hoy = nowIso_().slice(0, 10);
  if (s < hoy) throw new AppError('VALIDATION', 'La ' + label + ' no puede ser anterior a hoy.');
  if (s > addDays_(hoy, 365)) throw new AppError('VALIDATION', 'La ' + label + ' no puede pasar de un año.');
  return s;
}

function provReply_(folio, tipo, fields) {
  var o = { respuesta_id: uid_('RSP'), folio: folio, fecha: nowIso_(), tipo: tipo, causa: '', accion: '', responsable: '', texto: '', autor: PROV_ACTOR, datos: '' };
  Object.keys(fields).forEach(function (k) { o[k] = fields[k]; });
  if (typeof o.datos === 'object') o.datos = JSON.stringify(o.datos);
  insert_('TRX_RespuestasProveedor', o, o.autor);
}

function apiProvAction_(p, req) {
  var a = provAuth_(p.token);    // fuera del bloqueo: valida el enlace y el límite de peticiones
  return idempotent_(String(req.requestId || ''), 'prov.action', { usuario_id: PROV_ACTOR }, function () {
    var r = findBy_('TRX_Incidencias', 'folio', a.inc.folio);
    var can = provAllowed_(r);
    var accion = String(p.accion || '');
    if (!can.hasOwnProperty(accion) || accion === 'evidencia') throw new AppError('BAD_REQUEST', 'Acción desconocida.');
    if (!can[accion]) {
      if (accion === 'prorroga' && r.estado === INC.RES) throw new AppError('VALIDATION', 'Ya hay una prórroga esperando respuesta.');
      throw new AppError('VALIDATION', 'El folio está ' + r.estado.toLowerCase() + '; ya no admite esa acción.');
    }
    var now = nowIso_();
    var texto = cleanText_(p.texto, INC_TEXT_MAX);

    if (accion === 'responder') {
      var causa = cleanText_(p.causa, INC_TEXT_MAX), acc = cleanText_(p.accion_correctiva, INC_TEXT_MAX), resp = cleanText_(p.responsable, 120);
      if (!causa) throw new AppError('VALIDATION', 'Escribe la causa.');
      if (!acc) throw new AppError('VALIDATION', 'Escribe la acción correctiva.');
      if (!resp) throw new AppError('VALIDATION', 'Indica el puesto responsable.');
      var fecha = cleanDate_(p.fecha_compromiso, 'fecha compromiso');
      var datos = {};
      if (r.tipo_id === 'TIP-07') {
        if (MOTIVOS_AUSENCIA.indexOf(p.motivo_ausencia) < 0) throw new AppError('VALIDATION', 'Elige el motivo de la ausencia.');
        datos.motivo_ausencia = p.motivo_ausencia;
      }
      provReply_(r.folio, 'respuesta', { causa: causa, accion: acc, responsable: resp, texto: texto, datos: datos });
      insert_('TRX_Compromisos', { compromiso_id: uid_('CMP'), folio: r.folio, numero: 1, fecha_compromiso: fecha, estado: COMP.ORI, solicitado: now, motivo: '' }, PROV_ACTOR);
      update_('TRX_Incidencias', r.folio, { estado: INC.RES, primera_respuesta: now, fecha_compromiso: fecha }, PROV_ACTOR);
      history_(r.folio, PROV_ACTOR, 'respuesta', 'estado', r.estado, INC.RES);
      history_(r.folio, PROV_ACTOR, 'compromiso', 'fecha_compromiso', '', fecha);
      enqueue_('respuesta_coordinador', r.folio);
    }

    if (accion === 'comentar') {
      if (!texto) throw new AppError('VALIDATION', 'Escribe el comentario.');
      provReply_(r.folio, 'comentario', { texto: texto });
      history_(r.folio, PROV_ACTOR, 'comentario', '', '', texto);
    }

    if (accion === 'prorroga') {
      var nueva = cleanDate_(p.fecha, 'nueva fecha');
      if (nueva <= r.fecha_compromiso) throw new AppError('VALIDATION', 'La nueva fecha debe ser posterior a la fecha vigente (' + r.fecha_compromiso + ').');
      if (!texto) throw new AppError('VALIDATION', 'Explica por qué necesitas más tiempo.');
      var n = compromisos_(r.folio).length + 1;
      insert_('TRX_Compromisos', { compromiso_id: uid_('CMP'), folio: r.folio, numero: n, fecha_compromiso: nueva, estado: COMP.PEN, solicitado: now, motivo: texto }, PROV_ACTOR);
      history_(r.folio, PROV_ACTOR, 'prorroga.solicitud', 'fecha_compromiso', r.fecha_compromiso, nueva);
    }

    if (accion === 'solucion') {
      if (!texto) throw new AppError('VALIDATION', 'Describe qué se hizo para resolverlo.');
      provReply_(r.folio, 'solucion', { texto: texto });
      compromisos_(r.folio).forEach(function (c) {   // una prórroga pendiente ya no hace falta
        if (c.estado === COMP.PEN) update_('TRX_Compromisos', c.compromiso_id, { estado: COMP.SIN, resuelto_en: now, nota_resolucion: 'Se reportó la solución antes de resolverla.' }, PROV_ACTOR);
      });
      update_('TRX_Incidencias', r.folio, { estado: INC.SOL, solucion_reportada: now }, PROV_ACTOR);
      history_(r.folio, PROV_ACTOR, 'solucion', 'estado', r.estado, INC.SOL);
    }

    logEvent_(PROV_ACTOR, 'concesionario.' + accion, 'incidencia', r.folio, null, { token_id: a.tk.token_id });
    var after = findBy_('TRX_Incidencias', 'folio', r.folio);
    return { folio: r.folio, estado: after.estado };
  });
}

function apiProvEvidAdd_(p, req) {
  var a = provAuth_(p.token);
  return idempotent_(String(req.requestId || ''), 'prov.evidence.add', { usuario_id: PROV_ACTOR }, function () {
    var inc = findBy_('TRX_Incidencias', 'folio', a.inc.folio);
    if (!provAllowed_(inc).evidencia) throw new AppError('VALIDATION', 'El folio ya no admite archivos.');
    return saveEvidence_(inc, p, PROV_ACTOR, false);
  });
}

// ---------------- resoluciones internas (Enfermería / Servicios) ----------------

/** Aprobar o rechazar la prórroga pendiente. La fecha original no se toca. */
function resolveExtension_(user, r, p, texto) {
  var c = compromisos_(r.folio).filter(function (x) { return x.estado === COMP.PEN; })[0];
  var ok = p.decision === 'aprobar';
  if (!ok && p.decision !== 'rechazar') throw new AppError('VALIDATION', 'Elige aprobar o rechazar.');
  if (!ok && !texto) throw new AppError('VALIDATION', 'Escribe el motivo del rechazo; el concesionario lo verá.');
  var now = nowIso_();
  update_('TRX_Compromisos', c.compromiso_id, { estado: ok ? COMP.APR : COMP.REC, resuelto_por: user.correo, resuelto_en: now, nota_resolucion: texto }, user.correo);
  var res = ok
    ? update_('TRX_Incidencias', r.folio, { fecha_compromiso: c.fecha_compromiso }, user.correo, p.version)
    : update_('TRX_Incidencias', r.folio, {}, user.correo, p.version);
  history_(r.folio, user.correo, ok ? 'prorroga.aprobada' : 'prorroga.rechazada', 'fecha_compromiso', r.fecha_compromiso, ok ? c.fecha_compromiso : r.fecha_compromiso);
  if (texto) history_(r.folio, user.correo, 'nota', '', '', texto);
  enqueue_('prorroga_resultado', r.folio, { aprobada: ok, fecha: c.fecha_compromiso });
  return res;
}

/** Aceptar la solución (cierra) o regresarla al concesionario con motivo. */
function validateSolution_(user, r, p, texto) {
  var ok = p.decision === 'aceptar';
  if (!ok && p.decision !== 'rechazar') throw new AppError('VALIDATION', 'Elige aceptar o rechazar la solución.');
  if (!ok && !texto) throw new AppError('VALIDATION', 'Escribe por qué no se acepta; el concesionario lo verá.');
  var now = nowIso_();
  var res = ok
    ? update_('TRX_Incidencias', r.folio, { estado: INC.CER, solucion_verificada: now, cerrada: now, cerrada_por: user.correo, nota_cierre: texto || 'Solución validada.' }, user.correo, p.version)
    : update_('TRX_Incidencias', r.folio, { estado: INC.RES }, user.correo, p.version);
  provReply_(r.folio, 'validacion', { autor: user.correo, texto: texto, datos: { resultado: ok ? 'aceptada' : 'rechazada' } });
  history_(r.folio, user.correo, ok ? 'solucion.aceptada' : 'solucion.rechazada', 'estado', r.estado, res.after.estado);
  if (texto) history_(r.folio, user.correo, 'nota', '', '', texto);
  if (ok) closeEvents_(r.folio, now, user.correo);
  enqueue_('validacion_resultado', r.folio, { aceptada: ok });
  return res;
}
