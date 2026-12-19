/* FoodHub — cliente de la API y manejo de la sesión en el navegador. */
(function () {
  'use strict';
  var CFG = window.FOODHUB_CONFIG;
  var KEY = 'fh_session';

  // "Recordar este equipo": localStorage (30 días). Sin recordar: sessionStorage (se borra al cerrar el navegador).
  function store(recordar) { return recordar ? window.localStorage : window.sessionStorage; }
  function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }

  var Session = {
    get: function () {
      var raw = safe(function () { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY); }, null);
      return raw ? safe(function () { return JSON.parse(raw); }, null) : null;
    },
    set: function (s) {
      this.clear();
      safe(function () { store(s.recordar).setItem(KEY, JSON.stringify(s)); });
    },
    clear: function () {
      MEM = {};
      safe(function () { sessionStorage.removeItem(KEY); });
      safe(function () { localStorage.removeItem(KEY); });
    }
  };

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  /**
   * Llama una acción del backend. Content-Type text/plain evita la verificación previa (OPTIONS),
   * que Apps Script no admite. El token va en el cuerpo, nunca en la URL.
   */
  // Lecturas que se guardan en memoria para mostrar al instante al volver a una pantalla.
  var READS = { 'inc.summary': 1, 'inc.list': 1, 'aud.list': 1, 'eva.list': 1, 'eva.get': 1, 'eva.history': 1, 'rep.month': 1 };
  // Consultas que no cambian datos: no borran lo guardado en memoria. Cualquier otra acción sí lo borra.
  var SAFE = { 'auth.me': 1, 'catalog.get': 1, 'sys.health': 1, 'inc.get': 1, 'aud.get': 1, 'inc.evidence.get': 1, 'aud.evidence.get': 1,
    'admin.users.list': 1, 'admin.contacts.list': 1, 'admin.params.list': 1, 'admin.notif.list': 1, 'admin.log.list': 1, 'admin.enc.status': 1, 'admin.mail.status': 1 };
  var MEM = {};
  function memKey(action, payload) { return action + '|' + JSON.stringify(payload || {}); }

  function call(action, payload, opts) {
    opts = opts || {};
    var changes = !READS[action] && !SAFE[action];
    if (changes) MEM = {};
    var s = Session.get();
    var body = { action: action, payload: payload || {}, session: s && s.session };
    if (opts.write) body.requestId = opts.requestId || uuid();
    return fetch(CFG.API_URL, {
      method: 'POST', redirect: 'follow', credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw { code: 'NETWORK', message: 'El servidor no respondió (' + r.status + '). Revisa tu conexión e intenta de nuevo.' };
      return r.json();
    }, function () {
      throw { code: 'NETWORK', message: 'Sin conexión con el servidor. Revisa tu red e intenta de nuevo.' };
    }).then(function (res) {
      if (changes) MEM = {};
      if (res.ok) {
        if (READS[action]) MEM[memKey(action, payload)] = JSON.stringify(res.data);
        return res.data;
      }
      if (res.error && res.error.code === 'AUTH') { Session.clear(); window.dispatchEvent(new CustomEvent('fh:logout', { detail: res.error.message })); }
      throw res.error || { code: 'INTERNAL', message: 'Respuesta inesperada del servidor.' };
    });
  }

  /**
   * Lectura con respuesta inmediata: si ya se consultó antes, dibuja lo guardado al momento y
   * pide los datos al servidor; vuelve a dibujar solo si cambiaron.
   */
  function cached(action, payload, onData) {
    var prev = MEM[memKey(action, payload)];
    if (prev) { try { onData(JSON.parse(prev), true); } catch (e) { prev = null; } }
    return call(action, payload).then(function (d) {
      if (!prev || JSON.stringify(d) !== prev) onData(d, false);
    }, function (e) {
      if (prev && e && e.code !== 'AUTH') return;   // ya hay datos en pantalla: no se tapan con el error
      throw e;
    });
  }

  function clearMem() { MEM = {}; }

  window.FH = { call: call, cached: cached, clearMem: clearMem, Session: Session, uuid: uuid };
})();
