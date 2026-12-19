/**
 * FoodHub — lectura de la encuesta de satisfacción.
 *
 * La encuesta vive en otra cuenta y se comparte como Lector con la cuenta de FoodHub.
 * Reglas aprobadas: solo lectura (nunca se escribe en la hoja original), carga incremental sin duplicados,
 * ID interno persistente (huella SHA-256 de las columnas A–F + número de ocurrencia), se conserva el histórico,
 * se muestra la última sincronización exitosa, ante un error se conservan los datos y se avisa al administrador,
 * y se detecta si cambian las columnas.
 *
 * El ID de la hoja y la pestaña se capturan en Configuración → Encuesta (no van en el código: el repositorio es público).
 */

var ENC_COLS = { fecha: 1, planta: 1, calificacion: 1, etiqueta: 1, motivos: 1, comentario: 1, servicio: 0, turnoservicio: 0 };
var ENC_ETIQUETAS = { 1: 'Muy mala', 2: 'Mala', 3: 'Regular', 4: 'Buena', 5: 'Excelente' };
var ENC_FUERA = 'FUERA';                 // servicio_id de respuestas fuera de horario
var ENC_QUEJA_CALIDAD = ['sabor', 'porcion', 'temperatura'];

function encNorm_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}

function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

var ENC_MAX_MS = 240000;                 // 4 min por corrida (Apps Script corta a los 6); lo que falte sigue en la siguiente

function encConfig_() {
  return { hoja_id: param_('encuesta_hoja_id'), pestana: param_('encuesta_pestana') || 'Respuestas', desde: param_('encuesta_desde') || '' };
}

/** Catálogos en memoria para no consultar la caché en cada fila (con miles de filas eso es lo lento). */
function encCatalog_() {
  var plantas = {};
  cachedAll_('CAT_Plantas').forEach(function (r) { plantas[encNorm_(r.nombre)] = r.planta_id; plantas[encNorm_(r.clave)] = r.planta_id; });
  var srv = {};
  cachedAll_('CAT_Servicios').forEach(function (s) {
    if (s.activo === 'NO') return;
    (srv[s.planta_id] = srv[s.planta_id] || []).push({ row: s, n: encNorm_(s.servicio), e: encNorm_(s.turno_esquema), a: minutesOf_(s.inicio), b: minutesOf_(s.clasificar_hasta || s.fin), dias: parseDias_(s.dias_operacion) });
  });
  return { plantas: plantas, srv: srv };
}

/** Fecha de la encuesta → ISO local. Acepta fecha de Sheets o texto d/m/aaaa h:mm[:ss]. */
function encDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : isoDate_(v);
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v || '').trim());
  if (!m) return '';
  var p2 = function (x) { return ('0' + x).slice(-2); };
  var d = Utilities.parseDate(m[3] + '-' + p2(m[2]) + '-' + p2(m[1]) + 'T' + p2(m[4]) + ':' + m[5], APP.TZ, "yyyy-MM-dd'T'HH:mm");
  return isoDate_(new Date(d.getTime() + Number(m[6] || 0) * 1000));
}

function encPlant_(txt, K) { return K.plantas[encNorm_(txt)] || ''; }

/**
 * Servicio de una respuesta: si la encuesta lo trae (Servicio + TurnoServicio) se cruza con el catálogo;
 * si viene vacío, se asigna por la hora: inicio ≤ hora ≤ "clasificar hasta", en un servicio de ese día.
 */
function encService_(plantaId, iso, servicioTxt, esquemaTxt, K) {
  var srvTxt = encNorm_(servicioTxt);
  if (srvTxt === 'fueradehorario') return { id: ENC_FUERA, origen: 'encuesta', row: null };
  var ymd = iso.slice(0, 10), min = minutesOf_(iso.slice(11, 16)), dw = dow_(ymd);
  var list = K.srv[plantaId] || [];
  var inWindow = function (s) { return (!s.dias || !!s.dias[dw]) && s.a <= min && min <= s.b; };
  if (srvTxt) {
    var same = list.filter(function (s) { return s.n === srvTxt; });
    var esq = encNorm_(esquemaTxt);
    var byEsq = esq ? same.filter(function (s) { return s.e === esq; }) : [];
    var pick = byEsq.length ? byEsq : same;
    var hit = pick.filter(inWindow)[0] || pick[0];
    if (hit) return { id: hit.row.servicio_id, origen: 'encuesta', row: hit.row };
  }
  var byTime = list.filter(inWindow)[0];
  return byTime ? { id: byTime.row.servicio_id, origen: 'hora', row: byTime.row } : { id: ENC_FUERA, origen: 'hora', row: null };
}

