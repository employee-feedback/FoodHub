/**
 * FoodHub — capa de acceso a Google Sheets.
 * Todo acceso a datos pasa por aquí: el frontend nunca escribe directo en las hojas.
 * Las hojas se crean con formato de texto plano; los valores se guardan como texto.
 */

var DB_CACHE_ = {};

function db_() {
  if (!DB_CACHE_.main) DB_CACHE_.main = SpreadsheetApp.openById(requireProp_('DB_ID'));
  return DB_CACHE_.main;
}

function logDb_() {
  if (!DB_CACHE_.log) DB_CACHE_.log = SpreadsheetApp.openById(requireProp_('LOG_ID'));
  return DB_CACHE_.log;
}

function table_(name, book) {
  var key = 't:' + name;
  if (DB_CACHE_[key]) return DB_CACHE_[key];
  var ss = book || (LOG_SCHEMA[name] ? logDb_() : db_());
  var sh = ss.getSheetByName(name);
  if (!sh) throw new AppError('DB', 'No existe la hoja ' + name + '. Ejecuta setup().', 500);
  var lastCol = sh.getLastColumn();
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var idx = {};
  headers.forEach(function (h, i) { idx[h] = i; });
  DB_CACHE_[key] = { name: name, sheet: sh, headers: headers, idx: idx };
  return DB_CACHE_[key];
}

/** Lee todas las filas como objetos. Cada objeto trae _row (número de fila en la hoja). */
function all_(name) {
  var t = table_(name);
  var n = t.sheet.getLastRow() - 1;
  if (n < 1) return [];
  var values = t.sheet.getRange(2, 1, n, t.headers.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    if (values[r][0] === '' || values[r][0] === null) continue;
    var o = { _row: r + 2 };
    for (var c = 0; c < t.headers.length; c++) o[t.headers[c]] = fromCell_(values[r][c]);
    // Un periodo (aaaa-mm) que Sheets convirtió a fecha regresa como aaaa-mm-01: se recorta al mes.
    if (o.periodo && /^\d{4}-\d{2}-\d{2}$/.test(o.periodo)) o.periodo = o.periodo.slice(0, 7);
    out.push(o);
  }
  return out;
}

/** Igual que all_ pero con caché corta, para catálogos. */
function cachedAll_(name, seconds) {
  var cache = CacheService.getScriptCache();
  var key = 'tbl:' + name;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var rows = all_(name);
  var json = JSON.stringify(rows);
  if (json.length < 90000) cache.put(key, json, seconds || APP.CACHE_CATALOG_SEC);
  return rows;
}

// Tablas internas cuyo cambio no afecta lo que se ve en pantalla: no invalidan los resultados guardados.
var DV_SKIP_ = { SYS_Bitacora: 1, SYS_Sesiones: 1, SYS_Idempotencia: 1, SYS_Notificaciones: 1, SYS_SyncEncuesta: 1, SYS_Contadores: 1, SYS_Correos: 1 };

function invalidate_(name) {
  var cache = CacheService.getScriptCache();
  cache.remove('tbl:' + name);
  if (!DV_SKIP_[name]) cache.put('dv', Utilities.getUuid(), 21600);
}

/** Marca que cambia con cada escritura de datos: los resultados guardados con otra marca ya no se usan. */
function dataVersion_() {
  var cache = CacheService.getScriptCache();
  var v = cache.get('dv');
  if (!v) { v = Utilities.getUuid(); cache.put('dv', v, 21600); }
  return v;
}

/**
 * Guarda por 5 minutos el resultado de una consulta pesada (tableros, evaluación, reportes).
 * La clave incluye al usuario, la fecha y la marca de datos: cualquier escritura la vuelve obsoleta.
 */
function cachedResult_(action, user, payload, fn) {
  var cache = CacheService.getScriptCache();
  var raw = [action, user.usuario_id, user.rol, user.plantas, isoDate_(new Date()), dataVersion_(), JSON.stringify(payload || {})].join('|');
  var key = 'res:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var result = fn();
  var json = JSON.stringify(result === undefined ? null : result);
  if (json.length < 95000) cache.put(key, json, 300);
  return result;
}

function findBy_(name, field, value) {
  var rows = all_(name);
  for (var i = 0; i < rows.length; i++) if (String(rows[i][field]) === String(value)) return rows[i];
  return null;
}

function rowFrom_(t, obj) {
  return t.headers.map(function (h) { return toCell_(obj[h]); });
}

/** Inserta un registro. Debe llamarse dentro de withLock_ cuando la clave dependa de otras filas. */
function insert_(name, obj, actor) {
  var t = table_(name);
  if (t.idx.version !== undefined) {
    var now = nowIso_();
    obj.creado_en = now; obj.creado_por = actor || 'sistema';
    obj.actualizado_en = now; obj.actualizado_por = actor || 'sistema';
    obj.version = 1;
    if (obj.activo === undefined) obj.activo = 'SI';
  }
  t.sheet.appendRow(rowFrom_(t, obj));
  invalidate_(name);
  return obj;
}

