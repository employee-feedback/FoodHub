/**
 * FoodHub — correos: cola, recordatorios y resumen diario.
 *
 * - Las acciones solo dejan un aviso en SYS_Notificaciones; procesarCola() (cada 15 min) los envía.
 *   Así un fallo de Gmail no pierde avisos: se reintenta, y si se acaba la cuota diaria se envían
 *   al día siguiente. Los destinatarios se toman de Configuración → Contactos al momento de enviar.
 * - El enlace del concesionario se genera al enviar: nunca se guarda en ninguna hoja.
 * - Los correos al concesionario no llevan descripción ni fotos: folio, tipo, planta y enlace.
 * - El coordinador del concesionario recibe copia del aviso inicial (pedido 10 dic 2026), copia del
 *   recordatorio por falta de respuesta y un aviso cuando el supervisor responde.
 * - resumenDiario() (8:00, lunes a viernes) avisa a Enfermería y Servicios qué folios esperan algo de ellos.
 */

var NOTIF = { PEN: 'Pendiente', ENV: 'Enviada', ERR: 'Error', OMI: 'Omitida' };
var NOTIF_MAX_INTENTOS = 5;
var NOTIF_POR_CORRIDA = 40;

/** to/cc: quién recibe. abierto: solo si el folio sigue abierto. */
var PLANTILLAS = {
  nuevo:                 { to: 'prov', cc: 'coord', abierto: true },
  recordatorio_respuesta:{ to: 'prov', cc: 'coord', abierto: true },
  recordatorio_compromiso:{ to: 'prov', abierto: true },
  respuesta_coordinador: { to: 'coord', abierto: true },
  prorroga_resultado:    { to: 'prov', abierto: true },
  validacion_resultado:  { to: 'prov' },
  cerrada:               { to: 'prov' },
  enlace_nuevo:          { to: 'prov', abierto: true },
  // Folio registrado en la planta equivocada: aviso sin enlace al supervisor que lo recibió por error.
  anulada:               { to: 'prov', cc: 'coord', cancelada: true, sinEnlace: true }
};

function enqueue_(plantilla, folio, datos) {
  insert_('SYS_Notificaciones', {
    notificacion_id: uid_('NOT'), clave: plantilla + '|' + folio, plantilla: plantilla, destinatarios: '', entidad: 'incidencia',
    entidad_id: folio, programada: nowIso_(), enviada: '', estado: NOTIF.PEN, error: '', intentos: 0, datos: JSON.stringify(datos || {})
  }, 'sistema');
}

function contacts_(tipo, plantaId) {
  return cachedAll_('CFG_Contactos', 60).filter(function (c) {
    return c.activo !== 'NO' && c.tipo === tipo && (!plantaId || c.planta_id === '*' || c.planta_id === plantaId);
  }).map(function (c) { return String(c.correo).toLowerCase(); });
}

function recipients_(plantilla, plantaId) {
  var t = PLANTILLAS[plantilla];
  var pick = function (who) { return who === 'prov' ? contacts_('concesionario', plantaId) : who === 'coord' ? contacts_('coordinador', plantaId) : []; };
  var to = pick(t.to), cc = t.cc ? pick(t.cc).filter(function (x) { return to.indexOf(x) < 0; }) : [];
  return { to: to, cc: cc };
}

// ---------------- textos ----------------

function fmtLocal_(iso) {
  if (!iso) return '';
  var p = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!p) return iso;
  return p[3] + '/' + p[2] + '/' + p[1] + (p[4] ? ' ' + p[4] + ':' + p[5] : '');
}