/** Lee la hoja original y devuelve filas normalizadas. No escribe nada en ella. */
function encReadSource_() {
  var cfg = encConfig_();
  if (!cfg.hoja_id) throw new AppError('CONFIG', 'Falta el ID de la hoja de la encuesta en Configuración → Encuesta.');
  var ss;
  try { ss = SpreadsheetApp.openById(cfg.hoja_id); } catch (e) {
    throw new AppError('CONFIG', 'No se pudo abrir la hoja de la encuesta. Revisa el ID y que esté compartida como Lector con la cuenta de FoodHub.');
  }
  var sh = ss.getSheetByName(cfg.pestana);
  if (!sh) throw new AppError('CONFIG', 'No existe la pestaña "' + cfg.pestana + '" en la hoja de la encuesta.');
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) throw new AppError('CONFIG', 'La pestaña de la encuesta está vacía.');
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return encNorm_(h); });
  var col = {};
  headers.forEach(function (h, i) { if (ENC_COLS.hasOwnProperty(h) && col[h] === undefined) col[h] = i; });
  var missing = Object.keys(ENC_COLS).filter(function (k) { return ENC_COLS[k] && col[k] === undefined; });
  if (missing.length) throw new AppError('COLUMNAS', 'La encuesta ya no tiene las columnas: ' + missing.join(', ') + '. No se importó nada; los datos anteriores se conservan.');
  return { headers: values[0].map(String), col: col, rows: values.slice(1) };
}

/** Sincroniza la encuesta. Tarea programada cada hora; también desde Configuración → Encuesta. */
function sincronizarEncuesta() {
  var cache = CacheService.getScriptCache();
  if (cache.get('enc:corriendo')) return { omitida: true };
  cache.put('enc:corriendo', '1', 330);
  var t0 = Date.now();
  var log = { sync_id: uid_('SYN'), inicio: nowIso_(), fin: '', leidas: 0, nuevas: 0, actualizadas: 0, faltantes: 0, estado: 'ok', error: '' };
  try {
    var src = encReadSource_();
    var sig = src.headers.join('|');
    var prevSig = prop_('ENC_COLUMNAS');
    if (prevSig && prevSig !== sig) log.error = 'Cambiaron las columnas de la encuesta (se siguen leyendo las necesarias).';
    var have = {};
    all_('ENC_Respuestas').forEach(function (r) { have[r.enc_id] = r; });
    var K = encCatalog_(), desde = encConfig_().desde;
    var seen = {}, occ = {}, nuevas = [], invalidas = 0, now = nowIso_(), total = 0, parcial = false;
    var flush = function () { if (nuevas.length) { withLock_(function () { insertMany_('ENC_Respuestas', nuevas, 'sistema'); }); total += nuevas.length; nuevas = []; } };
    for (var ri = 0; ri < src.rows.length; ri++) {
      if (ri % 200 === 0 && Date.now() - t0 > ENC_MAX_MS) { parcial = true; break; }
      var row = src.rows[ri];
      var c = src.col;
      var fecha = encDate_(row[c.fecha]);
      if (!fecha && String(row[c.planta] || '') === '') continue;          // fila vacía
      if (desde && fecha && fecha.slice(0, 10) < desde) continue;           // antes de la fecha de inicio configurada
      log.leidas++;
      var cal = Number(row[c.calificacion]);
      var planta = encPlant_(row[c.planta], K);
      if (!fecha || !planta || !(cal >= 1 && cal <= 5 && Math.floor(cal) === cal)) { invalidas++; continue; }
      var base = [fecha, String(row[c.planta]).trim(), cal, String(row[c.etiqueta]).trim(), String(row[c.motivos]).trim(), String(row[c.comentario]).trim()].join('|');
      var huella = sha256Hex_(base);
      occ[huella] = (occ[huella] || 0) + 1;
      var id = 'ENC-' + huella.slice(0, 24) + '-' + occ[huella];
      seen[id] = 1;
      if (have[id]) continue;
      var srv = encService_(planta, fecha, c.servicio !== undefined ? row[c.servicio] : '', c.turnoservicio !== undefined ? row[c.turnoservicio] : '', K);
      var srvRow = srv.row;
      nuevas.push({
        enc_id: id, huella: huella, ocurrencia: occ[huella], fecha: fecha, planta_id: planta, calificacion: cal,
        etiqueta: String(row[c.etiqueta] || ENC_ETIQUETAS[cal]).trim().slice(0, 40), motivos: String(row[c.motivos] || '').trim().slice(0, 300),
        comentario: String(row[c.comentario] || '').trim().slice(0, 2000), servicio_id: srv.id,
        esquema: c.turnoservicio !== undefined ? String(row[c.turnoservicio] || '').trim().slice(0, 80) : '',
        positiva: cal >= 4 ? 'SI' : 'NO', origen_servicio: srv.origen, vista_primera: now, vista_ultima: now, en_origen: 'SI',
        dia_operativo: diaOperativo_(fecha.slice(0, 16), srvRow)
      });
      if (nuevas.length >= 500) flush();
    }
    flush();
    if (!parcial) withLock_(function () {
      Object.keys(have).forEach(function (id) {
        var r = have[id];
        if (desde && String(r.fecha).slice(0, 10) < desde) return;          // fuera del rango que se lee
        if (!seen[id] && r.en_origen !== 'NO') { updateQuiet_('ENC_Respuestas', id, { en_origen: 'NO', vista_ultima: now }); log.faltantes++; }
        else if (seen[id] && r.en_origen === 'NO') { updateQuiet_('ENC_Respuestas', id, { en_origen: 'SI', vista_ultima: now }); log.actualizadas++; }
      });
    });
    log.nuevas = total;
    if (parcial) log.error = (log.error ? log.error + ' ' : '') + 'Lectura parcial por tiempo: el resto se lee en la siguiente corrida.';
    if (invalidas) log.error = (log.error ? log.error + ' ' : '') + invalidas + ' fila(s) sin fecha, planta o calificación válidas no se importaron.';
    setProp_('ENC_COLUMNAS', sig);
    setProp_('ENC_ULTIMA_OK', nowIso_());
  } catch (e) {
    log.estado = 'error';
    log.error = String(e && e.message || e).slice(0, 500);
    encAlertAdmin_(log.error);
  } finally {
    cache.remove('enc:corriendo');
  }
  log.fin = nowIso_();
  try { insert_('SYS_SyncEncuesta', log); } catch (e2) { console.error(e2); }
  return log;
}