/** Inserta muchos registros en una sola escritura (importación de la encuesta). */
function insertMany_(name, objs, actor) {
  if (!objs.length) return 0;
  var t = table_(name);
  var now = nowIso_();
  var rows = objs.map(function (obj) {
    if (t.idx.version !== undefined) {
      obj.creado_en = now; obj.creado_por = actor || 'sistema'; obj.actualizado_en = now; obj.actualizado_por = actor || 'sistema'; obj.version = 1;
      if (obj.activo === undefined) obj.activo = 'SI';
    }
    return rowFrom_(t, obj);
  });
  t.sheet.getRange(t.sheet.getLastRow() + 1, 1, rows.length, t.headers.length).setValues(rows);
  invalidate_(name);
  return rows.length;
}

/**
 * Actualiza un registro por clave primaria con control de versión optimista.
 * expectedVersion: la versión que el usuario tenía en pantalla; si otro la cambió antes, se rechaza.
 */
function update_(name, id, patch, actor, expectedVersion) {
  var t = table_(name);
  var pk = t.headers[0];
  var cur = findBy_(name, pk, id);
  if (!cur) throw new AppError('NOT_FOUND', 'No se encontró ' + id + '.', 404);
  if (expectedVersion !== undefined && expectedVersion !== null && t.idx.version !== undefined &&
      Number(cur.version) !== Number(expectedVersion)) {
    throw new AppError('CONFLICT', 'Otra persona modificó este registro. Recarga para ver la versión actual.', 409);
  }
  var before = {};
  Object.keys(patch).forEach(function (k) { before[k] = cur[k]; cur[k] = patch[k]; });
  if (t.idx.version !== undefined) {
    cur.version = Number(cur.version || 0) + 1;
    cur.actualizado_en = nowIso_();
    cur.actualizado_por = actor || 'sistema';
  }
  t.sheet.getRange(cur._row, 1, 1, t.headers.length).setValues([rowFrom_(t, cur)]);
  invalidate_(name);
  return { before: before, after: cur };
}

/**
 * Actualiza campos técnicos (marcas de envío, uso de enlaces) sin cambiar la versión del registro,
 * para no provocar conflictos a quien tiene el folio abierto.
 */
function updateQuiet_(name, id, patch) {
  var t = table_(name);
  var cur = findBy_(name, t.headers[0], id);
  if (!cur) return null;
  Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
  t.sheet.getRange(cur._row, 1, 1, t.headers.length).setValues([rowFrom_(t, cur)]);
  invalidate_(name);
  return cur;
}

/**
 * Borra físicamente las filas donde field === value. Solo para la eliminación definitiva de folios de prueba.
 * Borra de abajo hacia arriba para que los números de fila no se recorran. Devuelve cuántas borró.
 */
function deleteWhere_(name, field, value) {
  var t = table_(name);
  var rows = all_(name).filter(function (o) { return String(o[field]) === String(value); });
  rows.sort(function (a, b) { return b._row - a._row; });
  rows.forEach(function (o) { t.sheet.deleteRow(o._row); });
  if (rows.length) invalidate_(name);
  return rows.length;
}

/** Ejecuta fn con el bloqueo del script, para escrituras que no deben cruzarse. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(APP.LOCK_WAIT_MS)) throw new AppError('BUSY', 'El sistema está ocupado. Intenta de nuevo en unos segundos.', 503);
  try { return fn(); } finally { lock.releaseLock(); }
}

/** Consecutivo atómico (usar dentro de withLock_). */
function nextCounter_(id) {
  var c = findBy_('SYS_Contadores', 'contador_id', id);
  if (!c) { insert_('SYS_Contadores', { contador_id: id, valor: 1 }); return 1; }
  var v = Number(c.valor) + 1;
  update_('SYS_Contadores', id, { valor: v });
  return v;
}

// ---------- conversión de valores ----------

/** Evita que un texto capturado se interprete como fórmula al escribirse en Sheets. */
function toCell_(v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return isoDate_(v);
  if (typeof v === 'object') v = JSON.stringify(v);
  v = String(v);
  // Fórmulas y fechas solas (aaaa-mm-dd) se guardan como texto: Sheets convertiría la fecha a tipo fecha
  // y al leerla regresaría con hora, lo que rompe comparaciones y la forma de mostrarla.
  if (/^[=+\-@]/.test(v) || /^\d{4}-\d{2}(-\d{2})?$/.test(v)) v = "'" + v;
  return v;
}

function fromCell_(v) {
  if (v instanceof Date) {
    // Celdas que Sheets ya convirtió a fecha (registros anteriores): una fecha sin hora vuelve como aaaa-mm-dd.
    var iso = isoDate_(v);
    return iso.slice(11, 19) === '00:00:00' ? iso.slice(0, 10) : iso;
  }
  return v === null || v === undefined ? '' : String(v);
}

function nowIso_() { return isoDate_(new Date()); }

function isoDate_(d) {
  return Utilities.formatDate(d, APP.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function uid_(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16).toUpperCase();
}