function mailFor_(plantilla, inc, datos, link) {
  var planta = (catRow_('CAT_Plantas', 'planta_id', inc.planta_id) || {}).nombre || inc.planta_id;
  var tipo = (catRow_('CAT_TiposIncidencia', 'tipo_id', inc.tipo_id) || {}).nombre || inc.tipo_id;
  var limite = incFlags_(inc, {}).limite_respuesta;
  var head = 'Folio ' + inc.folio + ' · ' + tipo + ' · Comedor ' + planta;
  var lines, subject;
  switch (plantilla) {
    case 'nuevo':
      subject = 'Nueva incidencia ' + inc.folio + ' · ' + planta;
      lines = ['Se registró una incidencia en el comedor de ' + planta + '.', 'Tipo: ' + tipo + '. Detectada: ' + fmtLocal_(inc.detectada) + '.',
        'Por favor responde con la causa, la acción correctiva y la fecha compromiso' + (limite ? ' a más tardar el ' + fmtLocal_(limite) : '') + '.'];
      break;
    case 'recordatorio_respuesta':
      subject = 'Recordatorio: ' + inc.folio + ' sigue sin respuesta';
      lines = ['El folio ' + inc.folio + ' (' + tipo + ', comedor ' + planta + ') sigue sin respuesta.', limite ? 'El plazo venció el ' + fmtLocal_(limite) + '.' : ''];
      break;
    case 'recordatorio_compromiso':
      subject = 'Mañana vence el compromiso del folio ' + inc.folio;
      lines = ['La fecha compromiso del folio ' + inc.folio + ' es el ' + fmtLocal_(inc.fecha_compromiso) + '.',
        'Cuando esté resuelto, repórtalo en el enlace. Si necesitas más tiempo, ahí mismo puedes pedir una prórroga.'];
      break;
    case 'respuesta_coordinador':
      subject = 'Respuesta registrada: ' + inc.folio + ' · ' + planta;
      lines = ['El comedor de ' + planta + ' respondió el folio ' + inc.folio + ' (' + tipo + ').', 'Fecha compromiso: ' + fmtLocal_(inc.fecha_compromiso) + '.',
        'En el enlace puedes ver la incidencia y la respuesta completas.'];
      break;
    case 'prorroga_resultado':
      subject = 'Prórroga ' + (datos.aprobada ? 'aprobada' : 'no aprobada') + ': ' + inc.folio;
      lines = datos.aprobada
        ? ['Se aprobó la prórroga del folio ' + inc.folio + '. La nueva fecha compromiso es el ' + fmtLocal_(datos.fecha) + '.']
        : ['No se aprobó la prórroga del folio ' + inc.folio + '. Sigue vigente la fecha del ' + fmtLocal_(inc.fecha_compromiso) + '.', 'El motivo está en el enlace.'];
      break;
    case 'validacion_resultado':
      subject = (datos.aceptada ? 'Folio cerrado: ' : 'Solución no aceptada: ') + inc.folio;
      lines = datos.aceptada
        ? ['Se validó la solución del folio ' + inc.folio + ' y quedó cerrado. Gracias.']
        : ['La solución reportada para el folio ' + inc.folio + ' no fue aceptada. El motivo está en el enlace.'];
      break;
    case 'cerrada':
      subject = 'Folio cerrado: ' + inc.folio;
      lines = ['El folio ' + inc.folio + ' (' + tipo + ', comedor ' + planta + ') quedó cerrado.'];
      break;
    case 'anulada':
      subject = 'Folio ' + inc.folio + ' registrado por error · ' + planta;
      lines = ['El folio ' + inc.folio + ' se registró por error en el comedor de ' + planta + '.',
        'Se corrigió la planta' + (datos.folio_nuevo ? ' y ahora es el folio ' + datos.folio_nuevo : '') + '. Este comedor no necesita atenderlo y el enlace anterior ya no funciona.',
        'Disculpa la molestia.'];
      break;
    case 'enlace_nuevo':
      subject = 'Nuevo enlace del folio ' + inc.folio;
      lines = ['Este es el nuevo enlace del folio ' + inc.folio + ' (' + tipo + ', comedor ' + planta + ').', 'Los enlaces anteriores ya no funcionan.'];
      break;
  }
  lines = lines.filter(String);
  var foot = 'Este enlace es solo para este folio. No lo reenvíes fuera del equipo del comedor.';
  var text = head + '\n\n' + lines.join('\n') + (link ? '\n\nAbrir el folio: ' + link + '\n\n' + foot : '');
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933;max-width:560px">' +
    '<p style="color:#52667D;font-size:12px;margin:0 0 12px">' + escHtml_(head) + '</p>' +
    lines.map(function (l) { return '<p style="margin:0 0 10px">' + escHtml_(l) + '</p>'; }).join('') +
    (link ? '<p style="margin:20px 0"><a href="' + escHtml_(link) + '" style="background:#087F8C;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir el folio</a></p>' +
      '<p style="color:#52667D;font-size:12px">' + escHtml_(foot) + '</p>' : '') + '</div>';
  return { subject: 'FoodTrack · ' + subject, text: text, html: html };
}