/** Un aviso al día como máximo al administrador cuando la sincronización falla. */
function encAlertAdmin_(msg) {
  var hoy = nowIso_().slice(0, 10);
  if (prop_('ENC_ALERTA') === hoy) return;
  var admins = cachedAll_('SYS_Usuarios', APP.CACHE_USERS_SEC).filter(function (u) { return u.rol === 'adm' && u.activo === 'SI'; }).map(function (u) { return u.correo; });
  if (!admins.length || !mailCanSend_(admins.length)) return;
  try {
    sendMail_({ to: admins, subject: 'FoodTrack · No se pudo leer la encuesta', modulo: 'encuesta', plantilla: 'alerta', clave: 'enc-alerta|' + hoy,
      text: 'La lectura automática de la encuesta falló:\n\n' + msg + '\n\nLos datos ya importados se conservan. Revisa Configuración → Encuesta.' });
    setProp_('ENC_ALERTA', hoy);
  } catch (e) { console.error(e); }
}

// ---------------- API ----------------

function apiEncStatus_() {
  var cfg = encConfig_();
  var syncs = all_('SYS_SyncEncuesta').slice(-10).reverse();
  var rows = all_('ENC_Respuestas');
  var porPlanta = {};
  rows.forEach(function (r) { if (r.en_origen !== 'NO') porPlanta[r.planta_id] = (porPlanta[r.planta_id] || 0) + 1; });
  return {
    hoja_id: cfg.hoja_id, pestana: cfg.pestana, desde: cfg.desde, ultima_ok: prop_('ENC_ULTIMA_OK') || '', total: rows.length, por_planta: porPlanta,
    sincronizaciones: syncs.map(function (s) { return { inicio: s.inicio, leidas: Number(s.leidas), nuevas: Number(s.nuevas), faltantes: Number(s.faltantes), estado: s.estado, error: s.error }; })
  };
}

function apiEncConfigSave_(admin, p) {
  var id = String(p.hoja_id || '').trim();
  var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(id);       // también acepta la URL completa
  if (m) id = m[1];
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new AppError('VALIDATION', 'Pega el ID de la hoja (o su dirección completa).');
  var tab = String(p.pestana || '').trim().slice(0, 100);
  if (!tab) throw new AppError('VALIDATION', 'Escribe el nombre de la pestaña.');
  var desde = String(p.desde || '').trim();
  if (desde && !/^\d{4}-\d{2}-\d{2}$/.test(desde)) throw new AppError('VALIDATION', 'La fecha de inicio no es válida.');
  [['encuesta_hoja_id', id, 'ID de la hoja de la encuesta (solo lectura)'], ['encuesta_pestana', tab, 'Pestaña con las respuestas'],
    ['encuesta_desde', desde, 'Se leen solo respuestas desde esta fecha (vacío = todas)']].forEach(function (x) {
    var cur = findBy_('CFG_Parametros', 'clave', x[0]);
    if (cur) update_('CFG_Parametros', x[0], { valor: x[1] }, admin.correo);
    else insert_('CFG_Parametros', { clave: x[0], valor: x[1], descripcion: x[2] }, admin.correo);
  });
  logEvent_(admin.correo, 'encuesta.configurar', 'parametro', 'encuesta', null, { hoja_id: id, pestana: tab });
  return { hoja_id: id, pestana: tab, desde: desde };
}

function apiEncSync_(admin) {
  var r = sincronizarEncuesta();
  if (r.omitida) throw new AppError('BUSY', 'Ya hay una lectura de la encuesta en curso. Intenta en unos minutos.', 503);
  logEvent_(admin.correo, 'encuesta.sincronizar', 'encuesta', r.sync_id, null, { nuevas: r.nuevas, estado: r.estado });
  return r;
}