// ---------------- cola ----------------

/** Busca folios que necesitan recordatorio y los deja en la cola. Solo folios que ya recibieron aviso. */
function scheduleReminders_() {
  var plazo = Number(param_('plazo_respuesta_horas')) || 24;
  var manana = addDays_(nowIso_().slice(0, 10), 1);
  withLock_(function () {
    all_('TRX_Incidencias').forEach(function (r) {
      if (!r.notificada) return;
      if (r.estado === INC.REG && !r.recordatorio_respuesta && Date.now() > Date.parse(r.notificada) + plazo * 3600e3) {
        enqueue_('recordatorio_respuesta', r.folio);
        updateQuiet_('TRX_Incidencias', r.folio, { recordatorio_respuesta: nowIso_() });
      }
      if (r.estado === INC.RES && r.fecha_compromiso === manana && r.recordatorio_compromiso !== r.fecha_compromiso) {
        // Si la fecha se fijó hoy mismo (respuesta o prórroga de hoy), no se recuerda: el comedor acaba de escribirla.
        if (!compromiseSetToday_(r)) enqueue_('recordatorio_compromiso', r.folio);
        updateQuiet_('TRX_Incidencias', r.folio, { recordatorio_compromiso: r.fecha_compromiso });
      }
    });
    scheduleAuditReminders_();
  });
}

/** true si la fecha compromiso vigente del folio se registró o aprobó hoy. */
function compromiseSetToday_(r) {
  var hoy = nowIso_().slice(0, 10);
  return compromisos_(r.folio).some(function (c) {
    if (c.fecha_compromiso !== r.fecha_compromiso) return false;
    var cuando = c.estado === COMP.APR ? c.resuelto_en : c.estado === COMP.ORI ? c.solicitado : '';
    return String(cuando).slice(0, 10) === hoy;
  });
}

/** Tarea programada (cada 15 min). También se puede ejecutar a mano desde el editor. */
function procesarCola() {
  var cache = CacheService.getScriptCache();
  if (cache.get('cola:corriendo')) return { omitida: true };
  cache.put('cola:corriendo', '1', 600);
  try {
    scheduleReminders_();
    try { evaAutoClose_(); } catch (e) { console.error(e); }   // congela el mes anterior el día 5 (una vez al día)
    return sendQueue_();
  } finally {
    cache.remove('cola:corriendo');
  }
}

function sendQueue_() {
  var now = nowIso_();
  var out = { enviadas: 0, pendientes: 0, errores: 0, sin_cuota: false };
  var rows = all_('SYS_Notificaciones').filter(function (n) { return n.estado === NOTIF.PEN && n.programada <= now; })
    .sort(function (a, b) { return a.programada < b.programada ? -1 : 1; }).slice(0, NOTIF_POR_CORRIDA);
  for (var i = 0; i < rows.length; i++) {
    var n = rows[i], tpl = PLANTILLAS[n.plantilla];
    if (n.entidad === 'auditoria') {
      var ra = sendAuditNotice_(n);
      if (ra === 'sin_cuota') { out.sin_cuota = true; out.pendientes += rows.length - i; break; }
      if (ra === 'enviada') out.enviadas++; else if (ra === 'pendiente') out.pendientes++; else if (ra === 'error') out.errores++;
      continue;
    }
    var inc = findBy_('TRX_Incidencias', 'folio', n.entidad_id);
    if (!tpl || !inc || (inc.estado === INC.CAN && !tpl.cancelada) || (tpl.abierto && !isOpen_(inc))) {
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { estado: NOTIF.OMI, error: 'El folio ya no requiere este aviso.' });
      continue;
    }
    var rc = recipients_(n.plantilla, inc.planta_id);
    if (!rc.to.length) {
      var falta = tpl.to === 'coord' ? 'del coordinador del concesionario' : 'del concesionario de esa planta';
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { error: 'Falta el correo ' + falta + ' en Configuración → Contactos.' });
      out.pendientes++;
      continue;
    }
    var need = rc.to.length + rc.cc.length;
    if (!mailCanSend_(need)) { out.sin_cuota = true; out.pendientes += rows.length - i; break; }
    var token = tpl.sinEnlace ? '' : withLock_(function () { return issueToken_(inc.folio); });
    var m = mailFor_(n.plantilla, inc, parseJson_(n.datos), token ? provLink_(token) : '');
    try {
      sendMail_({ to: rc.to, cc: rc.cc, subject: m.subject, text: m.text, html: m.html, modulo: 'incidencia', entidad_id: inc.folio, plantilla: n.plantilla, clave: n.notificacion_id });
    } catch (e) {
      if (token) withLock_(function () { updateQuiet_('TRX_TokensAcceso', findBy_('TRX_TokensAcceso', 'token_hash', hashToken_('prov|' + token)).token_id, { revocado: 'SI' }); });
      var k = Number(n.intentos || 0) + 1;
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { intentos: k, error: String(e && e.message || e).slice(0, 300), estado: k >= NOTIF_MAX_INTENTOS ? NOTIF.ERR : NOTIF.PEN });
      out.errores++;
      continue;
    }
    var dest = rc.to.concat(rc.cc).join(', ');
    withLock_(function () {
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { estado: NOTIF.ENV, enviada: nowIso_(), destinatarios: dest, error: '', intentos: Number(n.intentos || 0) + 1 });
      if (n.plantilla === 'nuevo' || (n.plantilla === 'enlace_nuevo' && !inc.notificada)) updateQuiet_('TRX_Incidencias', inc.folio, { notificada: nowIso_() });
      history_(inc.folio, 'sistema', 'aviso', n.plantilla, '', dest);
    });
    out.enviadas++;
  }
  return out;
}

// ---------------- resumen diario ----------------

/** Quién recibe el resumen y de qué plantas: contactos de Servicios y usuarios que validan, por su planta base. */
function summaryRecipients_() {
  var all = cachedAll_('CAT_Plantas').map(function (p) { return p.planta_id; });
  var m = {};
  var add = function (correo, plantas) {
    correo = String(correo).toLowerCase();
    m[correo] = m[correo] || {};
    plantas.forEach(function (p) { m[correo][p] = 1; });
  };
  cachedAll_('CFG_Contactos', 60).forEach(function (c) {
    if (c.activo !== 'NO' && c.tipo === 'servicios') add(c.correo, c.planta_id === '*' ? all : [c.planta_id]);
  });
  var roles = paramList_('roles_validan');
  cachedAll_('SYS_Usuarios', APP.CACHE_USERS_SEC).forEach(function (u) {
    if (u.activo === 'SI' && u.planta_base && roles.indexOf(u.rol) >= 0) add(u.correo, [u.planta_base]);
  });
  return m;
}

function resumenDiario() {
  var hoy = nowIso_().slice(0, 10);
  var dow = dow_(hoy);
  if (dow === 0 || dow === 6) return { omitido: 'fin de semana' };
  var pend = pendingExtensions_();
  var porPlanta = {};
  all_('TRX_Incidencias').forEach(function (r) {
    if (!isOpen_(r)) return;
    var f = incFlags_(r, pend);
    var b = porPlanta[r.planta_id] = porPlanta[r.planta_id] || { prorroga: [], validar: [], vencida: [], sin_respuesta: [] };
    ['prorroga', 'validar', 'vencida'].forEach(function (k) { if (f[k]) b[k].push(r); });
    if (f.sin_respuesta && r.estado === INC.REG) b.sin_respuesta.push(r);
  });
  var titles = { prorroga: 'Prórrogas por aprobar', validar: 'Soluciones por validar', vencida: 'Compromisos vencidos', sin_respuesta: 'Sin respuesta del concesionario en el plazo' };
  var base = String(prop_('FRONTEND_URL') || APP.FRONTEND_URL).replace(/\/?$/, '/');
  var who = summaryRecipients_();
  var sinAuditoria = plantsWithoutAudit_();
  var out = { enviados: 0, sin_cuota: false };
  Object.keys(who).forEach(function (correo) {
    if (out.sin_cuota) return;
    var plantas = Object.keys(who[correo]).sort();
    var sections = [];
    Object.keys(titles).forEach(function (k) {
      var items = [];
      plantas.forEach(function (p) { (porPlanta[p] ? porPlanta[p][k] : []).forEach(function (r) { items.push(r); }); });
      if (items.length) sections.push({ t: titles[k], items: items });
    });
    var sinAud = plantas.filter(function (p) { return sinAuditoria.indexOf(p) >= 0; });
    if (sinAud.length) sections.push({ t: 'Plantas sin auditoría programada este mes', plantas: sinAud });
    if (!sections.length) return;
    if (!mailCanSend_(1)) { out.sin_cuota = true; return; }
    var name = function (r) { return (catRow_('CAT_Plantas', 'planta_id', r.planta_id) || {}).nombre + ' · ' + ((catRow_('CAT_TiposIncidencia', 'tipo_id', r.tipo_id) || {}).nombre || r.tipo_id); };
    var plantName = function (p) { return (catRow_('CAT_Plantas', 'planta_id', p) || {}).nombre || p; };
    var text = sections.map(function (s) {
      if (s.plantas) return s.t + '\n' + s.plantas.map(function (p) { return '- ' + plantName(p) + ' · ' + base + '#calendario'; }).join('\n');
      return s.t + ' (' + s.items.length + ')\n' + s.items.map(function (r) { return '- ' + r.folio + ' · ' + name(r) + ' · ' + base + '#seguimiento/' + r.folio; }).join('\n');
    }).join('\n\n');
    var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933;max-width:600px"><p>Pendientes de hoy:</p>' + sections.map(function (s) {
      if (s.plantas) return '<h3 style="font-size:15px;color:#102A43;margin:18px 0 6px">' + escHtml_(s.t) + '</h3><ul style="padding-left:18px;margin:0">' +
        s.plantas.map(function (p) { return '<li><a href="' + escHtml_(base + '#calendario') + '">' + escHtml_(plantName(p)) + '</a></li>'; }).join('') + '</ul>';
      return '<h3 style="font-size:15px;color:#102A43;margin:18px 0 6px">' + escHtml_(s.t) + ' (' + s.items.length + ')</h3><ul style="padding-left:18px;margin:0">' +
        s.items.map(function (r) { return '<li><a href="' + escHtml_(base + '#seguimiento/' + r.folio) + '">' + escHtml_(r.folio) + '</a> · ' + escHtml_(name(r)) + '</li>'; }).join('') + '</ul>';
    }).join('') + '<p style="color:#52667D;font-size:12px;margin-top:20px">Para entrar se te pedirá tu código de acceso como siempre.</p></div>';
    var total = sections.reduce(function (s, x) { return s + (x.items ? x.items.length : 0); }, 0);
    var asunto = total ? total + (total === 1 ? ' folio pendiente' : ' folios pendientes') : 'auditoría por programar';
    try {
      sendMail_({ to: correo, subject: 'FoodTrack · Resumen del día: ' + asunto, text: 'Pendientes de hoy:\n\n' + text, html: html, modulo: 'resumen', entidad_id: hoy, plantilla: 'resumen', clave: 'resumen|' + hoy + '|' + correo });
      withLock_(function () {
        insert_('SYS_Notificaciones', { notificacion_id: uid_('NOT'), clave: 'resumen|' + hoy, plantilla: 'resumen', destinatarios: correo, entidad: 'resumen', entidad_id: hoy,
          programada: nowIso_(), enviada: nowIso_(), estado: NOTIF.ENV, error: '', intentos: 1, datos: JSON.stringify({ folios: total }) }, 'sistema');
      });
      out.enviados++;
    } catch (e) {
      console.error('Resumen a ' + correo + ': ' + (e && e.message));
    }
  });
  return out;
}

// ---------------- tareas programadas ----------------

/** Crea las tareas programadas si faltan. Lo llama setup(). */
function installTriggers_(report) {
  var have = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  if (have.indexOf('procesarCola') < 0) {
    ScriptApp.newTrigger('procesarCola').timeBased().everyMinutes(APP.COLA_MINUTOS).create();
    report.push('Tarea creada: cola de correos cada ' + APP.COLA_MINUTOS + ' min');
  }
  if (have.indexOf('resumenDiario') < 0) {
    ScriptApp.newTrigger('resumenDiario').timeBased().atHour(APP.RESUMEN_HORA).everyDays(1).inTimezone(APP.TZ).create();
    report.push('Tarea creada: resumen diario a las ' + APP.RESUMEN_HORA + ':00');
  }
  if (have.indexOf('sincronizarEncuesta') < 0) {
    ScriptApp.newTrigger('sincronizarEncuesta').timeBased().everyHours(1).create();
    report.push('Tarea creada: lectura de la encuesta cada hora');
  }
}

// ---------------- Configuración: contactos, parámetros y estado de correos ----------------

var CONTACT_TYPES = { concesionario: 1, coordinador: 1, servicios: 1 };

function apiContactsList_() {
  return all_('CFG_Contactos').map(function (c) { return { contacto_id: c.contacto_id, tipo: c.tipo, planta_id: c.planta_id, correo: c.correo, nombre: c.nombre, activo: c.activo, version: Number(c.version) }; });
}

function apiContactsSave_(admin, p) {
  var correo = String(p.correo || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(correo)) throw new AppError('VALIDATION', 'Escribe un correo válido.');
  if (!CONTACT_TYPES[p.tipo]) throw new AppError('VALIDATION', 'Elige el tipo de contacto.');
  var planta = String(p.planta_id || '');
  if (planta !== '*' && !catRow_('CAT_Plantas', 'planta_id', planta)) throw new AppError('VALIDATION', 'Elige la planta o "Todas".');
  var rec = { tipo: p.tipo, planta_id: planta, correo: correo, nombre: cleanText_(p.nombre, 120), activo: p.activo === 'NO' ? 'NO' : 'SI' };
  var dup = all_('CFG_Contactos').filter(function (c) { return c.correo === correo && c.tipo === rec.tipo && c.planta_id === planta && c.contacto_id !== p.contacto_id; });
  if (dup.length) throw new AppError('VALIDATION', 'Ese contacto ya está registrado.');
  if (p.contacto_id) {
    var res = update_('CFG_Contactos', p.contacto_id, rec, admin.correo, p.version);
    logEvent_(admin.correo, 'contacto.actualizar', 'contacto', p.contacto_id, res.before, rec);
    return { contacto_id: p.contacto_id };
  }
  rec.contacto_id = uid_('CON');
  insert_('CFG_Contactos', rec, admin.correo);
  logEvent_(admin.correo, 'contacto.crear', 'contacto', rec.contacto_id, null, rec);
  return { contacto_id: rec.contacto_id };
}

function apiParamsList_() {
  return Object.keys(PARAM_DEFAULTS).map(function (k) { return { clave: k, valor: param_(k), descripcion: PARAM_DEFAULTS[k][1] }; });
}

function apiParamsSave_(admin, p) {
  var k = String(p.clave || ''), v = String(p.valor == null ? '' : p.valor).trim();
  if (!PARAM_DEFAULTS[k]) throw new AppError('VALIDATION', 'Parámetro desconocido.');
  if (k === 'roles_validan') {
    var roles = v.split(',').map(function (x) { return x.trim(); }).filter(String);
    if (!roles.length || roles.some(function (x) { return x !== 'enf' && x !== 'ser'; })) throw new AppError('VALIDATION', 'Elige Enfermería, Servicios o ambos.');
    v = roles.join(',');
  } else if (k === 'correo_responder_a') {
    v = v.toLowerCase();
    if (v && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v)) throw new AppError('VALIDATION', 'Escribe un correo válido o déjalo vacío.');
  } else {
    var n = Number(v);
    if (!/^\d+$/.test(v) || n < 1 || n > 365 * 24) throw new AppError('VALIDATION', 'Escribe un número entero mayor que cero.');
  }
  var cur = findBy_('CFG_Parametros', 'clave', k);
  if (cur) update_('CFG_Parametros', k, { valor: v }, admin.correo);
  else insert_('CFG_Parametros', { clave: k, valor: v, descripcion: PARAM_DEFAULTS[k][1] }, admin.correo);
  logEvent_(admin.correo, 'parametro.actualizar', 'parametro', k, { valor: cur ? cur.valor : PARAM_DEFAULTS[k][0] }, { valor: v });
  return { clave: k, valor: v };
}

function apiNotifList_() {
  var rows = all_('SYS_Notificaciones').slice(-150).reverse().map(function (n) {
    return { fecha: n.enviada || n.programada, plantilla: n.plantilla, folio: n.entidad_id, estado: n.estado, destinatarios: n.destinatarios, error: n.error };
  });
  return { cuota: resendLeft_() + MailApp.getRemainingDailyQuota(), rows: rows };
}
