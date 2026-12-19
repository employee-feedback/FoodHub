/* FoodHub — aplicación interna: inicio de sesión, estructura, inicio, nueva incidencia, seguimiento, detalle y configuración. */
(function () {
  'use strict';
  var CFG = window.FOODHUB_CONFIG;
  var S = { me: null, cat: null, wiz: { step: 1, datos: {}, files: [] }, tab: 'usuarios', users: null, log: null, editing: null, plant: '' };
  var I = window.FHIcon;

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = I('circle-check', 18) + '<span>' + esc(t) + '</span>'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3500); }
  function root(html) { $('#root').innerHTML = html; }
  function pref(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  // [id, título, icono, descripción para el estado "en preparación"]
  var NAV = [
    ['inicio', 'Inicio', 'house'],
    ['nueva', 'Nueva incidencia', 'circle-plus'],
    ['seguimiento', 'Seguimiento', 'list-checks', 'Consulta y da seguimiento a las incidencias registradas, con filtros por planta, estado y fechas, y semáforo de vencimiento.'],
    ['auditoria', 'Auditoría mensual', 'clipboard-check', 'Lista de verificación por secciones, con avance, borrador y reporte de hallazgos al finalizar.'],
    ['calendario', 'Calendario', 'calendar-days', 'Programación de la auditoría mensual de cada planta, con recordatorios y estado de cumplimiento.'],
    ['evaluacion', 'Evaluación mensual', 'chart-column', 'Resultados del proveedor por indicador y por planta, calculados a partir de incidencias, auditorías y encuesta.'],
    ['reportes', 'Reportes', 'file-text', 'Exportación a Excel y PDF del reporte mensual y de los hallazgos de auditoría.'],
    ['configuracion', 'Configuración', 'settings']
  ];
  var CAT_ICON = { 'CAT-AUD': 'clipboard-check', 'CAT-SER': 'clock', 'CAT-MEN': 'utensils', 'CAT-PLA': 'users', 'CAT-HIG': 'shield-check', 'CAT-INS': 'building-2', 'CAT-OTR': 'circle-alert' };
  function navItem(id) { return NAV.filter(function (n) { return n[0] === id; })[0]; }
  function initials(t) { var p = String(t || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }

  // ---------------- arranque ----------------
  function start() {
    if (/PEGAR_AQUI/.test(CFG.API_URL)) {
      root('<div class="login"><div class="l-main"><div class="card"><h1>Food Track</h1><div class="alert">' + I('triangle-alert', 18) + '<span>La aplicación no está configurada. Falta la dirección del servidor en config.js.</span></div></div></div></div>');
      return;
    }
    var s = FH.Session.get();
    if (!s) return showLogin();
    root('<div class="loading">Verificando tu sesión…</div>');
    // Perfil y catálogos se piden al mismo tiempo: una espera en lugar de dos.
    Promise.all([FH.call('auth.me'), loadCatalog()]).then(function (r) { S.me = r[0]; render(); }).catch(function (e) { showLogin(e.code === 'AUTH' ? e.message : 'No se pudo verificar la sesión: ' + e.message); });
  }

  function loadCatalog() { return FH.call('catalog.get').then(function (c) { S.cat = c; if (c.plantas.length === 1) S.plant = c.plantas[0].planta_id; }); }

  window.addEventListener('fh:logout', function (e) { S.me = null; showLogin(e.detail); });
  window.addEventListener('hashchange', function () { if (S.me) render(); });

  // ---------------- inicio de sesión (código por correo) ----------------
  var L = { correo: '' };
  function brandMark() { return '<span class="mark"><img src="img/icono.png?v=2" alt=""></span>'; }
  function loginShell(inner, msg) {
    root('<div class="login"><aside class="l-side"><div class="brand">' + brandMark() + '<div class="txt logo-card"><img src="img/logo.png?v=2" alt="Food Track"></div>' + '</div>' +
      '<div><h2>Seguimiento del servicio de comedor en las cuatro plantas.</h2><p>Incidencias, auditorías mensuales y evaluación del proveedor en un solo lugar.</p></div>' +
      '<ul class="l-list"><li>' + I('map-pin', 18) + 'Cantera · Barrancas · Juventud · Américas</li><li>' + I('shield-check', 18) + 'Acceso solo para personal autorizado</li></ul></aside>' +
      '<main class="l-main"><div class="card"><div class="brand l-brand-m" style="padding:0"><img class="logo-full" src="img/logo.png?v=2" alt="Food Track"></div>' +
      (msg ? '<div class="alert" role="alert">' + I('circle-alert', 18) + '<span>' + esc(msg) + '</span></div>' : '') + inner +
      '<p class="muted" style="font-size:12.5px">Solo pueden entrar los correos dados de alta por el administrador. El proveedor responde desde el enlace que recibe por correo.</p>' +
      '</div></main></div>');
  }
  function showLogin(msg) {
    loginShell('<div><h1>Iniciar sesión</h1><p class="muted" style="margin-top:6px">Te enviaremos un código de acceso a tu correo.</p></div>' +
      '<form id="l-f1" style="display:flex;flex-direction:column;gap:16px" novalidate>' +
      '<div class="field"><label for="l-em">Correo electrónico</label><div class="ctl">' + I('mail', 18) +
      '<input id="l-em" type="email" autocomplete="email" inputmode="email" placeholder="nombre@teleflex.com" value="' + esc(L.correo) + '" required></div></div>' +
      '<button class="btn pri" id="l-send" type="submit">Enviarme un código ' + I('arrow-right', 18) + '</button>' +
      '<p id="l-st" class="muted" role="status" style="font-size:13px"></p></form>', msg);
    var em = $('#l-em'); em.focus();
    $('#l-f1').onsubmit = function (e) {
      e.preventDefault();
      var c = em.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c)) { $('#l-st').innerHTML = '<span class="err">Escribe un correo válido.</span>'; return; }
      $('#l-send').disabled = true; $('#l-st').textContent = 'Enviando…';
      FH.call('auth.requestCode', { correo: c })
        .then(function (d) { L.correo = c; showCode(d.mensaje); })
        .catch(function (err) { $('#l-send').disabled = false; $('#l-st').innerHTML = '<span class="err">' + esc(err.message) + '</span>'; });
    };
  }
  function showCode(info, msg) {
    loginShell('<div><h1>Revisa tu correo</h1><p class="muted" style="margin-top:6px">' + esc(info || '') + '</p></div>' +
      '<form id="l-f2" style="display:flex;flex-direction:column;gap:16px" novalidate>' +
      '<div class="summary" style="grid-template-columns:1fr"><div><span>' + I('mail', 14) + 'Correo</span><b>' + esc(L.correo) + '</b></div></div>' +
      '<div class="field"><label for="l-co">Código de 6 dígitos</label><input id="l-co" class="code-in" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*"></div>' +
      '<label class="check"><input id="l-re" type="checkbox" checked><span><b style="font-weight:600;color:var(--navy)">Recordar este equipo 30 días</b><br><span class="muted" style="font-size:13px">Desmárcalo en la tablet compartida: la sesión durará 6 horas y se cerrará al cerrar el navegador.</span></span></label>' +
      '<button class="btn pri" id="l-go" type="submit">Entrar</button>' +
      '<p id="l-st" class="muted" role="status" style="font-size:13px"></p>' +
      '<a href="#" id="l-back" style="font-size:13px;font-weight:500">Usar otro correo o pedir un código nuevo</a></form>', msg);
    var co = $('#l-co'); co.focus();
    co.oninput = function () { co.value = co.value.replace(/\D/g, '').slice(0, 6); };
    $('#l-back').onclick = function (e) { e.preventDefault(); showLogin(); };
    $('#l-f2').onsubmit = function (e) {
      e.preventDefault();
      if (!/^\d{6}$/.test(co.value)) { $('#l-st').innerHTML = '<span class="err">El código tiene 6 números.</span>'; return; }
      var recordar = $('#l-re').checked;
      $('#l-go').disabled = true; $('#l-st').textContent = 'Validando…';
      FH.call('auth.verifyCode', { correo: L.correo, codigo: co.value, recordar: recordar, dispositivo: navigator.userAgent.slice(0, 120) })
        .then(function (d) {
          FH.Session.set({ session: d.session, vence: d.vence, recordar: d.recordar });
          S.me = d.me;
          return loadCatalog();
        })
        .then(function () { if (!location.hash) location.hash = 'inicio'; render(); })
        .catch(function (err) {
          if (S.me) return showLogin(err.message);
          $('#l-go').disabled = false; $('#l-st').innerHTML = '<span class="err">' + esc(err.message) + '</span>'; co.value = ''; co.focus();
        });
    };
  }
  function logout() {
    FH.call('auth.logout').catch(function () {}).then(function () {
      FH.Session.clear(); S.me = null;
      showLogin('Cerraste sesión.');
    });
  }

  // ---------------- estructura: menú lateral + encabezado ----------------
  function render() {
    var allowed = S.me.pantallas;
    var hv = decodeURIComponent((location.hash || '#inicio').slice(1)).split('/');
    var v = hv[0], arg = hv.slice(1).join('/');
    if (allowed.indexOf(v) < 0) { v = 'inicio'; arg = ''; }
    if (v !== 'nueva' && S.wiz.done) S.wiz = newWiz();
    var nav = NAV.filter(function (n) { return allowed.indexOf(n[0]) >= 0; });
    var s = FH.Session.get() || {};
    var who = S.me.nombre || S.me.correo;
    var mini = pref('fh_nav') === 'mini';
    var item = function (n) { return '<a href="#' + n[0] + '" class="' + (v === n[0] ? 'on' : '') + '"' + (v === n[0] ? ' aria-current="page"' : '') + ' title="' + n[1] + '">' + I(n[2], 20) + '<span>' + n[1] + '</span></a>'; };
    var main = nav.filter(function (n) { return n[0] !== 'configuracion'; }), admin = nav.filter(function (n) { return n[0] === 'configuracion'; });
    root('<div class="app' + (mini ? ' mini' : '') + '" id="app"><aside class="side" aria-label="Navegación principal">' +
      '<div class="brand">' + brandMark() + '<div class="txt logo-card"><img src="img/logo.png?v=2" alt="Food Track"></div>' + '</div>' +
      '<nav class="nav"><div class="sec-t">Operación</div>' + main.map(item).join('') + (admin.length ? '<div class="sec-t">Administración</div>' + admin.map(item).join('') : '') + '</nav>' +
      '<div class="side-foot"><button class="collapse" id="nav-toggle" type="button" aria-label="' + (mini ? 'Expandir menú' : 'Contraer menú') + '">' + I(mini ? 'panel-left-open' : 'panel-left-close', 20) + '<span>' + (mini ? 'Expandir menú' : 'Contraer menú') + '</span></button>' +
      '<div class="me"><span class="avatar" aria-hidden="true">' + esc(initials(who)) + '</span><div class="who"><b>' + esc(who) + '</b><span>' + esc(S.me.rol_nombre) + '</span></div>' +
      '<a href="#" id="logout" class="iconbtn" title="Cerrar sesión" aria-label="Cerrar sesión">' + I('log-out', 18) + '</a></div></div></aside>' +
      '<div class="scrim" id="scrim"></div>' +
      '<div class="main"><header class="top"><button class="iconbtn menu-btn" id="menu-btn" type="button" aria-label="Abrir menú">' + I('menu', 22) + '</button>' +
      '<div class="title"><span class="crumb">Food Track</span><b>' + esc(navItem(v)[1]) + '</b></div><div class="tools">' + plantPicker() +
      '<div class="profile"><button type="button" id="prof-btn" aria-haspopup="true" aria-expanded="false"><span class="avatar">' + esc(initials(who)) + '</span><span class="pname"><b>' + esc(who) + '</b><span>' + esc(S.me.rol_nombre) + '</span></span>' + I('chevron-down', 16) + '</button>' +
      '<div class="pop" id="prof-pop" hidden><div class="phead"><span class="avatar">' + esc(initials(who)) + '</span><div><b>' + esc(who) + '</b><span>' + esc(S.me.correo) + '</span></div></div>' +
      '<dl><dt>Rol</dt><dd>' + esc(S.me.rol_nombre) + '</dd><dt>Plantas</dt><dd>' + esc(plantsLabel()) + '</dd><dt>Sesión</dt><dd>' + (s.recordar ? 'Equipo recordado 30 días' : '6 horas') + '</dd></dl>' +
      '<button class="item dan" id="logout2" type="button">' + I('log-out', 18) + 'Cerrar sesión</button></div></div></div></header>' +
      '<main class="content" id="view"></main></div></div>');
    $('#logout').onclick = function (e) { e.preventDefault(); logout(); };
    $('#logout2').onclick = logout;
    $('#nav-toggle').onclick = function () { pref('fh_nav', mini ? 'full' : 'mini'); render(); };
    $('#menu-btn').onclick = function () { $('#app').classList.add('open'); };
    $('#scrim').onclick = function () { $('#app').classList.remove('open'); };
    var pb = $('#prof-btn'), pp = $('#prof-pop');
    pb.onclick = function (e) { e.stopPropagation(); pp.hidden = !pp.hidden; pb.setAttribute('aria-expanded', String(!pp.hidden)); };
    document.onclick = function (e) { if (!pp.hidden && !pp.contains(e.target)) { pp.hidden = true; pb.setAttribute('aria-expanded', 'false'); } };
    document.onkeydown = function (e) { if (e.key === 'Escape') { pp.hidden = true; $('#app') && $('#app').classList.remove('open'); } };
    var ps = $('#plant-sel'); if (ps) ps.onchange = function () { S.plant = ps.value; S.wiz.pl = ps.value || S.wiz.pl; render(); };
    (VIEWS[v] || VIEWS.inicio)(v, arg);
    window.scrollTo(0, 0);
  }
  function plantPicker() {
    var ps = S.cat.plantas;
    if (ps.length <= 1) return ps.length ? '<span class="plant-one">' + I('map-pin', 16) + '<span>' + esc(ps[0].nombre) + '</span></span>' : '';
    return '<label class="plant-sel" title="Planta">' + I('map-pin', 16) + '<span class="sr">Planta</span><select id="plant-sel"><option value="">Todas las plantas</option>' +
      ps.map(function (p) { return '<option value="' + esc(p.planta_id) + '"' + (S.plant === p.planta_id ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') + '</select></label>';
  }
  function plantsLabel() {
    if (S.me.plantas === '*') return 'Todas';
    return S.cat.plantas.map(function (p) { return p.nombre; }).join(', ');
  }
  function view(html) { $('#view').innerHTML = html; }
  function head(t, sub, right) { return '<div class="head"><div><h1>' + t + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (right || '') + '</div>'; }
  function soon(id) {
    var n = navItem(id);
    view(head(n[1]) + '<div class="empty"><span class="e-ic">' + I(n[2], 26) + '</span><h2>Módulo en preparación</h2><p>' + esc(n[3]) + '</p>' +
      '<a class="btn" href="#inicio" style="margin-top:6px">' + I('arrow-left', 18) + 'Volver al inicio</a></div>');
  }

  // ---------------- vistas ----------------
  var VIEWS = {
    inicio: viewInicio,
    nueva: viewNueva,
    seguimiento: viewSeguimiento,
    auditoria: viewAuditoria, calendario: viewCalendario, evaluacion: viewEvaluacion, reportes: viewReportes,
    configuracion: viewConfig
  };

  // ---------------- utilidades de catálogo ----------------
  function can(p) { return S.me.permisos.indexOf('*') >= 0 || S.me.permisos.indexOf(p) >= 0; }
  function byId(list, key, id) { return (S.cat[list] || []).filter(function (x) { return x[key] === id; })[0]; }
  /** Categorías que se registran a mano (los hallazgos de auditoría los crea el sistema). */
  function manualCats() { return S.cat.categorias.filter(function (k) { return k.categoria_id !== 'CAT-AUD'; }); }
  function tipoOf(id) { return byId('tipos', 'tipo_id', id) || { nombre: id, campos_especificos: '' }; }
  function catOf(id) { return byId('categorias', 'categoria_id', id) || { nombre: id }; }
  function srvOf(id) { return byId('servicios', 'servicio_id', id) || {}; }
  function puestoName(id) { var p = byId('puestos', 'puesto_id', id); return p ? p.nombre : id; }
  function turnoLabel(t) { return t ? t.inicio + '–' + t.fin + ' · ' + t.dias : '—'; }
  var ESTADO = { Registrada: ['p-reg', 'Registrada'], Respondida: ['p-res', 'Respondida'], 'Solución reportada': ['p-sol', 'Solución reportada'], Cerrada: ['p-cer', 'Cerrada'], Cancelada: ['p-neu', 'Cancelada'] };
  var ALERTAS = [['prorroga', 'Prórroga por aprobar', 'p-sol'], ['validar', 'Solución por validar', 'p-sol'], ['vencida', 'Compromiso vencido', 'p-ven'], ['sin_respuesta', 'Sin respuesta en plazo', 'p-ven']];
  function alertBadges(a) { return a ? ALERTAS.filter(function (x) { return a[x[0]]; }).map(function (x) { return '<span class="pill ' + x[2] + '">' + x[1] + '</span>'; }).join(' ') : ''; }
  function pill(estado) { var e = ESTADO[estado] || ['p-neu', estado]; return '<span class="pill ' + e[0] + '">' + esc(e[1]) + '</span>'; }
  function critBadge() { return '<span class="badge crit">' + I('flame', 12) + 'Crítica</span>'; }
  var TZ = 'America/Chihuahua';   // hora de planta, la misma que usa el servidor
  function nowLocal() {
    var p = {};
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
    } catch (e) { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  }
  function fmtDate(v, noTime) {
    if (!v) return '—';
    var d = new Date(String(v).length === 16 ? v : v);
    if (isNaN(d)) return v;
    var o = { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ };
    if (!noTime) { o.hour = '2-digit'; o.minute = '2-digit'; }
    return d.toLocaleString('es-MX', o);
  }
  function fmtDay(ymd) { if (!ymd) return '—'; var p = ymd.split('-'); return +p[2] + ' ' + MES[p[1] - 1] + ' ' + p[0]; }
  function mins(h) { var m = /^(\d{1,2}):(\d{2})/.exec(h || ''); return m ? +m[1] * 60 + +m[2] : null; }

  // Mismas reglas que el servidor: días del catálogo y día operativo (madrugada = día anterior).
  var DIAS = { l: 1, lun: 1, m: 2, mar: 2, x: 3, mi: 3, 'mié': 3, mie: 3, j: 4, jue: 4, v: 5, vie: 5, s: 6, 'sáb': 6, sab: 6, d: 0, dom: 0 };
  function parseDias(txt) {
    var out = {}, any = false;
    String(txt || '').toLowerCase().replace(/\(.*?\)/g, '').split(/[,y\/]+/).forEach(function (part) {
      part = part.trim(); if (!part) return;
      var r = part.split(/\s*-\s*/);
      if (r.length === 2 && DIAS[r[0]] !== undefined && DIAS[r[1]] !== undefined) {
        for (var i = 0; i < 7; i++) { var d = (DIAS[r[0]] + i) % 7; out[d] = any = true; if (d === DIAS[r[1]]) break; }
      } else if (DIAS[part] !== undefined) { out[DIAS[part]] = any = true; }
    });
    return any ? out : null;
  }
  function diasOk(txt, dow) { var d = parseDias(txt); return !d || !!d[dow]; }
  function inWindow(t, a, b) { if (a === null || b === null) return false; return a <= b ? t >= a && t <= b : t >= a || t <= b; }
  function dowOf(local, back) { var p = local.slice(0, 10).split('-'); return new Date(+p[0], p[1] - 1, +p[2] - (back || 0)).getDay(); }
  /** Servicio que corresponde a la hora de detección (de inicio a "clasificar hasta"). */
  function suggestService(plantaId, local) {
    if (!local) return null;
    var t = mins(local.slice(11, 16)), best = null;
    S.cat.servicios.forEach(function (s) {
      if (s.planta_id !== plantaId || !inWindow(t, mins(s.inicio), mins(s.clasificar_hasta || s.fin))) return;
      var ok = (t < 360 && diasOk(s.dias_operacion, dowOf(local, 1))) || diasOk(s.dias_operacion, dowOf(local));
      if (ok && (!best || mins(s.inicio) > mins(best.inicio))) best = s;
    });
    return best;
  }
  function suggestTurno(plantaId, local) {
    if (!local) return null;
    var t = mins(local.slice(11, 16));
    return S.cat.turnosConcesionario.filter(function (x) {
      return x.planta_id === plantaId && inWindow(t, mins(x.inicio), mins(x.fin) - 1) && (diasOk(x.dias, dowOf(local)) || (t < 360 && diasOk(x.dias, dowOf(local, 1))));
    })[0] || null;
  }
  function staffFor(plantaId, turnoId) {
    return S.cat.plantilla.filter(function (r) { return r.planta_id === plantaId && r.turno_conc_id === turnoId && Number(r.cantidad) > 0; });
  }

  // ---------------- campos por tipo ----------------
  /** ctx: { pl, srv, det }. Devuelve el HTML de los campos específicos con los valores de d. */
  function fieldsHtml(tipoId, d, ctx, errs) {
    var defs = (S.cat.campos || {})[tipoId] || [];
    var srv = srvOf(ctx.srv);
    errs = errs || {};
    return defs.map(function (f) {
      if (f.si && d[f.si[0]] !== f.si[1]) return '';
      var id = 'f-' + f.k, v = d[f.k] == null ? '' : d[f.k], ctl;
      var req = f.req ? '<span class="req">*</span>' : '';
      if (f.t === 'auto' || f.t === 'calc') {
        ctl = '<input id="' + id + '" readonly tabindex="-1" value="' + esc(calcValue(tipoId, f.k, d, ctx, srv)) + '">';
        return '<div class="field"><label for="' + id + '">' + esc(f.l) + '</label>' + ctl + '<span class="hint">' + (f.t === 'auto' ? 'Del catálogo de horarios.' : 'Se calcula solo.') + '</span></div>';
      }
      if (f.t === 'num') ctl = '<input id="' + id + '" data-k="' + f.k + '" type="number" min="0" step="1" inputmode="numeric" value="' + esc(v) + '">';
      else if (f.t === 'time') ctl = '<input id="' + id + '" data-k="' + f.k + '" type="time" value="' + esc(v) + '">';
      else if (f.t === 'datetime') ctl = '<input id="' + id + '" data-k="' + f.k + '" type="datetime-local" value="' + esc(v) + '" max="' + nowLocal() + '">';
      else if (f.t === 'bool') {
        return '<div class="field' + (errs[f.k] ? ' invalid' : '') + '"><span class="lbl" id="' + id + '-l">' + esc(f.l) + req + '</span><div class="seg" role="radiogroup" aria-labelledby="' + id + '-l">' +
          ['Sí', 'No'].map(function (o) { return '<label><input type="radio" name="' + id + '" data-k="' + f.k + '" value="' + o + '"' + (v === o ? ' checked' : '') + '><span>' + o + '</span></label>'; }).join('') + '</div>' + ferr(errs[f.k]) + '</div>';
      } else if (f.t === 'select' || f.t === 'turno' || f.t === 'puesto') {
        var opts;
        if (f.t === 'select') opts = f.o.map(function (o) { return [o, o]; });
        if (f.t === 'turno') opts = S.cat.turnosConcesionario.filter(function (t) { return t.planta_id === ctx.pl; }).map(function (t) { return [t.turno_conc_id, turnoLabel(t)]; });
        if (f.t === 'puesto') opts = staffFor(ctx.pl, d.turno_conc_id).map(function (r) { return [r.puesto_id, puestoName(r.puesto_id) + ' · plantilla ' + r.cantidad]; });
        ctl = '<select id="' + id + '" data-k="' + f.k + '"><option value="">' + (f.t === 'puesto' && !d.turno_conc_id ? 'Elige primero el turno' : 'Elige una opción') + '</option>' +
          opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
      } else ctl = '<input id="' + id + '" data-k="' + f.k + '" type="text" maxlength="500" value="' + esc(v) + '">';
      var hint = f.h || (f.t === 'turno' ? 'Propuesto según la hora de detección.' : '');
      return '<div class="field' + (errs[f.k] ? ' invalid' : '') + '"><label for="' + id + '">' + esc(f.l) + req + '</label>' + ctl + (errs[f.k] ? ferr(errs[f.k]) : (hint ? '<span class="hint">' + esc(hint) + '</span>' : '')) + '</div>';
    }).join('');
  }
  function ferr(m) { return m ? '<span class="ferr">' + I('circle-alert', 14) + esc(m) + '</span>' : ''; }
  function calcValue(tipoId, k, d, ctx, srv) {
    if (k === 'hora_programada') return srv.inicio || '';
    if (k === 'hora_cierre_programada') return srv.fin || '';
    if (k === 'minutos_retraso') {
      var a = mins(srv.inicio), b = mins(d.hora_real_inicio); if (a === null || b === null) return '';
      var x = ((b - a) % 1440 + 1440) % 1440; return x > 720 ? 'Antes de la hora programada' : x + ' min';
    }
    if (k === 'requerido' || k === 'faltantes') {
      var r = staffFor(ctx.pl, d.turno_conc_id).filter(function (x) { return x.puesto_id === d.puesto_id; })
        .reduce(function (s, x) { return s + Number(x.cantidad); }, 0);
      if (!d.puesto_id) return '';
      if (k === 'requerido') return r;
      return d.presentes === '' || d.presentes == null ? '' : Math.max(r - Number(d.presentes), 0);
    }
    return '';
  }
  /** Lee los campos del contenedor en d. Devuelve true si cambió algo que redibuja el formulario. */
  function readFields(box, d) {
    var structural = false;
    box.querySelectorAll('[data-k]').forEach(function (el) {
      if (el.type === 'radio' && !el.checked) return;
      var k = el.dataset.k, v = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
      if (d[k] !== v && (k === 'turno_conc_id' || el.type === 'radio')) structural = true;
      d[k] = v;
    });
    return structural;
  }
  /** Revisión en el navegador de los obligatorios (el servidor vuelve a validar todo). */
  function missingFields(tipoId, d) {
    var errs = {};
    ((S.cat.campos || {})[tipoId] || []).forEach(function (f) {
      if (!f.req || f.t === 'auto' || f.t === 'calc' || (f.si && d[f.si[0]] !== f.si[1])) return;
      if (d[f.k] === '' || d[f.k] == null) errs[f.k] = 'Este dato es obligatorio.';
    });
    return errs;
  }
  function bindFields(box, d, ctx, redraw) {
    var upd = function () {
      if (readFields(box, d)) return redraw();
      var srv = srvOf(ctx.srv);
      box.querySelectorAll('input[readonly][id^="f-"]').forEach(function (el) { el.value = calcValue(ctx.tipo, el.id.slice(2), d, ctx, srv); });
    };
    box.addEventListener('input', upd);
    box.addEventListener('change', upd);
  }
  function comLabel(tipoId) {
    var o = (S.cat.comensalesObligatorios || {})[tipoId];
    return o && o !== 'calc' ? o : 'Comensales afectados (estimado)';
  }

  // ---------------- imágenes: reducir a 1600 px JPG en el navegador ----------------
  var MAX_SIDE = 1600, MAX_FILES = 5, MAX_PDF = 5 * 1024 * 1024;
  function readAsBase64(blob) {
    return new Promise(function (ok, bad) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1]); };
      r.onerror = function () { bad(new Error('No se pudo leer el archivo.')); };
      r.readAsDataURL(blob);
    });
  }
  function prepareFile(file) {
    if (file.type === 'application/pdf') {
      if (file.size > MAX_PDF) return Promise.reject(new Error(file.name + ': el PDF pasa de 5 MB.'));
      return readAsBase64(file).then(function (b64) { return { nombre: file.name, tipo: 'application/pdf', data: b64, bytes: file.size }; });
    }
    if (!/^image\/(jpeg|png)$/.test(file.type)) return Promise.reject(new Error(file.name + ': solo fotos JPG o PNG y documentos PDF.'));
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) {
          if (!b) return bad(new Error(file.name + ': no se pudo procesar la foto.'));
          readAsBase64(b).then(function (b64) {
            ok({ nombre: file.name.replace(/\.(png|jpe?g)$/i, '') + '.jpg', tipo: 'image/jpeg', data: b64, bytes: b.size, preview: URL.createObjectURL(b) });
          }, bad);
        }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error(file.name + ': no se pudo abrir la foto.')); };
      img.src = url;
    });
  }
  function fmtBytes(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function filePickers(idp) {
    var touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    return '<div class="row">' + (touch ? '<label class="btn">' + I('camera', 18) + 'Tomar foto<input type="file" id="' + idp + '-cam" accept="image/*" capture="environment" class="sr"></label>' : '') +
      '<label class="btn">' + I('paperclip', 18) + 'Elegir archivos<input type="file" id="' + idp + '-file" accept="image/jpeg,image/png,application/pdf" multiple class="sr"></label></div>';
  }
  function bindPickers(idp, onFiles) {
    [idp + '-cam', idp + '-file'].forEach(function (i) {
      var el = document.getElementById(i);
      if (el) el.onchange = function () { var fs = Array.prototype.slice.call(el.files); el.value = ''; onFiles(fs); };
    });
  }

  // ---------------- Inicio ----------------
  function viewInicio() {
    var canNew = S.me.pantallas.indexOf('nueva') >= 0;
    var k = function (id, ic, tone, label, sub) {
      return '<div class="card kpi"><div class="k-top"><span class="l">' + label + '</span><span class="k-ic ' + tone + '">' + I(ic, 18) + '</span></div>' +
        '<span class="v" id="' + id + '"><span class="skel" style="display:inline-block;width:48px;height:28px"></span></span><span class="s">' + sub + '</span></div>';
    };
    view(head('Hola, ' + esc((S.me.nombre || S.me.correo).split(' ')[0]), 'Resumen del servicio de comedor · ' + esc(S.plant ? plantName(S.plant) : 'todas tus plantas'),
      canNew ? '<a class="btn pri" href="#nueva">' + I('circle-plus', 18) + 'Nueva incidencia</a>' : '') +
      '<div class="grid g4">' +
      k('k-ab', 'inbox', 'blue', 'Incidencias abiertas', 'Registradas, sin cerrar') +
      k('k-cr', 'flame', 'bad', 'Críticas abiertas', 'Comensales sin comida o malestar') +
      k('k-me', 'calendar-days', 'warn', 'Registradas este mes', 'Por fecha de detección') +
      k('k-ce', 'circle-check', 'ok', 'Cerradas este mes', 'Con nota de cierre') + '</div>' +
      '<div class="grid g2"><div class="card"><div class="card-h"><div><h2>' + I('trending-up', 18) + 'Incidencias por mes</h2><p>Últimos 6 meses, por fecha de detección</p></div></div><div id="trend"><div class="loading">Cargando…</div></div></div>' +
      '<div class="card"><div class="card-h"><div><h2>' + I('badge-check', 18) + 'Cumplimiento del proveedor</h2><p>Resultado de auditorías e indicadores</p></div></div>' +
      '<div class="empty sm"><span class="e-ic">' + I('clipboard-check', 22) + '</span><b style="color:var(--navy)">Sin auditorías finalizadas</b><p style="font-size:13px">El cumplimiento se calcula con las auditorías mensuales y los indicadores aprobados.</p></div></div></div>' +
      '<div class="card"><div class="card-h"><div><h2>' + I('list', 18) + 'Incidencias recientes</h2><p>Las últimas registradas en tus plantas</p></div>' +
      (S.me.pantallas.indexOf('seguimiento') >= 0 ? '<a class="btn sm" href="#seguimiento">Ver todas' + I('arrow-right', 16) + '</a>' : '') + '</div>' +
      '<div class="tablewrap" id="recent"><div class="loading">Cargando…</div></div></div>');
    FH.cached('inc.summary', { planta_id: S.plant || '' }, function (d) {
      if (!$('#k-ab')) return;
      $('#k-ab').textContent = d.abiertas; $('#k-cr').textContent = d.criticas_abiertas;
      $('#k-me').textContent = d.registradas_mes; $('#k-ce').textContent = d.cerradas_mes;
      $('#trend').innerHTML = trendChart(d);
      $('#recent').innerHTML = incTable(d.recientes, true);
      bindRows();
    }).catch(function (e) {
      ['#k-ab', '#k-cr', '#k-me', '#k-ce'].forEach(function (s) { if ($(s)) $(s).textContent = '—'; });
      if ($('#trend')) $('#trend').innerHTML = '<p class="err">' + esc(e.message) + '</p>';
      if ($('#recent')) $('#recent').innerHTML = '';
    });
  }
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function trendChart(d) {
    var tot = d.meses.map(function (m) { var o = d.por_mes[m] || {}; return Object.keys(o).reduce(function (s, k) { return s + o[k]; }, 0); });
    var max = Math.max.apply(null, tot);
    if (!max) return '<div class="chart-ph" aria-hidden="true"><i style="height:30%"></i><i style="height:45%"></i><i style="height:38%"></i><i style="height:55%"></i><i style="height:42%"></i><i style="height:50%"></i>' +
      '<div class="ov"><span>La gráfica aparecerá cuando haya incidencias registradas.</span></div></div>';
    return '<div class="bars" role="img" aria-label="Incidencias por mes">' + d.meses.map(function (m, i) {
      var o = d.por_mes[m] || {};
      var tip = MES[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + ': ' + tot[i] + (tot[i] === 1 ? ' incidencia' : ' incidencias') +
        Object.keys(o).map(function (k) { return '\n· ' + catOf(k).nombre + ': ' + o[k]; }).join('');
      return '<div class="bar" title="' + esc(tip) + '" tabindex="0" aria-label="' + esc(tip.replace(/\n/g, ' ')) + '"><span class="bv">' + tot[i] + '</span>' +
        '<i style="height:' + Math.max(tot[i] ? 4 : 0, Math.round(tot[i] / max * 100)) + '%"></i><span class="bl">' + MES[+m.slice(5) - 1] + '</span></div>';
    }).join('') + '</div>';
  }

  /** Tabla de incidencias (Inicio y Seguimiento). */
  function incTable(rows, compact) {
    var h = compact ? ['Folio', 'Planta', 'Tipo', 'Detección', 'Estado'] : ['Folio', 'Planta', 'Detección', 'Servicio', 'Tipo', 'Comensales', 'Reporta', 'Compromiso', 'Estado'];
    return '<table class="inc"><thead><tr>' + h.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        var t = tipoOf(r.tipo_id), s = srvOf(r.servicio_id);
        var tipo = esc(t.nombre) + (r.critica ? ' ' + critBadge() : '');
        var folio = '<a href="#seguimiento/' + encodeURIComponent(r.folio) + '" class="folio">' + esc(r.folio) + '</a>';
        var cells = compact ? [folio, esc(plantName(r.planta_id)), tipo, esc(fmtDate(r.detectada)), pill(r.estado)]
          : [folio, esc(plantName(r.planta_id)), esc(fmtDate(r.detectada)), esc(s.servicio ? s.servicio + ' ' + s.inicio : '—'), tipo, esc(r.comensales_afectados || '—'), esc(r.reporta || '—'), esc(r.fecha_compromiso ? fmtDay(r.fecha_compromiso) : '—'), '<div class="stack">' + pill(r.estado) + alertBadges(r.alertas) + '</div>'];
        return '<tr data-folio="' + esc(r.folio) + '">' + cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
      }).join('') : '<tr><td colspan="' + h.length + '" class="empty-row">' + (compact ? 'Aún no hay incidencias registradas.' : 'No hay incidencias con estos filtros.') + '</td></tr>') + '</tbody></table>';
  }
  function bindRows() {
    $$('tr[data-folio]').forEach(function (tr) { tr.onclick = function (e) { if (e.target.closest('a')) return; location.hash = 'seguimiento/' + encodeURIComponent(tr.dataset.folio); }; });
  }

  // ---------------- Nueva incidencia ----------------
  function newWiz() { return { step: 1, datos: {}, files: [] }; }
  function viewNueva() {
    var w = S.wiz, c = S.cat;
    if (w.done) return viewNuevaDone();
    if (!w.datos) { w.datos = {}; w.files = []; }
    if (!w.pl || !c.plantas.some(function (p) { return p.planta_id === w.pl; })) w.pl = S.plant || (c.plantas[0] && c.plantas[0].planta_id);
    if (!w.det) w.det = nowLocal();
    var srvs = c.servicios.filter(function (s) { return s.planta_id === w.pl; });
    var sug = suggestService(w.pl, w.det);
    if (!w.srvManual) w.srv = sug ? sug.servicio_id : '';
    if (w.srv && !srvs.some(function (s) { return s.servicio_id === w.srv; })) w.srv = '';
    var srv = srvOf(w.srv);
    var tipo = c.tipos.filter(function (x) { return x.tipo_id === w.tipo; })[0];
    var cat = c.categorias.filter(function (x) { return x.categoria_id === w.cat; })[0];
    var steps = [['Paso 1', 'Dónde y cuándo'], ['Paso 2', 'Qué pasó'], ['Paso 3', 'Detalle y evidencia']];
    var body = '';
    if (w.step === 1) {
      var srvHint = w.srvManual ? 'Elegido por ti.' : (sug ? 'Propuesto según la hora de detección. Puedes cambiarlo.' : 'La hora no cae en ningún horario de servicio: elige el servicio afectado.');
      body = '<div class="card-h"><div><h2>Dónde y cuándo</h2><p>Comedor donde ocurrió, servicio afectado y momento de la detección.</p></div></div>' +
        '<div class="form"><div class="field"><label for="n-pl">Planta (comedor)<span class="req">*</span></label><div class="ctl">' + I('map-pin', 18) + '<select id="n-pl">' +
        c.plantas.map(function (p) { return '<option value="' + esc(p.planta_id) + '"' + (p.planta_id === w.pl ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') +
        '</select></div><span class="hint">En fin de semana, registra en el comedor donde se dio el servicio.</span></div>' +
        '<div class="field' + (w.e1 && !w.det ? ' invalid' : '') + '"><label for="n-det">Fecha y hora de detección<span class="req">*</span></label><div class="ctl">' + I('clock', 18) + '<input id="n-det" type="datetime-local" value="' + esc(w.det) + '" max="' + nowLocal() + '"></div>' +
        (w.e1 && !w.det ? ferr('Indica cuándo se detectó.') : '<span class="hint">Por omisión, ahora. Puedes ajustarla hacia atrás.</span>') + '</div>' +
        '<div class="field wide' + (w.e1 && !w.srv ? ' invalid' : '') + '"><label for="n-srv">Servicio<span class="req">*</span></label><div class="ctl">' + I('utensils', 18) + '<select id="n-srv"><option value="">Elige el servicio</option>' +
        srvs.map(function (s) { return '<option value="' + esc(s.servicio_id) + '"' + (s.servicio_id === w.srv ? ' selected' : '') + '>' + esc(s.servicio + ' · ' + s.inicio + '–' + s.fin + ' · ' + s.turno_esquema + ' · ' + s.dias_operacion) + '</option>'; }).join('') +
        '</select></div>' + (w.e1 && !w.srv ? ferr('Elige el servicio afectado.') : '<span class="hint">' + srvHint + '</span>') + '</div>' +
        '<div class="field"><label for="n-tu">Turno</label><input id="n-tu" readonly value="' + esc(srv.turno_esquema || '—') + '"><span class="hint">Se toma del servicio.</span></div>' +
        '<div class="field"><label for="n-rep">Reporta</label><input id="n-rep" readonly value="' + esc(S.me.nombre || S.me.correo) + '"></div></div>';
    } else if (w.step === 2) {
      body = '<div class="sub-h"><div><h2>Categoría</h2><p class="muted" style="font-size:13px;margin-top:2px">Elige el área del incumplimiento.</p></div></div><div class="chips" role="radiogroup" aria-label="Categoría">' + manualCats().map(function (k) {
        var n = c.tipos.filter(function (t) { return t.categoria_id === k.categoria_id; }).length;
        return '<button type="button" role="radio" aria-checked="' + (w.cat === k.categoria_id) + '" class="chip' + (w.cat === k.categoria_id ? ' on' : '') + '" data-cat="' + esc(k.categoria_id) + '"><span class="c-ic">' + I(CAT_ICON[k.categoria_id] || 'circle-alert', 18) + '</span><span class="c-t"><b>' + esc(k.nombre) + '</b><small>' + n + (n === 1 ? ' tipo' : ' tipos') + '</small></span><span class="tick">' + I('check', 12) + '</span></button>';
      }).join('') + '</div>' + (w.cat ? '<div class="sub-h"><div><h2>Tipo de incumplimiento</h2><p class="muted" style="font-size:13px;margin-top:2px">' + esc(cat.nombre) + '</p></div></div><div class="chips" role="radiogroup" aria-label="Tipo de incumplimiento">' +
        c.tipos.filter(function (t) { return t.categoria_id === w.cat; }).map(function (t) {
          return '<button type="button" role="radio" aria-checked="' + (w.tipo === t.tipo_id) + '" class="chip tipo' + (w.tipo === t.tipo_id ? ' on' : '') + '" data-tipo="' + esc(t.tipo_id) + '"><span class="c-t"><b>' + esc(t.nombre) + '</b>' +
            (t.critico === 'Sí' ? '<span>' + critBadge() + '</span>' : '') + '</span><span class="tick">' + I('check', 12) + '</span></button>';
        }).join('') + '</div>' : '') + (w.e2 && !w.tipo ? '<p class="ferr" style="margin-top:12px;color:var(--bad);display:flex;gap:6px;align-items:center">' + I('circle-alert', 14) + 'Elige la categoría y el tipo para continuar.</p>' : '');
    } else {
      if (w.tipo === 'TIP-07' && !w.datos.turno_conc_id) { var tu = suggestTurno(w.pl, w.det); if (tu) w.datos.turno_conc_id = tu.turno_conc_id; }
      var errs = {};
      Object.keys(w.e3 || {}).forEach(function (k) {   // solo los que siguen vacíos
        var empty = k === 'descripcion' ? String(w.desc || '').trim().length < 5 : k === 'comensales' ? (w.com === '' || w.com == null) : (w.datos[k] === '' || w.datos[k] == null);
        if (empty) errs[k] = w.e3[k];
      });
      var calcCom = (S.cat.comensalesObligatorios || {})[w.tipo] === 'calc';
      var comReq = (S.cat.comensalesObligatorios || {})[w.tipo] && !calcCom;
      body = '<div class="card-h"><div><h2>Detalle y evidencia</h2><p>Describe lo que pasó y completa los datos de este tipo.</p></div>' + (tipo.critico === 'Sí' ? critBadge() : '') + '</div>' +
        '<div class="summary"><div><span>' + I('map-pin', 14) + 'Planta</span><b>' + esc(plantName(w.pl)) + '</b></div><div><span>' + I('utensils', 14) + 'Servicio</span><b>' + esc(srv.servicio ? srv.servicio + ' · ' + srv.inicio + '–' + srv.fin : '—') + '</b></div>' +
        '<div><span>' + I('clock', 14) + 'Detección</span><b>' + esc(fmtDate(w.det)) + '</b></div><div><span>' + I(CAT_ICON[w.cat] || 'circle-alert', 14) + 'Tipo</span><b>' + esc(tipo.nombre) + '</b></div></div>' +
        '<div class="sub-h"><h3>Información del incidente</h3></div><div class="form" id="n-fields">' +
        '<div class="field wide' + (errs.descripcion ? ' invalid' : '') + '"><label for="n-desc">Descripción de lo ocurrido<span class="req">*</span></label><textarea id="n-desc" rows="3" maxlength="2000" placeholder="Qué se observó, dónde y a quién afectó.">' + esc(w.desc || '') + '</textarea>' + ferr(errs.descripcion) + '</div>' +
        (calcCom ? '' : '<div class="field' + (errs.comensales ? ' invalid' : '') + '"><label for="n-com">' + esc(comLabel(w.tipo)) + (comReq ? '<span class="req">*</span>' : '') + '</label><input id="n-com" type="number" min="0" step="1" inputmode="numeric" value="' + esc(w.com == null ? '' : w.com) + '">' + ferr(errs.comensales) + '</div>') +
        fieldsHtml(w.tipo, w.datos, { pl: w.pl, srv: w.srv, det: w.det }, errs) + '</div>' +
        '<div class="sub-h"><h3>Evidencia</h3><span class="muted" style="font-size:12.5px">Opcional · hasta ' + MAX_FILES + ' archivos</span></div>' +
        '<div class="drop" id="n-drop">' + I('camera', 24) + '<b style="color:var(--fg-2)">Fotos JPG o PNG, o documentos PDF (hasta 5 MB)</b><span style="font-size:12.5px">Las fotos se reducen antes de enviarse. Puedes arrastrarlas aquí.</span>' + filePickers('n') + '</div>' +
        '<div id="n-files">' + filesList(w.files) + '</div>' +
        '<div id="n-st"></div>';
    }
    var last = w.step === 3;
    view(head('Nueva incidencia', 'Registra un incumplimiento solo cuando ocurre.') +
      '<div class="card"><ol class="stepper">' + steps.map(function (s, i) {
        var st = w.step === i + 1 ? 'on' : (w.step > i + 1 ? 'done' : '');
        return '<li class="' + st + '"' + (st === 'on' ? ' aria-current="step"' : '') + '><span class="dot">' + (st === 'done' ? I('check', 18) : (i + 1)) + '</span><span class="st-t"><span>' + s[0] + '</span><b>' + s[1] + '</b></span></li>';
      }).join('') + '</ol><p class="st-mob">Paso ' + w.step + ' de 3 · <b>' + steps[w.step - 1][1] + '</b></p></div>' +
      '<div class="card">' + body + '<div class="wiz-foot"><button class="btn" id="w-back" type="button"' + (w.step === 1 ? ' disabled' : '') + '>' + I('arrow-left', 18) + 'Atrás</button>' +
      '<span class="prog">Paso ' + w.step + ' de 3</span>' +
      (last ? '<button class="btn pri" id="w-next" type="button">' + I('check', 18) + 'Registrar incidencia</button>'
        : '<button class="btn pri" id="w-next" type="button">Continuar' + I('arrow-right', 18) + '</button>') + '</div></div>');
    var pl = $('#n-pl'); if (pl) pl.onchange = function (e) { w.pl = e.target.value; w.srvManual = false; w.datos = {}; viewNueva(); };
    var sv = $('#n-srv'); if (sv) sv.onchange = function (e) { w.srv = e.target.value; w.srvManual = !!w.srv; viewNueva(); };
    var dt = $('#n-det'); if (dt) dt.onchange = function (e) { w.det = e.target.value; w.datos.turno_conc_id = ''; viewNueva(); };
    $$('[data-cat]').forEach(function (b) { b.onclick = function () { if (w.cat !== b.dataset.cat) w.tipo = null; w.cat = b.dataset.cat; viewNueva(); }; });
    $$('[data-tipo]').forEach(function (b) { b.onclick = function () { if (w.tipo !== b.dataset.tipo) { w.datos = {}; w.e3 = null; } w.tipo = b.dataset.tipo; viewNueva(); }; });
    if (last) {
      var box = $('#n-fields');
      var keep = function () { w.desc = $('#n-desc').value; var cm = $('#n-com'); if (cm) w.com = cm.value; };
      var clearErr = function (e) {
        var fd = e.target.closest && e.target.closest('.field.invalid'); if (!fd) return;
        fd.classList.remove('invalid'); var fe = fd.querySelector('.ferr'); if (fe) fe.remove();
      };
      box.addEventListener('input', keep);
      box.addEventListener('input', clearErr);
      box.addEventListener('change', clearErr);
      bindFields(box, w.datos, { pl: w.pl, srv: w.srv, det: w.det, tipo: w.tipo }, function () { keep(); viewNueva(); });
      bindPickers('n', addFiles);
      var drop = $('#n-drop');
      drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = function () { drop.classList.remove('over'); };
      drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('over'); addFiles(Array.prototype.slice.call(e.dataTransfer.files)); };
      bindFileList();
    }
    $('#w-back').onclick = function () { w.step--; viewNueva(); };
    $('#w-next').onclick = function () {
      if (w.step === 1) { w.e1 = true; if (!w.det || !w.srv) return viewNueva(); }
      if (w.step === 2) { w.e2 = true; if (!w.tipo) return viewNueva(); }
      if (w.step < 3) { w.step++; viewNueva(); window.scrollTo(0, 0); return; }
      submitIncident();
    };
  }
  function filesList(files) {
    if (!files.length) return '';
    return '<ul class="files">' + files.map(function (f, i) {
      return '<li class="' + (f.estado === 'error' ? 'bad' : '') + '">' + (f.preview ? '<img src="' + f.preview + '" alt="">' : '<span class="fi">' + I('file-text', 22) + '</span>') +
        '<div class="fmeta"><b>' + esc(f.nombre) + '</b><span>' + fmtBytes(f.bytes) + (f.estado === 'ok' ? ' · subida' : f.estado === 'error' ? ' · no se subió' : '') + '</span>' +
        '<label class="check sm"><input type="checkbox" data-int="' + i + '"' + (f.interna ? ' checked' : '') + (f.estado ? ' disabled' : '') + '><span>Interna (no la verá el concesionario)</span></label></div>' +
        (f.estado ? '' : '<button type="button" class="iconbtn" data-rm="' + i + '" aria-label="Quitar ' + esc(f.nombre) + '">' + I('x', 18) + '</button>') + '</li>';
    }).join('') + '</ul>';
  }
  function bindFileList() {
    var w = S.wiz;
    $$('[data-rm]').forEach(function (b) { b.onclick = function () { w.files.splice(+b.dataset.rm, 1); $('#n-files').innerHTML = filesList(w.files); bindFileList(); }; });
    $$('[data-int]').forEach(function (b) { b.onchange = function () { w.files[+b.dataset.int].interna = b.checked; }; });
  }
  function addFiles(list) {
    var w = S.wiz, st = $('#n-st');
    var room = MAX_FILES - w.files.length;
    if (list.length > room) { st.innerHTML = '<p class="err">' + I('circle-alert', 14) + ' Al registrar puedes adjuntar hasta ' + MAX_FILES + ' archivos; después puedes agregar más desde el detalle.</p>'; list = list.slice(0, Math.max(room, 0)); }
    else st.innerHTML = '';
    list.reduce(function (p, f) {
      return p.then(function () { return prepareFile(f); }).then(function (x) { w.files.push(x); }, function (e) { st.innerHTML += '<p class="err">' + esc(e.message) + '</p>'; });
    }, Promise.resolve()).then(function () { if ($('#n-files')) { $('#n-files').innerHTML = filesList(w.files); bindFileList(); } });
  }
  function submitIncident() {
    var w = S.wiz, errs = missingFields(w.tipo, w.datos);
    w.desc = $('#n-desc').value; var cm = $('#n-com'); if (cm) w.com = cm.value;
    if (String(w.desc).trim().length < 5) errs.descripcion = 'Describe brevemente lo que pasó.';
    var o = (S.cat.comensalesObligatorios || {})[w.tipo];
    if (o && o !== 'calc' && (w.com === '' || w.com == null)) errs.comensales = 'Este dato es obligatorio.';
    if (Object.keys(errs).length) { w.e3 = errs; viewNueva(); var f = $('.invalid input, .invalid select, .invalid textarea'); if (f) f.focus(); return; }
    w.e3 = null;
    var btn = $('#w-next'); btn.disabled = true; $('#w-back').disabled = true;
    btn.innerHTML = 'Guardando…';
    w.rid = w.rid || FH.uuid();   // el mismo identificador si se reintenta: no duplica el folio
    var p = w.folio ? Promise.resolve({ folio: w.folio }) : FH.call('inc.create', {
      planta_id: w.pl, servicio_id: w.srv, tipo_id: w.tipo, detectada: w.det, descripcion: w.desc,
      comensales_afectados: w.com === '' || w.com == null ? '' : Number(w.com), datos: w.datos
    }, { write: true, requestId: w.rid });
    p.then(function (r) {
      w.folio = r.folio;
      var pend = w.files.filter(function (f) { return f.estado !== 'ok'; });
      return pend.reduce(function (chain, f, i) {
        return chain.then(function () {
          btn.innerHTML = 'Subiendo archivo ' + (i + 1) + ' de ' + pend.length + '…';
          f.rid = f.rid || FH.uuid();
          return FH.call('inc.evidence.add', { folio: w.folio, nombre: f.nombre, data: f.data, interna: !!f.interna }, { write: true, requestId: f.rid })
            .then(function () { f.estado = 'ok'; }, function (e) { f.estado = 'error'; f.error = e.message; });
        });
      }, Promise.resolve());
    }).then(function () { w.done = true; viewNueva(); window.scrollTo(0, 0); })
      .catch(function (e) {
        if (e.code !== 'NETWORK') w.rid = null;
        btn.disabled = false; $('#w-back').disabled = false; btn.innerHTML = I('check', 18) + 'Registrar incidencia';
        $('#n-st').innerHTML = '<div class="alert" role="alert">' + I('circle-alert', 18) + '<span>' + esc(e.message) + '</span></div>';
      });
  }
  function viewNuevaDone() {
    var w = S.wiz, bad = w.files.filter(function (f) { return f.estado === 'error'; });
    view(head('Nueva incidencia', 'Registra un incumplimiento solo cuando ocurre.') +
      '<div class="card done-card"><span class="e-ic ok">' + I('circle-check', 30) + '</span><h2>Incidencia registrada</h2>' +
      '<p class="muted">Folio</p><p class="folio-big">' + esc(w.folio) + '</p>' +
      '<p class="muted">' + esc(tipoOf(w.tipo).nombre) + ' · ' + esc(plantName(w.pl)) + ' · ' + esc(fmtDate(w.det)) + '</p>' +
      (w.files.length && !bad.length ? '<p class="muted">' + w.files.length + (w.files.length === 1 ? ' archivo adjunto.' : ' archivos adjuntos.') + '</p>' : '') +
      (bad.length ? '<div class="note warn" style="text-align:left">' + I('triangle-alert', 18) + '<div><b>' + bad.length + (bad.length === 1 ? ' archivo no se subió' : ' archivos no se subieron') + '</b>Puedes agregarlos desde el detalle del folio. ' + esc(bad[0].error || '') + '</div></div>' : '') +
      '<div class="note" style="text-align:left">' + I('info', 18) + '<div><b>Aviso al concesionario</b>Food Track enviará el aviso por correo al comedor de esta planta en los próximos minutos. Puedes ver el estado del envío en el detalle del folio.</div></div>' +
      '<div class="row" style="justify-content:center"><a class="btn pri" href="#seguimiento/' + encodeURIComponent(w.folio) + '">' + I('file-text', 18) + 'Ver detalle</a>' +
      '<button class="btn" id="n-again" type="button">' + I('circle-plus', 18) + 'Registrar otra</button></div></div>');
    $('#n-again').onclick = function () { var pl = w.pl; S.wiz = newWiz(); S.wiz.pl = pl; viewNueva(); };
  }

  // ---------------- Seguimiento ----------------
  function isoDay(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function viewSeguimiento(v, arg) {
    if (arg) return viewDetalle(arg);
    var f = S.seg = S.seg || { estado: '', alerta: '', cat: '', tipo: '', desde: isoDay(new Date(Date.now() - 90 * 864e5)), hasta: '', q: '', crit: false };
    var c = S.cat;
    var opt = function (val, label, cur) { return '<option value="' + esc(val) + '"' + (val === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; };
    view(head('Seguimiento', 'Incidencias registradas en ' + esc(S.plant ? plantName(S.plant) : 'tus plantas'),
      '<div class="row">' + (S.me.pantallas.indexOf('nueva') >= 0 ? '<a class="btn" href="#nueva">' + I('circle-plus', 18) + 'Nueva</a>' : '') +
      '<button class="btn" id="s-csv" type="button">' + I('download', 18) + 'Exportar CSV</button></div>') +
      '<div class="card"><div class="filters">' +
      '<div class="field"><label for="s-q">Folio</label><div class="ctl">' + I('search', 18) + '<input id="s-q" type="search" placeholder="Buscar folio" value="' + esc(f.q) + '"></div></div>' +
      '<div class="field"><label for="s-es">Estado</label><select id="s-es">' + opt('', 'Todos', f.estado) + opt('abiertas', 'Abiertas', f.estado) + ['Registrada', 'Respondida', 'Solución reportada', 'Cerrada'].concat(S.me.permisos.indexOf('*') >= 0 ? ['Cancelada'] : []).map(function (e) { return opt(e, e, f.estado); }).join('') + '</select></div>' +
      '<div class="field"><label for="s-al">Requiere atención</label><select id="s-al">' + opt('', 'Sin filtro', f.alerta) + ALERTAS.map(function (a) { return opt(a[0], a[1], f.alerta); }).join('') + '</select></div>' +
      '<div class="field"><label for="s-ca">Categoría</label><select id="s-ca">' + opt('', 'Todas', f.cat) + c.categorias.map(function (k) { return opt(k.categoria_id, k.nombre, f.cat); }).join('') + '</select></div>' +
      '<div class="field"><label for="s-ti">Tipo</label><select id="s-ti">' + opt('', 'Todos', f.tipo) + c.tipos.filter(function (t) { return !f.cat || t.categoria_id === f.cat; }).map(function (t) { return opt(t.tipo_id, t.nombre, f.tipo); }).join('') + '</select></div>' +
      '<div class="field"><label for="s-de">Desde</label><input id="s-de" type="date" value="' + esc(f.desde) + '"></div>' +
      '<div class="field"><label for="s-ha">Hasta</label><input id="s-ha" type="date" value="' + esc(f.hasta) + '"></div>' +
      '<label class="check" style="align-self:end;padding-bottom:10px"><input id="s-cr" type="checkbox"' + (f.crit ? ' checked' : '') + '><span>Solo críticas</span></label>' +
      '</div></div>' +
      '<div class="card"><div class="card-h"><div><h2 id="s-count">Cargando…</h2></div></div><div class="tablewrap" id="s-tbl"><div class="loading">Cargando…</div></div></div>');
    var load = function () {
      FH.cached('inc.list', { planta_id: S.plant || '', estado: f.estado, canceladas: f.estado === 'Cancelada', alerta: f.alerta, categoria_id: f.cat, tipo_id: f.tipo, desde: f.desde, hasta: f.hasta, critica: f.crit }, function (d) {
        S.segRows = d.rows;
        draw(d);
      }).catch(function (e) { if ($('#s-tbl')) $('#s-tbl').innerHTML = '<p class="err" style="padding:16px">' + esc(e.message) + '</p>'; });
    };
    var draw = function (d) {
      if (!$('#s-tbl')) return;
      var q = f.q.trim().toUpperCase();
      var rows = S.segRows.filter(function (r) { return !q || r.folio.toUpperCase().indexOf(q) >= 0; });
      $('#s-count').textContent = rows.length + (rows.length === 1 ? ' incidencia' : ' incidencias');
      $('#s-tbl').innerHTML = incTable(rows) + (d && d.truncado ? '<p class="muted" style="padding:12px 16px">Se muestran las ' + rows.length + ' más recientes de ' + d.total + '. Acota las fechas para ver el resto.</p>' : '');
      bindRows();
    };
    var on = function (id, key, reload, fn) { $(id).addEventListener(id === '#s-q' ? 'input' : 'change', function (e) { f[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (fn) fn(); if (reload) load(); else draw(); }); };
    on('#s-q', 'q', false);
    on('#s-es', 'estado', true);
    on('#s-al', 'alerta', true);
    on('#s-ca', 'cat', false, function () { f.tipo = ''; viewSeguimiento(); });
    on('#s-ti', 'tipo', true);
    on('#s-de', 'desde', true);
    on('#s-ha', 'hasta', true);
    on('#s-cr', 'crit', true);
    $('#s-csv').onclick = exportCsv;
    if (!$('#s-ca').dataset.skip) load();
  }
  function exportCsv() {
    var q = (S.seg.q || '').trim().toUpperCase();
    var rows = (S.segRows || []).filter(function (r) { return !q || r.folio.toUpperCase().indexOf(q) >= 0; });
    var cell = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var lines = [['Folio', 'Planta', 'Día operativo', 'Detección', 'Registro', 'Servicio', 'Turno', 'Categoría', 'Tipo', 'Crítica', 'Comensales afectados', 'Reporta', 'Estado', 'Fecha compromiso vigente', 'Requiere atención', 'Cierre']];
    rows.forEach(function (r) {
      var s = srvOf(r.servicio_id);
      lines.push([r.folio, plantName(r.planta_id), r.dia_operativo, String(r.detectada).slice(0, 16).replace('T', ' '), String(r.registrada).slice(0, 16).replace('T', ' '),
        s.servicio ? s.servicio + ' ' + s.inicio + '-' + s.fin : '', r.turno, catOf(r.categoria_id).nombre, tipoOf(r.tipo_id).nombre, r.critica ? 'Sí' : 'No',
        r.comensales_afectados, r.reporta, r.estado, r.fecha_compromiso || '', ALERTAS.filter(function (x) { return r.alertas && r.alertas[x[0]]; }).map(function (x) { return x[1]; }).join('; '), String(r.cerrada || '').slice(0, 16).replace('T', ' ')]);
    });
    var csv = '﻿' + lines.map(function (l) { return l.map(cell).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'FoodTrack_incidencias_' + isoDay(new Date()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // ---------------- Detalle del folio ----------------
  var ACC = { registro: 'Registró la incidencia', nota: 'Nota', afectacion: 'Actualizó la afectación', reclasificar: 'Reclasificó', cierre: 'Cerró la incidencia',
    cancelacion: 'Canceló el registro', edicion: 'Corrigió el registro', evidencia: 'Agregó evidencia', 'evidencia.retirada': 'Retiró evidencia',
    respuesta: 'Respondió', compromiso: 'Fecha compromiso', comentario: 'Comentario del concesionario', 'prorroga.solicitud': 'Pidió prórroga',
    'prorroga.aprobada': 'Aprobó la prórroga', 'prorroga.rechazada': 'Rechazó la prórroga', solucion: 'Reportó la solución',
    'solucion.aceptada': 'Validó la solución y cerró', 'solucion.rechazada': 'No aceptó la solución', aviso: 'Correo enviado', enlace: 'Pidió enlace nuevo para el concesionario' };
  var AVISO = { nuevo: 'Aviso de la incidencia al concesionario', recordatorio_respuesta: 'Recordatorio por falta de respuesta', recordatorio_compromiso: 'Recordatorio de la fecha compromiso',
    respuesta_coordinador: 'Aviso de la respuesta al coordinador', prorroga_resultado: 'Resultado de la prórroga', validacion_resultado: 'Resultado de la validación', cerrada: 'Aviso de cierre', enlace_nuevo: 'Enlace nuevo', anulada: 'Aviso de registro por error' };
  function actorName(a) { return a === 'concesionario' ? 'Concesionario' : a === 'sistema' ? 'Food Track' : a; }
  var EDIT_CAMPO = { planta_id: 'Planta', servicio_id: 'Servicio', tipo_id: 'Tipo', detectada: 'Detección', descripcion: 'Descripción', comensales_afectados: 'Comensales afectados', folio: 'Folio' };
  var CAMPO = { faltantes: 'Faltantes', comensales_afectados: 'Comensales afectados', tipo_id: 'Tipo', estado: 'Estado', fecha_compromiso: 'Fecha compromiso' };
  /** Tarjeta del concesionario: aviso, respuesta, compromisos y solución. */
  function provCard(d) {
    var a = d.alertas || {};
    var resp = d.respuestas.filter(function (x) { return x.tipo === 'respuesta'; })[0];
    var st = '';
    if (!d.notificada && d.estado === 'Registrada') st = '<div class="note">' + I('info', 18) + '<div><b>Sin aviso por correo</b>Este folio no se ha enviado al concesionario. Si hace falta, usa "Enviar enlace nuevo".</div></div>';
    else if (d.estado === 'Registrada') st = '<div class="note' + (a.sin_respuesta ? ' warn' : '') + '">' + I(a.sin_respuesta ? 'clock-alert' : 'mail', 18) + '<div><b>' + (a.sin_respuesta ? 'Sin respuesta en el plazo' : 'Esperando respuesta') + '</b>Aviso enviado ' + esc(fmtDate(d.notificada)) + '. Plazo: ' + esc(fmtDate(a.limite_respuesta)) + '.</div></div>';
    var rows = [];
    if (d.notificada) rows.push(['Aviso enviado', esc(fmtDate(d.notificada))]);
    if (d.primera_respuesta) rows.push(['Primera respuesta', esc(fmtDate(d.primera_respuesta)) + (a.sin_respuesta ? ' <span class="pill p-ven">Fuera de plazo</span>' : '')]);
    if (d.enlace && d.enlace.ultimo_uso) rows.push(['Último acceso al enlace', esc(fmtDate(d.enlace.ultimo_uso))]);
    var comp = d.compromisos.length ? '<div class="sub-h"><h3>Fechas compromiso</h3></div><div class="tablewrap"><table class="ev"><thead><tr><th>#</th><th>Fecha</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>' +
      d.compromisos.map(function (c) {
        var cls = { Original: 'p-reg', Pendiente: 'p-sol', Aprobada: 'p-cer', Rechazada: 'p-ven' }[c.estado] || 'p-neu';
        return '<tr><td>' + c.numero + '</td><td>' + esc(fmtDay(c.fecha)) + (c.fecha === d.fecha_compromiso && c.estado !== 'Rechazada' && c.estado !== 'Pendiente' ? ' <span class="muted">(vigente)</span>' : '') + '</td><td><span class="pill ' + cls + '">' + esc(c.estado === 'Original' ? 'Original' : 'Prórroga ' + c.estado.toLowerCase()) + '</span></td><td>' +
          (c.motivo ? '<span class="pre">' + esc(c.motivo) + '</span>' : '') + (c.nota ? '<br><span class="muted">' + esc(c.nota) + '</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '';
    var items = d.respuestas.filter(function (x) { return x.tipo !== 'respuesta'; }).slice().reverse().map(function (x) {
      var t = { comentario: 'Comentario', solucion: 'Solución reportada', validacion: x.datos && x.datos.resultado === 'aceptada' ? 'Solución validada' : 'Solución no aceptada' }[x.tipo] || x.tipo;
      return '<li><span class="tl-dot"></span><div><b>' + esc(t) + '</b><span class="muted"> · ' + esc(x.autor) + ' · ' + esc(fmtDate(x.fecha)) + '</span>' + (x.texto ? '<p class="pre">' + esc(x.texto) + '</p>' : '') + '</div></li>';
    }).join('');
    return '<div class="card"><div class="card-h"><div><h2>' + I('building-2', 18) + 'Concesionario</h2><p>Lo que responde desde su enlace. No puede cambiar el reporte.</p></div></div>' + st +
      (rows.length ? '<dl class="dl">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' : '') +
      (resp ? '<div class="sub-h"><h3>Respuesta</h3></div><dl class="dl"><dt>Causa</dt><dd class="pre">' + esc(resp.causa) + '</dd><dt>Acción correctiva</dt><dd class="pre">' + esc(resp.accion) + '</dd><dt>Responsable</dt><dd>' + esc(resp.responsable) + '</dd>' +
        (resp.datos && resp.datos.motivo_ausencia ? '<dt>Motivo de la ausencia</dt><dd>' + esc(resp.datos.motivo_ausencia) + (d.datos.motivo_ausencia && d.datos.motivo_ausencia !== resp.datos.motivo_ausencia ? ' <span class="muted">(Enfermería: ' + esc(d.datos.motivo_ausencia) + ')</span>' : '') + '</dd>' : '') +
        (resp.texto ? '<dt>Comentario</dt><dd class="pre">' + esc(resp.texto) + '</dd>' : '') + '</dl>' : '') +
      comp + (items ? '<div class="sub-h"><h3>Seguimiento</h3></div><ol class="tl">' + items + '</ol>' : '') + '</div>';
  }
  function viewDetalle(folio) {
    view('<div class="loading">Cargando el folio…</div>');
    FH.call('inc.get', { folio: folio }).then(function (d) { S.det = d; drawDetalle(); })
      .catch(function (e) {
        view(head('Folio ' + esc(folio)) + '<div class="empty"><span class="e-ic">' + I('circle-alert', 26) + '</span><h2>No se pudo abrir el folio</h2><p>' + esc(e.message) + '</p>' +
          '<a class="btn" href="#seguimiento">' + I('arrow-left', 18) + 'Volver a Seguimiento</a></div>');
      });
  }
  function drawDetalle() {
    var d = S.det, t = tipoOf(d.tipo_id), s = srvOf(d.servicio_id), defs = (S.cat.campos || {})[d.tipo_id] || [];
    var dl = function (pairs) { return '<dl class="dl">' + pairs.map(function (p) { return '<dt>' + p[0] + '</dt><dd>' + p[1] + '</dd>'; }).join('') + '</dl>'; };
    var datos = defs.filter(function (f) { return d.datos[f.k] !== undefined && d.datos[f.k] !== ''; }).map(function (f) {
      var v = d.datos[f.k];
      if (f.t === 'turno') v = turnoLabel(byId('turnosConcesionario', 'turno_conc_id', v));
      if (f.t === 'puesto') v = puestoName(v);
      if (f.t === 'datetime') v = fmtDate(v);
      if (f.k === 'minutos_retraso') v = v + ' min';
      return [esc(f.l), esc(v)];
    });
    var acts = [
      ['editar', 'pencil', 'Editar registro'],
      ['validar', 'badge-check', 'Validar solución'], ['prorroga', 'calendar-days', 'Resolver prórroga'],
      ['afectacion', 'refresh-cw', 'Actualizar afectación'], ['nota', 'message-square', 'Agregar nota'], ['reclasificar', 'tags', 'Reclasificar'],
      ['cerrar', 'circle-check', 'Cerrar incidencia'], ['enlace', 'mail', 'Enviar enlace nuevo'], ['cancelar', 'ban', 'Cancelar registro'],
      ['eliminar', 'trash-2', 'Eliminar definitivamente']
    ].filter(function (a) { return d.puede[a[0]]; });
    var evs = d.evidencias;
    view('<a href="#seguimiento" class="back">' + I('arrow-left', 16) + 'Seguimiento</a>' +
      head(esc(d.folio) + ' ' + pill(d.estado) + (d.critica ? ' ' + critBadge() : '') + ' ' + alertBadges(d.alertas), esc(t.nombre) + ' · ' + esc(plantName(d.planta_id)) + ' · detectada ' + esc(fmtDate(d.detectada))) +
      (d.estado === 'Cerrada' ? '<div class="note ok">' + I('circle-check', 18) + '<div><b>Cerrada ' + esc(fmtDate(d.cerrada)) + ' por ' + esc(d.cerrada_por || '—') + '</b>' + esc(d.nota_cierre) + '</div></div>' : '') +
      (d.estado === 'Cancelada' ? '<div class="note warn">' + I('ban', 18) + '<div><b>Registro cancelado</b>' + esc(d.motivo_cancelacion) + '</div></div>' : '') +
      (d.auditoria ? '<div class="note">' + I('clipboard-check', 18) + '<div><b>Hallazgo de la auditoría mensual</b>Se generó al finalizar la auditoría de ' + esc(plantName(d.planta_id)) + '. <a href="#auditoria/' + esc(d.auditoria) + '">Ver la auditoría</a></div></div>' : '') +
      '<div class="detail"><div class="col">' +
      '<div class="card"><div class="card-h"><div><h2>' + I('file-text', 18) + 'Reporte original</h2><p>' + I('lock', 13) + ' Las correcciones quedan en la línea de tiempo.</p></div></div>' +
      dl([['Planta', esc(plantName(d.planta_id))], ['Servicio', esc(s.servicio ? s.servicio + ' · ' + s.inicio + '–' + s.fin : '—')], ['Turno', esc(d.turno || '—')],
        ['Detección', esc(fmtDate(d.detectada))], ['Día operativo', esc(fmtDay(d.dia_operativo))], ['Registro', esc(fmtDate(d.registrada)) + ' · ' + esc(d.reporta)],
        ['Categoría', esc(catOf(d.categoria_id).nombre)], ['Tipo', esc(t.nombre) + (d.tipo_original ? ' <span class="muted">(antes: ' + esc(tipoOf(d.tipo_original).nombre) + ')</span>' : '')],
        ['Comensales afectados', esc(d.comensales_afectados || '—')]]) +
      '<div class="sub-h"><h3>Descripción</h3></div><p class="pre">' + esc(d.descripcion) + '</p>' +
      (datos.length ? '<div class="sub-h"><h3>Datos del tipo</h3></div>' + dl(datos) : '') + '</div>' +
      provCard(d) +
      (d.eventos.length ? '<div class="card"><div class="card-h"><div><h2>' + I('users', 18) + 'Afectación</h2><p>Cada cambio de faltantes abre un periodo nuevo.</p></div></div><div class="tablewrap"><table class="ev"><thead><tr><th>Desde</th><th>Hasta</th><th>Puesto</th><th>Faltantes</th></tr></thead><tbody>' +
        d.eventos.map(function (e) { return '<tr><td>' + esc(fmtDate(e.inicio)) + '</td><td>' + (e.fin ? esc(fmtDate(e.fin)) : '<span class="pill p-sol">Vigente</span>') + '</td><td>' + esc(puestoName(e.puesto_id)) + '</td><td>' + esc(e.faltantes) + '</td></tr>'; }).join('') +
        '</tbody></table></div></div>' : '') +
      '<div class="card"><div class="card-h"><div><h2>' + I('image', 18) + 'Evidencia</h2><p>' + (evs.length ? evs.length + (evs.length === 1 ? ' archivo' : ' archivos') : 'Sin archivos') + '</p></div>' +
      (d.puede.evidencia ? filePickers('d') : '') + '</div><div id="d-st"></div>' +
      (evs.length ? '<ul class="thumbs">' + evs.map(function (e) {
        return '<li class="' + (e.retirada ? 'off' : '') + '"><div class="th" data-ev="' + esc(e.evidencia_id) + '">' + (e.tipo === 'application/pdf' ? I('file-text', 28) : '<span class="skel"></span>') + '</div>' +
          '<div class="fmeta"><b>' + esc(e.nombre) + '</b><span>' + esc(fmtDate(e.subida)) + ' · ' + esc(actorName(e.subida_por)) + '</span>' +
          '<span>' + (e.retirada ? '<span class="badge neu">Retirada</span> ' + esc(e.motivo_retiro) : (e.visible_proveedor ? '<span class="badge neu">Visible para el concesionario</span>' : '<span class="badge neu">' + I('eye-off', 12) + 'Interna</span>')) + '</span>' +
          '<span class="row" style="gap:6px">' + (e.tipo === 'application/pdf' ? '<button class="btn sm" data-open="' + esc(e.evidencia_id) + '" type="button">' + I('download', 14) + 'Descargar</button>' : '') +
          (!e.retirada && d.estado !== 'Cancelada' && (e.propia || can('incidencia.cerrar')) ? '<button class="btn sm ghost" data-retire="' + esc(e.evidencia_id) + '" type="button">Retirar</button>' : '') + '</span></div></li>';
      }).join('') + '</ul>' : '<p class="muted" style="font-size:13px">' + (d.puede.evidencia ? 'Agrega fotos JPG o PNG, o documentos PDF.' : '') + '</p>') + '</div>' +
      '</div><div class="col">' +
      (acts.length ? '<div class="card"><div class="card-h"><div><h2>Acciones</h2></div></div><div class="acts">' + acts.map(function (a) {
        return '<button class="btn' + (a[0] === 'cancelar' || a[0] === 'eliminar' ? ' ghost dan' : a[0] === 'validar' || a[0] === 'prorroga' || (a[0] === 'cerrar' && !d.puede.validar) ? ' pri' : '') + '" data-act="' + a[0] + '" type="button">' + I(a[1], 18) + a[2] + '</button>';
      }).join('') + '</div></div>' : '') +
      '<div class="card"><div class="card-h"><div><h2>' + I('history', 18) + 'Línea de tiempo</h2></div></div><ol class="tl">' + d.historial.slice().reverse().map(function (h) {
        var what = ACC[h.accion] || h.accion, extra = '';
        if (h.accion === 'nota') extra = '<p class="pre">' + esc(h.despues) + '</p>';
        else if (h.accion === 'reclasificar' && h.campo === 'tipo_id') extra = '<p>' + esc(tipoOf(h.antes).nombre) + ' → <b>' + esc(tipoOf(h.despues).nombre) + '</b></p>';
        else if (h.accion === 'reclasificar') return '';
        else if (h.accion === 'edicion') {
          var ev = function (v) {
            if (h.campo === 'planta_id') return plantName(v);
            if (h.campo === 'servicio_id') { var sv = srvOf(v); return sv.servicio ? sv.servicio + ' · ' + sv.inicio + '–' + sv.fin : v; }
            if (h.campo === 'tipo_id') return tipoOf(v).nombre;
            if (h.campo === 'detectada') return fmtDate(v);
            return v;
          };
          extra = h.campo === 'datos' ? '<p>Datos del tipo corregidos</p>' : '<p>' + esc(EDIT_CAMPO[h.campo] || h.campo) + ': ' + esc(h.antes ? ev(h.antes) : '—') + ' → <b>' + esc(ev(h.despues)) + '</b></p>';
        }
        else if (h.accion === 'aviso') extra = '<p>' + esc(AVISO[h.campo] || h.campo) + ' · ' + esc(h.despues) + '</p>';
        else if (h.accion === 'comentario' || h.accion === 'enlace') extra = '<p class="pre">' + esc(h.despues || h.antes) + '</p>';
        else if (/^prorroga|^compromiso/.test(h.accion)) extra = '<p>' + esc(h.antes ? fmtDay(h.antes) : '—') + ' → <b>' + esc(fmtDay(h.despues)) + '</b></p>';
        else if (h.accion === 'evidencia' || h.accion === 'evidencia.retirada') extra = '<p>' + esc(h.campo) + (h.despues ? ' · ' + esc(h.despues) : '') + '</p>';
        else if (h.campo && h.accion !== 'cierre' && h.accion !== 'cancelacion') extra = '<p>' + esc(CAMPO[h.campo] || h.campo) + ': ' + esc(h.antes || '—') + ' → <b>' + esc(h.despues) + '</b></p>';
        return '<li><span class="tl-dot"></span><div><b>' + esc(what) + '</b><span class="muted"> · ' + esc(actorName(h.actor)) + ' · ' + esc(fmtDate(h.fecha)) + '</span>' + extra + '</div></li>';
      }).join('') + '</ol></div></div></div>');
    $$('[data-act]').forEach(function (b) { b.onclick = function () { actionModal(b.dataset.act); }; });
    $$('[data-retire]').forEach(function (b) { b.onclick = function () { retireModal(b.dataset.retire); }; });
    $$('[data-open]').forEach(function (b) { b.onclick = function () { openEvidence(b.dataset.open, true); }; });
    if (d.puede.evidencia) bindPickers('d', uploadMore);
    loadThumbs();
  }
  var THUMBS = {};
  function b64Blob(b64, type) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: type }); }
  function loadThumbs() {
    $$('.th[data-ev]').forEach(function (el) {
      var id = el.dataset.ev, e = S.det.evidencias.filter(function (x) { return x.evidencia_id === id; })[0];
      if (!e || e.tipo === 'application/pdf') return;
      var show = function (url) { el.innerHTML = '<button type="button" class="thb" aria-label="Ver ' + esc(e.nombre) + '"><img src="' + url + '" alt="' + esc(e.nombre) + '"></button>'; el.querySelector('button').onclick = function () { photoModal(url, e.nombre); }; };
      if (THUMBS[id]) return show(THUMBS[id]);
      FH.call('inc.evidence.get', { evidencia_id: id }).then(function (r) { THUMBS[id] = URL.createObjectURL(b64Blob(r.data, r.tipo)); show(THUMBS[id]); })
        .catch(function () { el.innerHTML = I('circle-alert', 22); el.title = 'No se pudo cargar'; });
    });
  }
  function openEvidence(id) {
    FH.call('inc.evidence.get', { evidencia_id: id }).then(function (r) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b64Blob(r.data, r.tipo)); a.download = r.nombre;
      document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { toast(e.message); });
  }
  function photoModal(url, name) {
    var bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal photo" role="dialog" aria-label="' + esc(name) + '"><div class="row" style="justify-content:space-between"><b>' + esc(name) + '</b><button class="iconbtn" type="button" aria-label="Cerrar">' + I('x', 20) + '</button></div><img src="' + url + '" alt="' + esc(name) + '"></div>';
    document.body.appendChild(bg);
    var close = function () { bg.remove(); document.removeEventListener('keydown', esc_); };
    var esc_ = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc_);
    bg.onclick = function (e) { if (e.target === bg || e.target.closest('.iconbtn')) close(); };
  }
  function uploadMore(list) {
    var st = $('#d-st');
    st.innerHTML = '<p class="muted">Preparando…</p>';
    var n = 0, errs = [];
    list.reduce(function (p, f) {
      return p.then(function () { return prepareFile(f); }).then(function (x) {
        st.innerHTML = '<p class="muted">Subiendo ' + esc(x.nombre) + '…</p>';
        return FH.call('inc.evidence.add', { folio: S.det.folio, nombre: x.nombre, data: x.data, interna: false }, { write: true }).then(function () { n++; });
      }).catch(function (e) { errs.push(e.message); });
    }, Promise.resolve()).then(function () {
      if (n) toast(n === 1 ? 'Archivo agregado' : n + ' archivos agregados');
      viewDetalle(S.det.folio);
      if (errs.length) setTimeout(function () { if ($('#d-st')) $('#d-st').innerHTML = errs.map(function (m) { return '<p class="err">' + esc(m) + '</p>'; }).join(''); }, 600);
    });
  }

  /** Ventana para una acción. build() devuelve el HTML; collect() el payload o un mensaje de error. */
  function modal(title, html, okLabel, danger, onOk, onMount) {
    var bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = '<form class="modal" role="dialog" aria-modal="true" aria-labelledby="m-t" novalidate><h2 id="m-t">' + title + '</h2><div id="m-body" style="display:flex;flex-direction:column;gap:14px">' + html + '</div>' +
      '<p class="err" id="m-err" role="alert" style="margin:0"></p><div class="row" style="justify-content:flex-end"><button class="btn" type="button" id="m-x">Volver</button>' +
      '<button class="btn ' + (danger ? 'dan' : 'pri') + '" type="submit" id="m-ok">' + okLabel + '</button></div></form>';
    document.body.appendChild(bg);
    var close = function () { bg.remove(); document.removeEventListener('keydown', k); };
    var k = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', k);
    bg.querySelector('#m-x').onclick = close;
    var rid = FH.uuid();
    bg.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var ok = bg.querySelector('#m-ok'); ok.disabled = true;
      bg.querySelector('#m-err').textContent = '';
      Promise.resolve().then(function () { return onOk(rid); }).then(function (msg) { close(); if (msg) toast(msg); if (msg !== null) viewDetalle(S.det.folio); }, function (err) {
        if (err.code !== 'NETWORK') rid = FH.uuid();
        ok.disabled = false;
        bg.querySelector('#m-err').innerHTML = esc(err.message) + (err.code === 'CONFLICT' ? ' <a href="#" id="m-reload">Recargar</a>' : '');
        var rl = bg.querySelector('#m-reload'); if (rl) rl.onclick = function (ev) { ev.preventDefault(); close(); viewDetalle(S.det.folio); };
      });
    };
    if (onMount) onMount(bg);
    var first = bg.querySelector('input:not([readonly]),select,textarea'); if (first) first.focus();
  }
  function textArea(id, label, ph, req) { return '<div class="field"><label for="' + id + '">' + label + (req ? '<span class="req">*</span>' : '') + '</label><textarea id="' + id + '" rows="3" maxlength="2000" placeholder="' + esc(ph || '') + '"></textarea></div>'; }
  function need(v, msg) { if (!String(v || '').trim()) throw { code: 'VALIDATION', message: msg }; return v; }
  function actionModal(acc) {
    var d = S.det, send = function (rid, extra) {
      return FH.call('inc.action', Object.assign({ folio: d.folio, accion: acc, version: d.version }, extra), { write: true, requestId: rid });
    };
    var val = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    if (acc === 'nota') return modal('Agregar nota', textArea('m-tx', 'Nota', 'Lo que observaste o se acordó.', true), 'Guardar nota', false,
      function (rid) { return send(rid, { texto: need(val('m-tx'), 'Escribe la nota.') }).then(function () { return 'Nota agregada'; }); });
    if (acc === 'cerrar') return modal('Cerrar incidencia', '<p class="muted">Cierra la incidencia cuando el problema quedó resuelto. La nota queda en la línea de tiempo.</p>' + textArea('m-tx', 'Nota de cierre', 'Cómo se resolvió.', true), 'Cerrar incidencia', false,
      function (rid) { return send(rid, { texto: need(val('m-tx'), 'Escribe la nota de cierre.') }).then(function () { return 'Incidencia cerrada'; }); });
    if (acc === 'enlace') return modal('Enviar enlace nuevo', '<p class="muted">Los enlaces anteriores de este folio dejan de funcionar y el concesionario recibe uno nuevo por correo en los próximos minutos. Úsalo si se perdió el correo o si el enlace llegó a quien no debía.</p>', 'Enviar enlace nuevo', false,
      function (rid) { return send(rid, {}).then(function () { return 'Enlace nuevo en camino'; }); });
    if (acc === 'prorroga') {
      var pc = d.compromisos.filter(function (c) { return c.estado === 'Pendiente'; })[0] || {};
      return modal('Resolver prórroga', '<div class="summary" style="grid-template-columns:1fr 1fr"><div><span>Fecha vigente</span><b>' + esc(fmtDay(d.fecha_compromiso)) + '</b></div><div><span>Nueva fecha que pide</span><b>' + esc(fmtDay(pc.fecha)) + '</b></div></div>' +
        '<div class="field"><span class="lbl">Motivo del concesionario</span><p class="pre">' + esc(pc.motivo) + '</p></div>' +
        '<div class="field"><span class="lbl">Decisión<span class="req">*</span></span><div class="seg"><label><input type="radio" name="m-dec" value="aprobar"><span>Aprobar</span></label><label><input type="radio" name="m-dec" value="rechazar"><span>Rechazar</span></label></div></div>' +
        textArea('m-tx', 'Comentario', 'Obligatorio si se rechaza; el concesionario lo verá.') + '<p class="muted" style="font-size:12.5px;margin:0">La fecha original no se borra: queda en el historial y el cumplimiento se mide contra ella.</p>', 'Guardar decisión', false,
        function (rid) {
          var dec = (document.querySelector('[name="m-dec"]:checked') || {}).value;
          if (!dec) throw { code: 'VALIDATION', message: 'Elige aprobar o rechazar.' };
          return send(rid, { decision: dec, texto: dec === 'rechazar' ? need(val('m-tx'), 'Escribe el motivo del rechazo.') : val('m-tx') }).then(function () { return dec === 'aprobar' ? 'Prórroga aprobada' : 'Prórroga rechazada'; });
        });
    }
    if (acc === 'validar') {
      var sol = d.respuestas.filter(function (x) { return x.tipo === 'solucion'; }).pop() || {};
      return modal('Validar solución', '<div class="field"><span class="lbl">Lo que reportó el concesionario · ' + esc(fmtDate(sol.fecha)) + '</span><p class="pre">' + esc(sol.texto) + '</p></div>' +
        '<div class="field"><span class="lbl">¿Se verificó en el comedor?<span class="req">*</span></span><div class="seg"><label><input type="radio" name="m-dec" value="aceptar"><span>Sí, cerrar el folio</span></label><label><input type="radio" name="m-dec" value="rechazar"><span>No, regresarla</span></label></div></div>' +
        textArea('m-tx', 'Comentario', 'Obligatorio si no se acepta; el concesionario lo verá.'), 'Guardar', false,
        function (rid) {
          var dec = (document.querySelector('[name="m-dec"]:checked') || {}).value;
          if (!dec) throw { code: 'VALIDATION', message: 'Indica si se acepta la solución.' };
          return send(rid, { decision: dec, texto: dec === 'rechazar' ? need(val('m-tx'), 'Explica por qué no se acepta.') : val('m-tx') }).then(function () { return dec === 'aceptar' ? 'Solución validada; folio cerrado' : 'Solución regresada al concesionario'; });
        });
    }
    if (acc === 'editar') {
      var e = { pl: d.planta_id, det: String(d.detectada).slice(0, 16), srv: d.servicio_id, cat: tipoOf(d.tipo_id).categoria_id, tipo: d.tipo_id,
        datos: JSON.parse(JSON.stringify(d.datos || {})), desc: d.descripcion, com: d.comensales_afectados, tx: '' };
      var ebody = function () {
        var srvs = S.cat.servicios.filter(function (x) { return x.planta_id === e.pl; });
        var calcCom = (S.cat.comensalesObligatorios || {})[e.tipo] === 'calc';
        return '<p class="muted">Corrige lo que se capturó mal. Solo se puede mientras el comedor no ha respondido. Cada cambio queda en el historial.' +
          (e.pl !== d.planta_id ? '</p><div class="note warn">' + I('triangle-alert', 18) + '<div><b>Cambia la planta</b>El folio cambiará a la clave de ' + esc(plantName(e.pl)) + '. El supervisor de ' + esc(plantName(d.planta_id)) + ' recibe un aviso de que fue un error y su enlace deja de funcionar; el de ' + esc(plantName(e.pl)) + ' recibe el aviso de la incidencia.</div></div>' : '</p>') +
          '<div class="form" style="grid-template-columns:1fr 1fr">' +
          '<div class="field"><label for="e-pl">Planta (comedor)<span class="req">*</span></label><select id="e-pl">' + S.cat.plantas.map(function (x) { return '<option value="' + esc(x.planta_id) + '"' + (x.planta_id === e.pl ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="e-det">Fecha y hora de detección<span class="req">*</span></label><input id="e-det" type="datetime-local" value="' + esc(e.det) + '" max="' + nowLocal() + '"></div>' +
          '<div class="field wide"><label for="e-srv">Servicio<span class="req">*</span></label><select id="e-srv"><option value="">Elige el servicio</option>' +
          srvs.map(function (x) { return '<option value="' + esc(x.servicio_id) + '"' + (x.servicio_id === e.srv ? ' selected' : '') + '>' + esc(x.servicio + ' · ' + x.inicio + '–' + x.fin + ' · ' + x.turno_esquema + ' · ' + x.dias_operacion) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="e-ca">Categoría</label><select id="e-ca">' + manualCats().map(function (k) { return '<option value="' + k.categoria_id + '"' + (k.categoria_id === e.cat ? ' selected' : '') + '>' + esc(k.nombre) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="e-ti">Tipo<span class="req">*</span></label><select id="e-ti"><option value="">Elige</option>' + S.cat.tipos.filter(function (t) { return t.categoria_id === e.cat; }).map(function (t) { return '<option value="' + t.tipo_id + '"' + (t.tipo_id === e.tipo ? ' selected' : '') + '>' + esc(t.nombre) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field wide"><label for="e-de">Descripción de lo ocurrido<span class="req">*</span></label><textarea id="e-de" rows="3" maxlength="2000">' + esc(e.desc) + '</textarea></div></div>' +
          (e.tipo ? '<div class="form" id="e-fields" style="grid-template-columns:1fr 1fr">' + (calcCom ? '' : '<div class="field"><label for="e-co">' + esc(comLabel(e.tipo)) + '</label><input id="e-co" type="number" min="0" step="1" value="' + esc(e.com) + '"></div>') +
            fieldsHtml(e.tipo, e.datos, { pl: e.pl, srv: e.srv, det: e.det }) + '</div>' : '') +
          '<div class="field"><label for="e-tx">Qué se corrigió y por qué<span class="req">*</span></label><textarea id="e-tx" rows="2" maxlength="2000" placeholder="Por ejemplo: se registró en la planta equivocada.">' + esc(e.tx) + '</textarea></div>';
      };
      var emount = function (bg) {
        var b = bg.querySelector('#m-body');
        var keep = function () { e.det = b.querySelector('#e-det').value; e.desc = b.querySelector('#e-de').value; e.tx = b.querySelector('#e-tx').value; var co = b.querySelector('#e-co'); if (co) e.com = co.value; };
        var redraw = function () { keep(); b.innerHTML = ebody(); emount(bg); };
        b.querySelector('#e-pl').onchange = function (ev) {
          e.pl = ev.target.value; keep(); var sg = suggestService(e.pl, e.det); e.srv = sg ? sg.servicio_id : '';
          delete e.datos.turno_conc_id; delete e.datos.puesto_id; redraw();
        };
        b.querySelector('#e-srv').onchange = function (ev) { e.srv = ev.target.value; redraw(); };
        b.querySelector('#e-ca').onchange = function (ev) { e.cat = ev.target.value; e.tipo = ''; e.datos = {}; redraw(); };
        b.querySelector('#e-ti').onchange = function (ev) { e.tipo = ev.target.value; e.datos = {}; redraw(); };
        var fb = b.querySelector('#e-fields'); if (fb) bindFields(fb, e.datos, { pl: e.pl, srv: e.srv, tipo: e.tipo }, redraw);
      };
      return modal('Editar ' + esc(d.folio), '', 'Guardar cambios', false,
        function (rid) {
          var b = document.getElementById('m-body');
          e.det = b.querySelector('#e-det').value; e.desc = b.querySelector('#e-de').value; var co = b.querySelector('#e-co');
          if (!e.det) throw { code: 'VALIDATION', message: 'Indica cuándo se detectó.' };
          if (!e.srv) throw { code: 'VALIDATION', message: 'Elige el servicio afectado.' };
          if (!e.tipo) throw { code: 'VALIDATION', message: 'Elige el tipo.' };
          if (String(e.desc || '').trim().length < 5) throw { code: 'VALIDATION', message: 'Describe brevemente lo que pasó.' };
          var miss = missingFields(e.tipo, e.datos); if (Object.keys(miss).length) throw { code: 'VALIDATION', message: 'Completa los datos obligatorios del tipo.' };
          return send(rid, { planta_id: e.pl, detectada: e.det, servicio_id: e.srv, tipo_id: e.tipo, descripcion: e.desc, datos: e.datos,
            comensales_afectados: co && co.value !== '' ? Number(co.value) : undefined, texto: need(b.querySelector('#e-tx').value, 'Escribe qué se corrigió y por qué.') })
            .then(function (res) {
              if (res && res.folio && res.folio !== d.folio) { toast('Planta corregida: ahora es el folio ' + res.folio); location.hash = 'seguimiento/' + encodeURIComponent(res.folio); return null; }
              return 'Registro corregido';
            });
        }, function (bg) { var b = bg.querySelector('#m-body'); b.innerHTML = ebody(); emount(bg); });
    }
    if (acc === 'cancelar') return modal('Cancelar registro', '<div class="note warn">' + I('triangle-alert', 18) + '<div><b>Solo para registros hechos por error</b>El folio desaparecerá de Seguimiento y de los indicadores. Por dentro queda constancia de quién lo canceló, cuándo y por qué.</div></div>' +
      textArea('m-tx', 'Motivo', 'Por ejemplo: se registró dos veces.', true), 'Cancelar registro', true,
      function (rid) { return send(rid, { texto: need(val('m-tx'), 'Escribe el motivo de la cancelación.') }).then(function () { location.hash = 'seguimiento'; toast('Registro cancelado'); return null; }); });
    if (acc === 'eliminar') return modal('Eliminar definitivamente', '<div class="note warn">' + I('triangle-alert', 18) + '<div><b>Esto no se puede deshacer</b>Se borran el folio, su línea de tiempo, las respuestas del comedor y sus fotos. En la bitácora queda quién lo eliminó, cuándo y por qué. El número de folio no se vuelve a usar.</div></div>' +
      textArea('m-tx', 'Motivo', 'Por ejemplo: folio de prueba.', true) +
      '<div class="field"><label for="m-cf">Escribe <b>' + esc(d.folio) + '</b> para confirmar<span class="req">*</span></label><input id="m-cf" autocomplete="off" spellcheck="false"></div>', 'Eliminar definitivamente', true,
      function (rid) {
        if (val('m-cf').trim().toUpperCase() !== d.folio) throw { code: 'VALIDATION', message: 'Escribe el folio ' + d.folio + ' exactamente para confirmar.' };
        return send(rid, { texto: need(val('m-tx'), 'Escribe el motivo de la eliminación.'), confirmar: val('m-cf').trim() }).then(function () { location.hash = 'seguimiento'; toast('Folio eliminado'); return null; });
      });
    if (acc === 'afectacion') {
      var t7 = d.tipo_id === 'TIP-07';
      var html = t7
        ? '<div class="summary" style="grid-template-columns:1fr 1fr"><div><span>Puesto</span><b>' + esc(puestoName(d.datos.puesto_id)) + '</b></div><div><span>Requerido · faltan ahora</span><b>' + esc(d.datos.requerido) + ' · ' + esc(d.datos.faltantes) + '</b></div></div>' +
          '<div class="form" style="grid-template-columns:1fr 1fr"><div class="field"><label for="m-pr">Personal presente<span class="req">*</span></label><input id="m-pr" type="number" min="0" max="' + esc(d.datos.requerido) + '" step="1" inputmode="numeric" value="' + esc(d.datos.presentes) + '"><span class="hint">Faltantes: <b id="m-fa">' + esc(d.datos.faltantes) + '</b></span></div>' +
          '<div class="field"><label for="m-de">Desde</label><input id="m-de" type="datetime-local" value="' + nowLocal() + '" max="' + nowLocal() + '"><span class="hint">Cuándo cambió.</span></div></div>'
        : '<div class="field"><label for="m-co">' + esc(comLabel(d.tipo_id)) + '</label><input id="m-co" type="number" min="0" step="1" inputmode="numeric" value="' + esc(d.comensales_afectados) + '"></div>';
      return modal('Actualizar afectación', '<p class="muted">Si el problema sigue, actualiza este mismo folio en lugar de registrar otro.</p>' + html + textArea('m-tx', 'Comentario', 'Opcional.'), 'Guardar cambio', false,
        function (rid) {
          var x = { texto: val('m-tx') };
          if (t7) { x.presentes = need(val('m-pr'), 'Indica el personal presente.') === '' ? '' : Number(val('m-pr')); x.desde = val('m-de'); } else x.comensales_afectados = val('m-co') === '' ? '' : Number(val('m-co'));
          return send(rid, x).then(function () { return 'Afectación actualizada'; });
        }, function (bg) { var pr = bg.querySelector('#m-pr'); if (pr) pr.oninput = function () { bg.querySelector('#m-fa').textContent = pr.value === '' ? '—' : Math.max(Number(d.datos.requerido) - Number(pr.value), 0); }; });
    }
    if (acc === 'reclasificar') {
      var r = { cat: '', tipo: '', datos: {} };
      var body = function () {
        return '<p class="muted">Tipo actual: <b>' + esc(tipoOf(d.tipo_id).nombre) + '</b>. El historial guarda el tipo anterior y la incidencia cuenta solo en el nuevo.</p>' +
          '<div class="form" style="grid-template-columns:1fr 1fr"><div class="field"><label for="m-ca">Categoría</label><select id="m-ca"><option value="">Elige</option>' + manualCats().map(function (k) { return '<option value="' + k.categoria_id + '"' + (k.categoria_id === r.cat ? ' selected' : '') + '>' + esc(k.nombre) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="m-ti">Nuevo tipo<span class="req">*</span></label><select id="m-ti"><option value="">Elige</option>' + S.cat.tipos.filter(function (t) { return t.categoria_id === r.cat && t.tipo_id !== d.tipo_id; }).map(function (t) { return '<option value="' + t.tipo_id + '"' + (t.tipo_id === r.tipo ? ' selected' : '') + '>' + esc(t.nombre) + '</option>'; }).join('') + '</select></div></div>' +
          (r.tipo ? '<div class="form" id="m-fields" style="grid-template-columns:1fr 1fr">' + ((S.cat.comensalesObligatorios || {})[r.tipo] === 'calc' ? '' : '<div class="field"><label for="m-co">' + esc(comLabel(r.tipo)) + '</label><input id="m-co" type="number" min="0" step="1" value="' + esc(d.comensales_afectados) + '"></div>') +
            fieldsHtml(r.tipo, r.datos, { pl: d.planta_id, srv: d.servicio_id, det: String(d.detectada).slice(0, 16) }) + '</div>' : '') +
          textArea('m-tx', 'Motivo', 'Por qué corresponde a otro tipo.', true);
      };
      var mount = function (bg) {
        var b = bg.querySelector('#m-body');
        var redraw = function () { var tx = b.querySelector('#m-tx').value; b.innerHTML = body(); b.querySelector('#m-tx').value = tx; mount(bg); };
        b.querySelector('#m-ca').onchange = function (e) { r.cat = e.target.value; r.tipo = ''; r.datos = {}; redraw(); };
        b.querySelector('#m-ti').onchange = function (e) { r.tipo = e.target.value; r.datos = {}; redraw(); };
        var fb = b.querySelector('#m-fields'); if (fb) bindFields(fb, r.datos, { pl: d.planta_id, srv: d.servicio_id, tipo: r.tipo }, redraw);
      };
      return modal('Reclasificar ' + esc(d.folio), '', 'Reclasificar', false,
        function (rid) {
          if (!r.tipo) throw { code: 'VALIDATION', message: 'Elige el nuevo tipo.' };
          var miss = missingFields(r.tipo, r.datos); if (Object.keys(miss).length) throw { code: 'VALIDATION', message: 'Completa los datos obligatorios del nuevo tipo.' };
          var co = val('m-co');
          return send(rid, { tipo_id: r.tipo, datos: r.datos, comensales_afectados: co === '' ? undefined : Number(co), texto: need(val('m-tx'), 'Explica por qué se reclasifica.') }).then(function () { return 'Incidencia reclasificada'; });
        }, function (bg) { var b = bg.querySelector('#m-body'); b.innerHTML = body(); mount(bg); });
    }
  }
  function retireModal(id) {
    var e = S.det.evidencias.filter(function (x) { return x.evidencia_id === id; })[0];
    modal('Retirar archivo', '<p class="muted">El archivo <b>' + esc(e.nombre) + '</b> dejará de mostrarse como evidencia, pero no se borra: queda en el historial con el motivo.</p>' + textArea('m-tx', 'Motivo', 'Por ejemplo: foto equivocada.', true), 'Retirar', true,
      function (rid) {
        var m = document.getElementById('m-tx').value;
        return FH.call('inc.evidence.retire', { evidencia_id: id, motivo: need(m, 'Escribe el motivo.') }, { write: true, requestId: rid }).then(function () { return 'Archivo retirado'; });
      });
  }

  // ---------------- Calendario y Auditoría mensual ----------------
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var AUD_PILL = { Programada: 'p-reg', 'En curso': 'p-sol', Finalizada: 'p-cer', Cancelada: 'p-neu', 'Sin dato': 'p-neu' };
  var AUD_RES = [['Cumple', 'cum'], ['No cumple', 'nc'], ['No aplica', 'na']];
  var AUD_ACC = { 'aud.programada': 'Programó la auditoría', 'aud.reprogramada': 'Reprogramó', 'aud.iniciada': 'Inició la auditoría', 'aud.finalizada': 'Finalizó la auditoría',
    'aud.cancelada': 'Canceló la auditoría', 'aud.correccion': 'Corrigió un punto', nota: 'Nota' };
  var AUD_CAMPO = { fecha: 'Fecha', evaluador: 'Enfermera', contacto_proveedor: 'Persona del comedor' };
  function perLabel(per) { var p = String(per).split('-'); return MESES[Number(p[1]) - 1] + ' ' + p[0]; }
  function perShift(per, n) { var p = per.split('-').map(Number), m = p[1] - 1 + n, y = p[0] + Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + ('0' + (m + 1)).slice(-2); }
  function lastDay(per) { var p = per.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(); }
  function audPill(a) { return '<span class="pill ' + (AUD_PILL[a.estado] || 'p-neu') + '">' + esc(a.estado) + '</span>' + (a.vencida ? ' <span class="pill p-ven">Fecha vencida</span>' : ''); }
  function audWhen(a) { return fmtDate(a.fecha); }
  function pctTxt(v) { return v === null || v === undefined ? 'Sin dato' : String(v).replace('.', '.') + ' %'; }
  function audPlants() { return S.cat.plantas.filter(function (p) { return !S.plant || p.planta_id === S.plant; }); }
  function monthNav(per, actual) {
    return '<div class="row mnav"><button class="iconbtn" type="button" id="m-prev" aria-label="Mes anterior">' + I('chevron-left', 20) + '</button>' +
      '<b class="mlabel">' + esc(perLabel(per)) + '</b><button class="iconbtn" type="button" id="m-next" aria-label="Mes siguiente">' + I('chevron-right', 20) + '</button>' +
      (per !== actual ? '<button class="btn sm ghost" type="button" id="m-today">Este mes</button>' : '') + '</div>';
  }
  function bindMonthNav(redraw) {
    $('#m-prev').onclick = function () { S.audPer = perShift(S.audPer, -1); redraw(); };
    $('#m-next').onclick = function () { S.audPer = perShift(S.audPer, 1); redraw(); };
    var t = $('#m-today'); if (t) t.onclick = function () { S.audPer = S.audActual; redraw(); };
  }
  function loadAudList(then) {
    FH.cached('aud.list', { periodo: S.audPer || '', planta_id: S.plant || '' }, function (d) {
      S.audPer = d.periodo; S.audActual = d.actual; S.audList = d; then(d);
    }).catch(function (e) { if ($('#a-body')) $('#a-body').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }
  /** Tarjetas por planta: la auditoría vigente del mes o "Sin programar". */
  function audCards(d) {
    var canProg = can('auditoria.programar') && d.periodo >= d.actual;
    return '<div class="grid g4 acards">' + audPlants().map(function (p) {
      var a = d.rows.filter(function (x) { return x.planta_id === p.planta_id && x.estado !== 'Cancelada'; })[0];
      if (!a) {
        return '<div class="card acard"><div class="ac-top"><b>' + esc(p.nombre) + '</b><span class="pill p-neu">' + (d.periodo < d.actual ? 'Sin dato' : 'Sin programar') + '</span></div>' +
          '<p class="muted">' + (d.periodo < d.actual ? 'No se hizo auditoría ese mes.' : 'Aún no tiene fecha este mes.') + '</p>' +
          (canProg ? '<button class="btn sm" type="button" data-prog="' + esc(p.planta_id) + '">' + I('calendar-days', 16) + 'Programar</button>' : '') + '</div>';
      }
      var done = a.estado === 'Finalizada';
      var bar = a.estado === 'En curso' ? '<div class="pbar" aria-label="Avance"><i style="width:' + Math.round(a.avance.respondidos / a.avance.total * 100) + '%"></i></div><span class="muted">' + a.avance.respondidos + ' de ' + a.avance.total + ' puntos</span>' : '';
      return '<a class="card acard link" href="#auditoria/' + esc(a.programacion_id) + '"><div class="ac-top"><b>' + esc(p.nombre) + '</b>' + audPill(a) + '</div>' +
        (done ? '<span class="ac-pct">' + esc(pctTxt(a.pct)) + '</span><span class="muted">' + a.hallazgos + (a.hallazgos === 1 ? ' hallazgo' : ' hallazgos') + '</span>' : '') +
        '<span>' + I('clock', 14) + ' ' + esc(audWhen(a)) + '</span><span class="muted">' + I('user', 14) + ' ' + esc(a.evaluador_nombre) + '</span>' + bar + '</a>';
    }).join('') + '</div>';
  }
  function bindProg() { $$('[data-prog]').forEach(function (b) { b.onclick = function () { scheduleModal(b.dataset.prog); }; }); }

  function viewCalendario() {
    var canProg = can('auditoria.programar');
    view(head('Calendario', 'Auditorías mensuales del comedor por planta', canProg ? '<button class="btn pri" type="button" id="c-new">' + I('circle-plus', 18) + 'Programar auditoría</button>' : '') +
      '<div id="a-body"><div class="loading">Cargando…</div></div>');
    if ($('#c-new')) $('#c-new').onclick = function () { scheduleModal(''); };
    loadAudList(function (d) {
      if (!$('#a-body')) return;
      var days = lastDay(d.periodo), p = d.periodo.split('-').map(Number);
      var first = (new Date(Date.UTC(p[0], p[1] - 1, 1)).getUTCDay() + 6) % 7;   // lunes = 0
      var hoy = nowLocal().slice(0, 10);
      var cells = [];
      for (var i = 0; i < first; i++) cells.push('<div class="cday off"></div>');
      for (var dd = 1; dd <= days; dd++) {
        var ymd = d.periodo + '-' + ('0' + dd).slice(-2);
        var evs = d.rows.filter(function (a) { return String(a.fecha).slice(0, 10) === ymd; });
        cells.push('<div class="cday' + (ymd === hoy ? ' today' : '') + '"><span class="dn">' + dd + '</span>' + evs.map(function (a) {
          return '<a class="cev ' + (AUD_PILL[a.estado] || 'p-neu') + '" href="#auditoria/' + esc(a.programacion_id) + '" title="' + esc(plantName(a.planta_id) + ' · ' + a.estado) + '">' +
            '<b>' + esc(String(a.fecha).slice(11, 16)) + '</b> ' + esc(plantName(a.planta_id)) + '</a>';
        }).join('') + '</div>');
      }
      var canc = d.rows.filter(function (a) { return a.estado === 'Cancelada'; });
      $('#a-body').innerHTML = monthNav(d.periodo, d.actual) + audCards(d) +
        '<div class="card"><div class="cal"><div class="cwd">' + ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' +
        '<div class="cgrid">' + cells.join('') + '</div></div></div>' +
        (canc.length ? '<div class="card"><div class="card-h"><div><h2>' + I('ban', 18) + 'Canceladas</h2><p>No cuentan en la calificación de ese mes.</p></div></div><ul class="plain">' + canc.map(function (a) {
          return '<li><a href="#auditoria/' + esc(a.programacion_id) + '">' + esc(plantName(a.planta_id)) + ' · ' + esc(audWhen(a)) + '</a> <span class="muted">' + esc(a.motivo_cancelacion || '') + '</span></li>';
        }).join('') + '</ul></div>' : '');
      bindMonthNav(viewCalendario); bindProg();
    });
  }

  function evalOptions(list, plantaId, cur) {
    return (list || []).filter(function (u) { return !plantaId || u.plantas === '*' || (u.plantas || []).indexOf(plantaId) >= 0; }).map(function (u) {
      return '<option value="' + esc(u.correo) + '"' + (String(u.correo).toLowerCase() === String(cur || '').toLowerCase() ? ' selected' : '') + '>' + esc(u.nombre) + (u.rol === 'adm' ? ' (administrador)' : '') + '</option>';
    }).join('');
  }
  function scheduleModal(plantaId) {
    var d = S.audList || { rows: [], periodo: S.audActual, actual: S.audActual };
    var per = d.periodo >= d.actual ? d.periodo : d.actual;
    var hoy = nowLocal().slice(0, 10);
    var taken = d.periodo === per ? d.rows.filter(function (a) { return a.estado !== 'Cancelada'; }).map(function (a) { return a.planta_id; }) : [];
    var plants = audPlants().filter(function (p) { return taken.indexOf(p.planta_id) < 0 || p.planta_id === plantaId; });
    if (!plants.length) { toast('Todas tus plantas ya tienen auditoría en ' + perLabel(per)); return; }
    var pl = plantaId || plants[0].planta_id;
    var minD = per === hoy.slice(0, 7) ? per + '-01' : per + '-01', maxD = per + '-' + lastDay(per);
    var defDay = hoy >= minD && hoy <= maxD ? hoy : minD;
    modal('Programar auditoría · ' + esc(perLabel(per)),
      '<div class="form" style="grid-template-columns:1fr 1fr"><div class="field wide"><label for="m-pl">Planta<span class="req">*</span></label><select id="m-pl">' +
      plants.map(function (p) { return '<option value="' + esc(p.planta_id) + '"' + (p.planta_id === pl ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="m-fe">Fecha<span class="req">*</span></label><input id="m-fe" type="date" min="' + minD + '" max="' + maxD + '" value="' + defDay + '"></div>' +
      '<div class="field"><label for="m-ho">Hora<span class="req">*</span></label><input id="m-ho" type="time" value="09:00"></div>' +
      '<div class="field wide"><label for="m-ev">Enfermera que la realiza<span class="req">*</span></label><select id="m-ev">' + evalOptions(d.evaluadores, pl, S.me.rol === 'enf' ? S.me.correo : '') + '</select></div>' +
      '<div class="field wide"><label for="m-cp">Persona del comedor que acompaña</label><input id="m-cp" maxlength="120" placeholder="Opcional"></div></div>' +
      '<p class="muted" style="font-size:12.5px;margin:0">La enfermera recibe un recordatorio el día anterior y el mismo día. El supervisor del comedor recibe un aviso el mismo día, 2 horas antes.</p>', 'Programar', false,
      function (rid) {
        var v = function (id) { return document.getElementById(id).value; };
        if (!v('m-fe') || !v('m-ho')) throw { code: 'VALIDATION', message: 'Indica la fecha y la hora.' };
        if (v('m-fe').slice(0, 7) !== per) throw { code: 'VALIDATION', message: 'La fecha debe quedar en ' + perLabel(per) + '.' };
        return FH.call('aud.schedule', { planta_id: v('m-pl'), fecha: v('m-fe') + 'T' + v('m-ho'), evaluador: need(v('m-ev'), 'Elige a la enfermera.'), contacto_proveedor: v('m-cp') }, { write: true, requestId: rid })
          .then(function () { toast('Auditoría programada'); S.audPer = per; render(); return null; });
      },
      function (bg) { bg.querySelector('#m-pl').onchange = function (e) { bg.querySelector('#m-ev').innerHTML = evalOptions(d.evaluadores, e.target.value, S.me.rol === 'enf' ? S.me.correo : ''); }; });
  }

  function viewAuditoria(v, arg) {
    if (arg) return viewAudDetail(arg);
    view(head('Auditoría mensual', 'Una auditoría por planta cada mes', can('auditoria.programar') ? '<a class="btn" href="#calendario">' + I('calendar-days', 18) + 'Calendario</a>' : '') +
      '<div id="a-body"><div class="loading">Cargando…</div></div>');
    loadAudList(function (d) {
      if (!$('#a-body')) return;
      $('#a-body').innerHTML = monthNav(d.periodo, d.actual) + audCards(d) +
        '<p class="muted" style="font-size:13px">Cada punto se marca Cumple, No cumple o No aplica. La calificación de cada sección es Cumple ÷ (Cumple + No cumple); "No aplica" no cuenta. Cada "No cumple" se envía al comedor como hallazgo con fecha compromiso.</p>';
      bindMonthNav(viewAuditoria); bindProg();
    });
  }

  function viewAudDetail(id) {
    view('<div class="loading">Cargando la auditoría…</div>');
    FH.call('aud.get', { programacion_id: id }).then(function (d) { S.aud = d; S.audQ = Promise.resolve(); drawAud(); })
      .catch(function (e) {
        view(head('Auditoría') + '<div class="empty"><span class="e-ic">' + I('circle-alert', 26) + '</span><h2>No se pudo abrir la auditoría</h2><p>' + esc(e.message) + '</p>' +
          '<a class="btn" href="#auditoria">' + I('arrow-left', 18) + 'Volver</a></div>');
      });
  }
  function audAns(pid) { return S.aud.respuestas.filter(function (r) { return r.punto_id === pid; })[0] || { resultado: '', observacion: '' }; }
  function audPhotosOf(pid) { return S.aud.fotos.filter(function (f) { return f.punto_id === pid; }); }
  function needsPhoto(p, res) { return p.evidencia_requerida === 'Sí' ? !!res && res !== 'No aplica' : p.evidencia_requerida === 'Sí si no cumple' ? res === 'No cumple' : false; }
  function photoHint(p) { return p.evidencia_requerida === 'Sí' ? 'Foto requerida' : p.evidencia_requerida === 'Sí si no cumple' ? 'Foto si no cumple' : ''; }
  function audLocalScore() {
    var by = {}; S.aud.respuestas.forEach(function (r) { by[r.punto_id] = r.resultado; });
    var t = { cumple: 0, no_cumple: 0, no_aplica: 0 };
    S.cat.auditoriaPuntos.forEach(function (p) { var r = by[p.punto_id]; if (r === 'Cumple') t.cumple++; else if (r === 'No cumple') t.no_cumple++; else if (r === 'No aplica') t.no_aplica++; });
    t.pct = t.cumple + t.no_cumple ? Math.round(t.cumple / (t.cumple + t.no_cumple) * 1000) / 10 : null;
    return t;
  }
  function audMissing() {
    var out = [];
    S.cat.auditoriaPuntos.forEach(function (p, i) {
      var a = audAns(p.punto_id), n = i + 1;
      if (!a.resultado) out.push([p.punto_id, n, 'sin resultado']);
      else if (a.resultado !== 'Cumple' && !String(a.observacion || '').trim()) out.push([p.punto_id, n, 'falta la observación']);
      else if (needsPhoto(p, a.resultado) && !audPhotosOf(p.punto_id).length) out.push([p.punto_id, n, 'falta la foto']);
    });
    return out;
  }

  function drawAud() {
    var d = S.aud, p = d.puede, pl = plantName(d.planta_id);
    var meta = '<span>' + I('clock', 14) + ' ' + esc(audWhen(d)) + '</span><span>' + I('user', 14) + ' ' + esc(d.evaluador_nombre) + '</span>' +
      (d.contacto_proveedor ? '<span>' + I('building-2', 14) + ' Comedor: ' + esc(d.contacto_proveedor) + '</span>' : '');
    var acts = [p.iniciar ? '<button class="btn pri" type="button" id="a-start">' + I('clipboard-check', 18) + 'Iniciar auditoría</button>' : '',
      p.reprogramar ? '<button class="btn" type="button" id="a-rep">' + I('calendar-days', 18) + 'Reprogramar</button>' : '',
      p.cancelar ? '<button class="btn ghost dan" type="button" id="a-can">' + I('ban', 18) + 'Cancelar</button>' : ''].join('');
    var top = '<a href="#auditoria" class="back">' + I('arrow-left', 16) + 'Auditoría mensual</a>' +
      head('Auditoría ' + esc(pl) + ' · ' + esc(perLabel(d.periodo)) + ' ' + audPill(d), '<span class="ameta">' + meta + '</span>');
    var body = '';
    if (d.estado === 'Cancelada') body += '<div class="note warn">' + I('ban', 18) + '<div><b>Auditoría cancelada</b>' + esc(d.motivo_cancelacion) + ' · ' + esc(d.cancelada_por || '') + '. Esa planta queda sin dato este mes.</div></div>';
    else if (d.estado === 'Sin dato') body += '<div class="note warn">' + I('clock-alert', 18) + '<div><b>Sin dato</b>El mes terminó sin finalizar la auditoría. No cuenta en la calificación; tampoco penaliza al comedor.</div></div>';
    if (d.estado === 'Programada') body += '<div class="card"><div class="card-h"><div><h2>' + I('calendar-days', 18) + 'Programada</h2><p>' + (d.vencida ? 'La fecha ya pasó; todavía se puede hacer dentro del mes.' : 'Ábrela desde la tablet el día de la auditoría.') + '</p></div></div>' +
      '<div class="row">' + acts + '</div>' + (d.fecha !== d.fecha_original ? '<p class="muted" style="margin-top:10px;font-size:13px">Fecha original: ' + esc(fmtDate(d.fecha_original)) + '</p>' : '') + '</div>';
    if (d.estado === 'En curso') body += audCapture(acts);
    if (d.estado === 'Finalizada') body += audResult();
    if (p.eliminar) body += '<div class="row" style="justify-content:flex-end;margin-bottom:14px"><button class="btn ghost dan" type="button" id="a-del">' + I('trash-2', 18) + 'Eliminar auditoría</button></div>';
    if (d.historial.length) body += '<div class="card"><div class="card-h"><div><h2>' + I('history', 18) + 'Historial</h2></div></div><ol class="tl">' + d.historial.slice().reverse().map(function (h) {
      var extra = '';
      if (h.accion === 'nota') extra = '<p class="pre">' + esc(h.despues) + '</p>';
      else if (h.accion === 'aud.correccion') { var pt = byId('auditoriaPuntos', 'punto_id', h.campo) || {}; extra = '<p>' + esc(pt.texto || h.campo) + ': ' + esc(h.antes || '—') + ' → <b>' + esc(h.despues) + '</b></p>'; }
      else if (h.accion === 'aud.reprogramada' || h.accion === 'aud.programada') extra = '<p>' + esc(AUD_CAMPO[h.campo] || h.campo) + ': ' + (h.antes ? esc(h.campo === 'fecha' ? fmtDate(h.antes) : h.antes) + ' → ' : '') + '<b>' + esc(h.campo === 'fecha' ? fmtDate(h.despues) : h.despues) + '</b></p>';
      return '<li><span class="tl-dot"></span><div><b>' + esc(AUD_ACC[h.accion] || h.accion) + '</b><span class="muted"> · ' + esc(h.actor) + ' · ' + esc(fmtDate(h.fecha)) + '</span>' + extra + '</div></li>';
    }).join('') + '</ol></div>';
    view(top + body);
    bindAud();
  }

  function audCapture(acts) {
    var d = S.aud, n = 0;
    var tot = S.cat.auditoriaPuntos.length, done = d.respuestas.filter(function (r) { return r.resultado; }).length;
    var html = '<div class="card asticky"><div class="row" style="justify-content:space-between;gap:16px;flex-wrap:wrap"><div style="flex:1;min-width:220px">' +
      '<b id="a-prog">' + done + ' de ' + tot + ' puntos</b><div class="pbar"><i id="a-bar" style="width:' + Math.round(done / tot * 100) + '%"></i></div><span class="muted" id="a-save" role="status">Cada respuesta se guarda sola.</span></div>' +
      '<div class="row">' + (d.puede.finalizar ? '<button class="btn pri" type="button" id="a-fin">' + I('circle-check', 18) + 'Finalizar</button>' : '') + acts + '</div></div></div>';
    S.cat.auditoriaSecciones.forEach(function (s) {
      var pts = S.cat.auditoriaPuntos.filter(function (p) { return p.seccion_id === s.seccion_id; });
      if (!pts.length) return;
      html += '<div class="card"><div class="card-h"><div><h2>' + esc(s.nombre) + '</h2><p class="sec-c" data-sec="' + esc(s.seccion_id) + '"></p></div></div><div class="aps">' + pts.map(function (p) {
        n = S.cat.auditoriaPuntos.indexOf(p) + 1;
        return audPointHtml(p, n, true);
      }).join('') + '</div></div>';
    });
    return html;
  }
  function audPointHtml(p, n, edit) {
    var a = audAns(p.punto_id), fotos = audPhotosOf(p.punto_id), hint = photoHint(p);
    var showObs = a.resultado && a.resultado !== 'Cumple' || a.observacion;
    var ph = a.resultado === 'No cumple' ? 'Qué se encontró (lo verá el comedor)' : a.resultado === 'No aplica' ? 'Por qué no aplica' : 'Comentario (opcional)';
    return '<div class="ap" id="ap-' + esc(p.punto_id) + '" data-p="' + esc(p.punto_id) + '"><div class="ap-h"><span class="ap-n">' + n + '</span><div><p class="ap-t">' + esc(p.texto) + '</p>' +
      '<div class="ap-meta"><span class="badge neu">Criterio ' + esc(p.criterio) + '</span>' + (hint ? '<span class="badge neu">' + I('camera', 12) + esc(hint) + '</span>' : '') + '</div></div></div>' +
      (edit ? '<div class="seg ap-seg" role="radiogroup" aria-label="Resultado del punto ' + n + '">' + AUD_RES.map(function (r) {
        return '<label class="' + r[1] + '"><input type="radio" name="r-' + esc(p.punto_id) + '" value="' + r[0] + '"' + (a.resultado === r[0] ? ' checked' : '') + '><span>' + r[0] + '</span></label>';
      }).join('') + '</div>' +
        '<div class="ap-obs"' + (showObs ? '' : ' hidden') + '><textarea rows="2" maxlength="2000" placeholder="' + esc(ph) + '" aria-label="Observación del punto ' + n + '">' + esc(a.observacion || '') + '</textarea></div>' +
        '<div class="ap-ph"><div class="ap-thumbs">' + fotos.map(audThumb).join('') + '</div>' +
        '<label class="btn sm">' + I('camera', 16) + 'Foto<input type="file" accept="image/jpeg,image/png" capture="environment" class="sr ap-file"></label></div>' +
        '<p class="err ap-err" role="alert"></p>'
        : '<div class="ap-ro">' + (a.resultado ? '<span class="pill ' + ({ Cumple: 'p-cer', 'No cumple': 'p-ven', 'No aplica': 'p-neu' }[a.resultado]) + '">' + esc(a.resultado) + '</span>' : '<span class="muted">Sin resultado</span>') +
          (a.folio ? ' <a class="folio" href="#seguimiento/' + esc(a.folio) + '">' + esc(a.folio) + '</a>' : '') +
          (a.observacion ? '<p class="pre">' + esc(a.observacion) + '</p>' : '') + (fotos.length ? '<div class="ap-thumbs">' + fotos.map(audThumb).join('') + '</div>' : '') +
          (S.aud.puede.corregir ? '<button class="btn sm ghost" type="button" data-fix="' + esc(p.punto_id) + '">' + I('pencil', 14) + 'Corregir</button>' : '') + '</div>') + '</div>';
  }
  function audThumb(f) {
    return '<span class="ath" data-aev="' + esc(f.evidencia_id) + '"><span class="skel"></span>' +
      (S.aud.puede.responder ? '<button type="button" class="ath-x" data-rm="' + esc(f.evidencia_id) + '" aria-label="Quitar foto">' + I('x', 12) + '</button>' : '') + '</span>';
  }
  function loadAudThumbs() {
    $$('.ath[data-aev]').forEach(function (el) {
      if (el.querySelector('img')) return;
      var id = el.dataset.aev, f = S.aud.fotos.filter(function (x) { return x.evidencia_id === id; })[0] || { nombre: 'Foto' };
      var show = function (url) {
        var sk = el.querySelector('.skel'); if (sk) sk.remove();
        var b = document.createElement('button'); b.type = 'button'; b.className = 'thb'; b.setAttribute('aria-label', 'Ver ' + f.nombre);
        b.innerHTML = '<img src="' + url + '" alt="' + esc(f.nombre) + '">'; b.onclick = function () { photoModal(url, f.nombre); };
        el.insertBefore(b, el.firstChild);
      };
      if (THUMBS[id]) return show(THUMBS[id]);
      FH.call('aud.evidence.get', { evidencia_id: id }).then(function (r) { THUMBS[id] = URL.createObjectURL(b64Blob(r.data, r.tipo)); show(THUMBS[id]); })
        .catch(function () { el.innerHTML = I('circle-alert', 18); el.title = 'No se pudo cargar'; });
    });
  }
  function audSecCounts() {
    $$('.sec-c').forEach(function (el) {
      var pts = S.cat.auditoriaPuntos.filter(function (p) { return p.seccion_id === el.dataset.sec; });
      var k = pts.filter(function (p) { return audAns(p.punto_id).resultado; }).length;
      el.textContent = k + ' de ' + pts.length + ' puntos';
    });
    var tot = S.cat.auditoriaPuntos.length, done = S.aud.respuestas.filter(function (r) { return r.resultado; }).length;
    if ($('#a-prog')) { $('#a-prog').textContent = done + ' de ' + tot + ' puntos'; $('#a-bar').style.width = Math.round(done / tot * 100) + '%'; }
  }
  function audSaveState(t, err) { var el = $('#a-save'); if (el) { el.className = err ? 'err' : 'muted'; el.innerHTML = t; } }
  /** Las respuestas se guardan en orden, una tras otra; la pantalla no espera al servidor. */
  function audSave(pid) {
    var a = audAns(pid), id = S.aud.programacion_id;
    var snap = { resultado: a.resultado, observacion: a.observacion };
    S.audPending = (S.audPending || 0) + 1;
    audSaveState('Guardando…');
    S.audQ = S.audQ.then(function () {
      return FH.call('aud.answer', { programacion_id: id, punto_id: pid, resultado: snap.resultado, observacion: snap.observacion }, { write: true });
    }).then(function () {
      S.audPending--; if (!S.audPending) audSaveState(I('check', 14) + ' Guardado');
    }, function (e) {
      S.audPending--; S.audFailed = pid;
      audSaveState('No se guardó: ' + esc(e.message) + ' <a href="#" id="a-retry">Reintentar</a>', true);
      var rt = $('#a-retry'); if (rt) rt.onclick = function (ev) { ev.preventDefault(); audSave(pid); };
    });
  }
  function setAns(pid, patch) {
    var a = S.aud.respuestas.filter(function (r) { return r.punto_id === pid; })[0];
    if (!a) { a = { punto_id: pid, resultado: '', observacion: '' }; S.aud.respuestas.push(a); }
    Object.keys(patch).forEach(function (k) { a[k] = patch[k]; });
    return a;
  }

  function bindAud() {
    var d = S.aud;
    var b = function (id, fn) { var el = $(id); if (el) el.onclick = fn; };
    b('#a-start', function () {
      modal('Iniciar auditoría', '<p class="muted">Al iniciar, la auditoría queda en curso y cada respuesta se guarda en cuanto la marcas.</p>' +
        '<div class="field"><label for="m-cp">Persona del comedor que acompaña</label><input id="m-cp" maxlength="120" value="' + esc(d.contacto_proveedor || '') + '" placeholder="Opcional"></div>', 'Iniciar', false,
        function (rid) {
          return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'iniciar', contacto_proveedor: document.getElementById('m-cp').value, version: d.version }, { write: true, requestId: rid })
            .then(function () { viewAudDetail(d.programacion_id); return null; });
        });
    });
    b('#a-rep', function () {
      var ymd = String(d.fecha).slice(0, 10), hm = String(d.fecha).slice(11, 16);
      modal('Reprogramar auditoría', '<div class="form" style="grid-template-columns:1fr 1fr">' +
        '<div class="field"><label for="m-fe">Fecha</label><input id="m-fe" type="date" min="' + d.periodo + '-01" max="' + d.periodo + '-' + lastDay(d.periodo) + '" value="' + ymd + '"></div>' +
        '<div class="field"><label for="m-ho">Hora</label><input id="m-ho" type="time" value="' + hm + '"></div>' +
        '<div class="field wide"><label for="m-ev">Enfermera que la realiza</label><select id="m-ev">' + evalOptions(d.evaluadores, d.planta_id, d.evaluador) + '</select></div>' +
        '<div class="field wide"><label for="m-cp">Persona del comedor que acompaña</label><input id="m-cp" maxlength="120" value="' + esc(d.contacto_proveedor || '') + '"></div></div>' +
        textArea('m-tx', 'Motivo', 'Obligatorio si cambia la fecha.') + '<p class="muted" style="font-size:12.5px;margin:0">Debe quedar en ' + esc(perLabel(d.periodo)) + '. La fecha original queda en el historial.</p>', 'Guardar', false,
        function (rid) {
          var v = function (id) { return document.getElementById(id).value; };
          return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'reprogramar', fecha: v('m-fe') + 'T' + v('m-ho'), evaluador: v('m-ev'), contacto_proveedor: v('m-cp'), texto: v('m-tx'), version: d.version }, { write: true, requestId: rid })
            .then(function () { toast('Auditoría reprogramada'); viewAudDetail(d.programacion_id); return null; });
        });
    });
    b('#a-can', function () {
      modal('Cancelar auditoría', '<div class="note warn">' + I('triangle-alert', 18) + '<div><b>Solo por causa interna</b>Esa planta queda sin dato este mes: no cuenta en la calificación ni penaliza al comedor. Después puedes programar otra dentro del mismo mes.</div></div>' +
        textArea('m-tx', 'Motivo', 'Por ejemplo: paro de planta.', true), 'Cancelar auditoría', true,
        function (rid) {
          return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'cancelar', texto: need(document.getElementById('m-tx').value, 'Escribe el motivo de la cancelación.'), version: d.version }, { write: true, requestId: rid })
            .then(function () { toast('Auditoría cancelada'); viewAudDetail(d.programacion_id); return null; });
        });
    });
    b('#a-del', function () {
      modal('Eliminar auditoría', '<div class="note warn">' + I('triangle-alert', 18) + '<div><b>Esto no se puede deshacer</b>Se borran la auditoría, sus respuestas, fotos e historial, y sus hallazgos (deben estar cancelados). Deja de contar en la evaluación del mes. En la bitácora queda quién la eliminó, cuándo y por qué.</div></div>' +
        textArea('m-tx', 'Motivo', 'Por ejemplo: auditoría de prueba.', true) +
        '<div class="field"><label for="m-cf">Escribe <b>ELIMINAR</b> para confirmar<span class="req">*</span></label><input id="m-cf" autocomplete="off" spellcheck="false"></div>', 'Eliminar auditoría', true,
        function (rid) {
          var cf = document.getElementById('m-cf').value.trim();
          if (cf.toUpperCase() !== 'ELIMINAR') throw { code: 'VALIDATION', message: 'Escribe ELIMINAR para confirmar.' };
          return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'eliminar', texto: need(document.getElementById('m-tx').value, 'Escribe el motivo de la eliminación.'), confirmar: cf }, { write: true, requestId: rid })
            .then(function () { location.hash = 'auditoria'; toast('Auditoría eliminada'); return null; });
        });
    });
    b('#a-fin', audFinalize);
    $$('[data-fix]').forEach(function (x) { x.onclick = function () { audFixModal(x.dataset.fix); }; });
    if (d.estado === 'En curso' && d.puede.responder) bindCapture();
    audSecCounts();
    loadAudThumbs();
  }

  function bindCapture() {
    $$('.ap').forEach(function (el) {
      var pid = el.dataset.p, p = byId('auditoriaPuntos', 'punto_id', pid);
      var obs = el.querySelector('.ap-obs'), ta = obs.querySelector('textarea'), timer;
      $$('#ap-' + pid + ' input[type=radio]').forEach(function (r) {
        r.onchange = function () {
          setAns(pid, { resultado: r.value });
          obs.hidden = r.value === 'Cumple' && !ta.value;
          ta.placeholder = r.value === 'No cumple' ? 'Qué se encontró (lo verá el comedor)' : r.value === 'No aplica' ? 'Por qué no aplica' : 'Comentario (opcional)';
          el.classList.remove('miss'); el.querySelector('.ap-err').textContent = '';
          audSecCounts(); audSave(pid);
          if (r.value !== 'Cumple' && !ta.value) ta.focus();
        };
      });
      ta.oninput = function () {
        setAns(pid, { observacion: ta.value });
        if (ta.value.trim()) { el.classList.remove('miss'); el.querySelector('.ap-err').textContent = ''; }
        clearTimeout(timer); timer = setTimeout(function () { audSave(pid); }, 700);
      };
      ta.onblur = function () { if (timer) { clearTimeout(timer); timer = null; if (audAns(pid).resultado || ta.value) audSave(pid); } };
      el.querySelector('.ap-file').onchange = function (e) {
        var f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        var err = el.querySelector('.ap-err'); err.textContent = '';
        audSaveState('Subiendo foto…');
        prepareFile(f).then(function (x) {
          return S.audQ = S.audQ.then(function () {
            return FH.call('aud.evidence.add', { programacion_id: S.aud.programacion_id, punto_id: pid, nombre: x.nombre, data: x.data }, { write: true });
          }).then(function (r) {
            S.aud.fotos.push({ evidencia_id: r.evidencia_id, punto_id: pid, nombre: x.nombre, tipo: x.tipo, propia: true });
            if (x.preview) THUMBS[r.evidencia_id] = x.preview;
            el.querySelector('.ap-thumbs').insertAdjacentHTML('beforeend', audThumb({ evidencia_id: r.evidencia_id }));
            el.classList.remove('miss'); el.querySelector('.ap-err').textContent = '';
            bindThumbRemove(); loadAudThumbs(); audSaveState(I('check', 14) + ' Foto guardada');
          });
        }).catch(function (e2) { err.textContent = e2.message; audSaveState('No se guardó la foto.', true); });
      };
      void p;
    });
    bindThumbRemove();
  }
  function bindThumbRemove() {
    $$('[data-rm]').forEach(function (x) {
      x.onclick = function (e) {
        e.stopPropagation();
        var id = x.dataset.rm;
        FH.call('aud.evidence.remove', { evidencia_id: id }, { write: true }).then(function () {
          S.aud.fotos = S.aud.fotos.filter(function (f) { return f.evidencia_id !== id; });
          var t = x.closest('.ath'); if (t) t.remove();
        }).catch(function (er) { toast(er.message); });
      };
    });
  }

  function audFinalize() {
    var miss = audMissing();
    $$('.ap.miss').forEach(function (el) { el.classList.remove('miss'); });
    if (miss.length) {
      miss.forEach(function (m) { var el = document.getElementById('ap-' + m[0]); if (el) { el.classList.add('miss'); el.querySelector('.ap-err').textContent = 'Falta: ' + m[2] + '.'; } });
      audSaveState('Faltan ' + miss.length + (miss.length === 1 ? ' punto' : ' puntos') + ' por completar (marcados en rojo).', true);
      var first = document.getElementById('ap-' + miss[0][0]); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var t = audLocalScore(), d = S.aud;
    modal('Finalizar auditoría', '<div class="summary" style="grid-template-columns:repeat(3,1fr)"><div><span>Calificación</span><b>' + esc(pctTxt(t.pct)) + '</b></div><div><span>No cumple</span><b>' + t.no_cumple + '</b></div><div><span>No aplica</span><b>' + t.no_aplica + '</b></div></div>' +
      (t.no_cumple ? '<div class="note">' + I('mail', 18) + '<div><b>' + t.no_cumple + (t.no_cumple === 1 ? ' hallazgo' : ' hallazgos') + ' para el comedor</b>Se envían en un solo correo al comedor de ' + esc(plantName(d.planta_id)) + '. Cada uno pide causa, acción correctiva y fecha compromiso.</div></div>' : '') +
      '<p class="muted" style="margin:0">Después de finalizar ya no se edita; una corrección la hace Servicios con motivo.</p>', 'Finalizar', false,
      function (rid) {
        return S.audQ.then(function () {
          if (S.audPending) throw { code: 'VALIDATION', message: 'Espera a que terminen de guardarse las respuestas.' };
          return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'finalizar', version: d.version }, { write: true, requestId: rid });
        }).then(function (r) { toast('Auditoría finalizada' + (r.hallazgos.length ? ' · ' + r.hallazgos.length + (r.hallazgos.length === 1 ? ' hallazgo enviado' : ' hallazgos enviados') + ' al comedor' : '')); viewAudDetail(d.programacion_id); return null; });
      });
  }

  function audResult() {
    var d = S.aud, r = d.resultado || {}, t = r.total || {};
    var rows = (r.secciones || []).map(function (s) {
      return '<tr><td>' + esc(s.nombre) + '</td><td class="num">' + s.cumple + '</td><td class="num">' + s.no_cumple + '</td><td class="num">' + s.no_aplica + '</td><td class="num"><b>' + esc(pctTxt(s.pct)) + '</b></td></tr>';
    }).join('');
    var html = '<div class="grid g2"><div class="card"><div class="card-h"><div><h2>' + I('badge-check', 18) + 'Resultado</h2><p>Finalizada ' + esc(fmtDate(d.finalizada)) + ' por ' + esc(d.finalizada_por || '') + '</p></div></div>' +
      '<div class="apct"><b>' + esc(pctTxt(t.pct)) + '</b><span class="muted">' + t.cumple + ' cumple · ' + t.no_cumple + ' no cumple · ' + t.no_aplica + ' no aplica</span></div>' +
      '<div class="tablewrap"><table style="min-width:520px"><thead><tr><th>Sección</th><th>Cumple</th><th>No cumple</th><th>No aplica</th><th>%</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="muted" style="font-size:12.5px;margin-top:10px">% = Cumple ÷ (Cumple + No cumple). Una sección toda en "No aplica" queda sin dato.</p></div>' +
      '<div class="card"><div class="card-h"><div><h2>' + I('triangle-alert', 18) + 'Hallazgos</h2><p>Enviados al comedor; se les da seguimiento como folios.</p></div></div>' +
      (d.hallazgos_lista.length ? '<ul class="plain hz">' + d.hallazgos_lista.map(function (h) {
        return '<li><a class="folio" href="#seguimiento/' + esc(h.folio) + '">' + esc(h.folio) + '</a> ' + pill(h.estado) + '<br><span class="muted">' + esc(h.seccion) + ' · ' + esc(h.punto) + '</span>' +
          (h.fecha_compromiso ? '<br><span class="muted">Compromiso: ' + esc(fmtDay(h.fecha_compromiso)) + '</span>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="muted">Sin hallazgos: todo cumplió o no aplicó.</p>') + '</div></div>';
    S.cat.auditoriaSecciones.forEach(function (s) {
      var pts = S.cat.auditoriaPuntos.filter(function (p) { return p.seccion_id === s.seccion_id; });
      if (!pts.length) return;
      html += '<div class="card"><div class="card-h"><div><h2>' + esc(s.nombre) + '</h2></div></div><div class="aps">' + pts.map(function (p) {
        return audPointHtml(p, S.cat.auditoriaPuntos.indexOf(p) + 1, false);
      }).join('') + '</div></div>';
    });
    return html;
  }
  function audFixModal(pid) {
    var d = S.aud, p = byId('auditoriaPuntos', 'punto_id', pid), a = audAns(pid);
    modal('Corregir punto', '<p><b>' + esc(p.texto) + '</b></p><div class="field"><span class="lbl">Resultado<span class="req">*</span></span><div class="seg">' + AUD_RES.map(function (r) {
      return '<label class="' + r[1] + '"><input type="radio" name="m-res" value="' + r[0] + '"' + (a.resultado === r[0] ? ' checked' : '') + '><span>' + r[0] + '</span></label>';
    }).join('') + '</div></div>' +
      '<div class="field"><label for="m-ob">Observación</label><textarea id="m-ob" rows="2" maxlength="2000">' + esc(a.observacion || '') + '</textarea></div>' +
      textArea('m-tx', 'Motivo de la corrección', 'Queda en el historial.', true) +
      '<p class="muted" style="font-size:12.5px;margin:0">Si deja de ser "No cumple", su hallazgo abierto se cancela. Si pasa a "No cumple", se envía un hallazgo nuevo al comedor.</p>', 'Guardar corrección', false,
      function (rid) {
        var res = (document.querySelector('[name="m-res"]:checked') || {}).value;
        if (!res) throw { code: 'VALIDATION', message: 'Elige el resultado.' };
        return FH.call('aud.action', { programacion_id: d.programacion_id, accion: 'corregir', punto_id: pid, resultado: res, observacion: document.getElementById('m-ob').value, texto: need(document.getElementById('m-tx').value, 'Escribe el motivo de la corrección.') }, { write: true, requestId: rid })
          .then(function () { toast('Corrección guardada'); viewAudDetail(d.programacion_id); return null; });
      });
  }

  // Configuración
  // ---------------- evaluación mensual ----------------
  var CLAS_PILL = { 'Excelente': 'p-cer', 'Satisfactorio': 'p-res', 'Requiere mejora': 'p-sol', 'Crítico': 'p-ven' };
  var EVA_EST = { Preliminar: 'p-reg', Cerrada: 'p-neu', Reabierta: 'p-sol' };
  function clasPill(c) { return c ? '<span class="pill ' + (CLAS_PILL[c] || 'p-neu') + '">' + esc(c) + '</span>' : '<span class="pill p-neu">Sin dato</span>'; }
  function evaEstPill(e) { return '<span class="pill ' + (EVA_EST[e] || 'p-neu') + '">' + esc(e) + '</span>'; }
  function bar(v) { return '<div class="pbar ebar" aria-hidden="true"><i style="width:' + (v === null || v === undefined ? 0 : Math.max(0, Math.min(100, v))) + '%"></i></div>'; }
  function srvName(id) { if (id === 'FUERA') return 'Fuera de horario'; var s = srvOf(id); return s.servicio ? s.servicio + ' ' + s.inicio : ''; }
  function evaTabs(on) {
    return '<div class="tabs" role="tablist"><button class="' + (on === 'mes' ? 'on' : '') + '" data-etab="mes">Resultado del mes</button><button class="' + (on === 'hist' ? 'on' : '') + '" data-etab="hist">Histórico</button></div>';
  }
  function bindEvaTabs() { $$('[data-etab]').forEach(function (b) { b.onclick = function () { S.evaTab = b.dataset.etab; location.hash = '#evaluacion'; viewEvaluacion('evaluacion', ''); }; }); }
  function evaMonthNav(per, actual, redraw) {
    var h = monthNav(per, actual);
    setTimeout(function () {
      if (!$('#m-prev')) return;
      $('#m-prev').onclick = function () { S.evaPer = perShift(per, -1); redraw(); };
      $('#m-next').onclick = function () { if (per < actual) { S.evaPer = perShift(per, 1); redraw(); } };
      if (per >= actual) $('#m-next').disabled = true;
      var t = $('#m-today'); if (t) t.onclick = function () { S.evaPer = actual; redraw(); };
    });
    return h;
  }

  function viewEvaluacion(v, arg) {
    var m = /^(PLT-[A-Z]+)\/(\d{4}-\d{2})$/.exec(arg || '');
    if (m) return evaDetail(m[1], m[2], true);
    if (S.evaTab === 'hist') return evaHistory();
    view(head('Evaluación mensual', 'Calificación automática del servicio: incidencias, auditoría y encuesta') + evaTabs('mes') + '<div id="e-body"><div class="loading">Cargando…</div></div>');
    bindEvaTabs();
    if (S.plant) return evaDetail(S.plant, S.evaPer || '', false);
    FH.cached('eva.list', { periodo: S.evaPer || '' }, function (d) {
      S.evaPer = d.periodo; S.evaActual = d.actual;
      if (!$('#e-body')) return;
      var t = d.todas;
      var redraw = function () { viewEvaluacion('evaluacion', ''); };
      $('#e-body').innerHTML = evaMonthNav(d.periodo, d.actual, redraw) +
        (t ? '<div class="card eva-sum"><div class="es-main"><span class="muted">Todas las plantas · promedio de ' + t.plantas_con_dato + (t.plantas_con_dato === 1 ? ' planta' : ' plantas') + '</span>' +
          '<span class="eva-big">' + esc(pctTxt(t.global)) + '</span>' + clasPill(t.clasificacion) +
          (t.plan_accion ? '<span class="badge crit">' + I('flame', 12) + t.plan_accion + (t.plan_accion === 1 ? ' planta con' : ' plantas con') + ' plan de acción obligatorio</span>' : '') + '</div>' +
          '<div class="es-groups">' + t.grupos.map(function (g) {
            return '<div class="eg"><span>' + esc(g.nombre) + ' <small class="muted">' + g.peso + ' %</small></span>' + bar(g.pct) + '<b>' + esc(pctTxt(g.pct)) + '</b></div>';
          }).join('') + '</div></div>' : '') +
        '<div class="grid g4 acards">' + d.rows.map(function (r) {
          return '<a class="card acard link" href="#evaluacion/' + esc(r.planta_id) + '/' + esc(r.periodo) + '"><div class="ac-top"><b>' + esc(plantName(r.planta_id)) + '</b>' + evaEstPill(r.estado) + '</div>' +
            '<span class="ac-pct">' + esc(pctTxt(r.global)) + '</span><div class="row" style="gap:6px">' + clasPill(r.clasificacion) + incompleta(r.faltan) + '</div>' +
            (r.plan_accion ? '<span class="badge crit" style="align-self:flex-start">' + I('flame', 12) + 'Plan de acción obligatorio</span>' : '') +
            '<span class="muted">' + I('clipboard-check', 14) + ' Auditoría: ' + esc(r.auditoria) + '</span><span class="muted">' + I('message-square', 14) + ' ' + r.encuesta + ' respuestas de encuesta</span></a>';
        }).join('') + '</div>' +
        (t ? evaSurveyCard(t.encuesta, true) : '') + evaFoot(d);
    }).catch(function (e) { if ($('#e-body')) $('#e-body').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }
  function incompleta(f) { return f && f.length ? '<span class="pill p-sol" title="Falta ' + esc(f.join(' y ')) + '">Incompleta</span>' : ''; }
  function evaFoot(d) {
    return '<p class="muted note">' + I('info', 14) + ' El mes en curso es preliminar y se actualiza solo; el día ' + (d.cierre_dia || 5) + ' del mes siguiente queda congelado. ' +
      'Las incidencias cuentan por día: cada día con una falla pesa, aunque ya se haya resuelto.' + (d.encuesta_ultima ? ' Encuesta leída por última vez el ' + esc(fmtDate(d.encuesta_ultima)) + '.' : '') + '</p>';
  }

  function evaSurveyCard(e, multi) {
    if (!e || !e.respuestas) return '<div class="card"><div class="card-h"><div><h2>' + I('message-square', 18) + 'Encuesta del mes</h2><p>Sin respuestas en este mes.</p></div></div></div>';
    var max = e.motivos.length ? e.motivos[0].total : 1;
    var cm = function (list, title, ic) {
      return '<div class="cmt-col"><h3>' + I(ic, 16) + title + '</h3>' + (list.length ? '<ul class="cmts">' + list.map(function (c) {
        return '<li><div class="cm-h"><span class="stars">' + c.calificacion + ' / 5</span><span class="muted">' + esc(fmtDate(c.fecha)) + (multi ? ' · ' + esc(plantName(c.planta_id)) : '') +
          (srvName(c.servicio_id) ? ' · ' + esc(srvName(c.servicio_id)) : '') + '</span></div><p>' + esc(c.comentario) + '</p>' + (c.motivos ? '<small class="muted">' + esc(c.motivos) + '</small>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="muted">Sin comentarios.</p>') + '</div>';
    };
    return '<div class="card"><div class="card-h"><div><h2>' + I('message-square', 18) + 'Encuesta del mes</h2><p>' + e.respuestas + ' respuestas · promedio ' + esc(e.promedio) + ' de 5 · ' +
      Math.round(e.positivas / e.respuestas * 1000) / 10 + ' % con 4 o 5 · ' + e.con_comentario + ' con comentario</p></div></div>' +
      (e.motivos.length ? '<h3 class="sub-h">Motivos más mencionados</h3><div class="motivos">' + e.motivos.slice(0, 8).map(function (m) {
        return '<div class="eg"><span>' + esc(m.motivo) + (m.en_bajas ? ' <small class="muted">' + m.en_bajas + ' en calificaciones de 1 a 3</small>' : '') + '</span>' + bar(m.total / max * 100) + '<b>' + m.total + '</b></div>';
      }).join('') + '</div>' : '') +
      '<div class="grid g2" style="margin-top:12px">' + cm(e.comentarios_mejorar, 'A mejorar (1 a 3)', 'circle-alert') + cm(e.comentarios_positivos, 'Positivos (4 y 5)', 'circle-check') + '</div></div>';
  }

  function evaDetail(plantaId, per, standalone) {
    if (standalone) view('<div id="e-body"><div class="loading">Cargando…</div></div>');
    FH.cached('eva.get', { planta_id: plantaId, periodo: per }, function (r) {
      S.evaPer = r.periodo;
      if (!$('#e-body')) return;
      var redraw = function () { standalone ? (location.hash = '#evaluacion/' + plantaId + '/' + S.evaPer) : viewEvaluacion('evaluacion', ''); };
      var actual = S.evaActual || nowLocal().slice(0, 7);
      var top = standalone ? head(esc(plantName(plantaId)) + ' · ' + esc(perLabel(r.periodo)), 'Evaluación mensual del servicio de comedor',
        '<a class="btn" href="#evaluacion">' + I('arrow-left', 18) + 'Todas las plantas</a>') : '';
      var acts = (r.puede.cerrar ? '<button class="btn" type="button" id="e-close">' + I('check', 16) + 'Cerrar el mes</button>' : '') +
        (r.puede.reabrir ? '<button class="btn" type="button" id="e-open">' + I('refresh-cw', 16) + 'Reabrir</button>' : '');
      var html = top + evaMonthNav(r.periodo, actual, redraw) +
        '<div class="card eva-sum"><div class="es-main"><div class="row" style="gap:8px">' + evaEstPill(r.estado) + (r.mes_completo ? '' : '<span class="muted">Al ' + esc(fmtDay(r.hasta)) + '</span>') + '</div>' +
        '<span class="eva-big">' + esc(pctTxt(r.global)) + '</span><div class="row" style="gap:6px">' + clasPill(r.clasificacion) + incompleta(r.faltan) + '</div>' +
        (r.faltan && r.faltan.length ? '<p class="muted" style="margin:0">' + I('triangle-alert', 14) + ' Falta ' + esc(r.faltan.join(' y ')) + ': la calificación sale solo de lo que sí hay. Sin auditoría ni encuesta, un mes sin incidencias registradas da 100 %.</p>' : '') +
        (r.tope_critico ? '<p class="muted" style="margin:0">Le alcanzaba para Excelente, pero por el evento crítico del mes queda como máximo en Satisfactorio.</p>' : '') +
        (r.plan_accion ? '<div class="alert" style="margin:4px 0 0">' + I('flame', 18) + '<span><b>Plan de acción obligatorio.</b> Hubo ' + r.criticas.length + (r.criticas.length === 1 ? ' evento crítico' : ' eventos críticos') + ': ' +
          r.criticas.map(function (c) { return '<a href="#seguimiento/' + esc(c.folio) + '">' + esc(c.folio) + '</a>'; }).join(', ') + '</span></div>' : '') +
        '<span class="muted">' + r.dias_operacion + ' días de operación' + (r.dias_fin_semana ? ' (incluye ' + r.dias_fin_semana + ' de fin de semana con servicio)' : '') + '</span>' +
        (r.estado === 'Cerrada' ? '<span class="muted">Congelada el ' + esc(fmtDate(r.cerrada_en)) + '</span>' : '') +
        (r.estado === 'Reabierta' ? '<span class="muted">Reabierta: ' + esc(r.motivo_reapertura || '') + '</span>' : '') +
        (acts ? '<div class="row">' + acts + '</div>' : '') + '</div>' +
        '<div class="es-groups">' + r.grupos.map(function (g) {
          return '<div class="eg"><span>' + esc(g.nombre) + ' <small class="muted">' + g.peso + ' %</small></span>' + bar(g.pct) + '<b>' + esc(pctTxt(g.pct)) + '</b></div>';
        }).join('') + '</div></div>' +
        r.grupos.map(function (g) {
          return '<div class="card"><div class="card-h"><div><h2>' + esc(g.nombre) + ' · ' + esc(pctTxt(g.pct)) + '</h2><p>Peso ' + g.peso + ' % · promedio de sus indicadores con dato</p></div></div>' +
            '<div class="tablewrap"><table><thead><tr><th>Indicador</th><th>Resultado</th><th>Detalle</th></tr></thead><tbody>' + g.indicadores.map(function (i) {
              var fol = (i.folios || []).length ? '<details><summary>' + i.incidencias + (i.incidencias === 1 ? ' folio' : ' folios') + '</summary>' + i.folios.map(function (f) {
                return '<a href="#seguimiento/' + esc(f.folio) + '">' + esc(f.folio) + '</a> <span class="muted">' + esc(fmtDay(f.dia)) + '</span>'; }).join('<br>') + '</details>' : '';
              var aud = i.fuente === 'auditoria' && r.auditoria.programacion_id ? ' <a href="#auditoria/' + esc(r.auditoria.programacion_id) + '">Ver auditoría</a>' : '';
              return '<tr><td>' + esc(i.nombre) + '</td><td class="nowrap"><b>' + esc(pctTxt(i.valor)) + '</b></td><td>' + esc(i.detalle) + aud + fol + '</td></tr>';
            }).join('') + '</tbody></table></div></div>';
        }).join('') +
        evaSurveyCard(r.encuesta, false) +
        '<div class="card"><div class="card-h"><div><h2>' + I('info', 18) + 'Datos informativos</h2><p>No suman a la calificación.</p></div></div><div class="grid g4">' + [
          ['Incidencias del mes', r.informativo.incidencias], ['Hallazgos de auditoría', r.informativo.hallazgos], ['Comensales afectados', r.informativo.comensales_afectados],
          ['Quejas de comensal', r.informativo.quejas_comensal], ['Compromisos cumplidos a tiempo', r.informativo.compromisos ? r.informativo.compromisos_a_tiempo + ' de ' + r.informativo.compromisos : '—'],
          ['Compromisos vencidos', r.informativo.compromisos_vencidos], ['Horas a la primera respuesta (promedio)', r.informativo.horas_primera_respuesta === null ? '—' : r.informativo.horas_primera_respuesta]
        ].map(function (x) { return '<div class="kv"><span class="muted">' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div></div>' +
        evaFoot({ cierre_dia: 5, encuesta_ultima: r.encuesta_ultima });
      $('#e-body').innerHTML = html;
      var send = function (accion, texto) {
        return FH.call('eva.action', { planta_id: plantaId, periodo: r.periodo, accion: accion, texto: texto }, { write: true, requestId: FH.uuid() });
      };
      if ($('#e-close')) $('#e-close').onclick = function () {
        modal('Cerrar el mes', '<p class="muted">La calificación de ' + esc(plantName(plantaId)) + ' en ' + esc(perLabel(r.periodo)) + ' queda congelada con los datos de hoy.</p>', 'Cerrar el mes', false,
          function () { return send('cerrar').then(function () { toast('Mes cerrado'); evaDetail(plantaId, r.periodo, standalone); return null; }); });
      };
      if ($('#e-open')) $('#e-open').onclick = function () {
        modal('Reabrir la evaluación', '<p class="muted">Se vuelve a calcular con los datos actuales hasta que la cierres de nuevo. El motivo queda en la bitácora.</p>' + textArea('m-tx', 'Motivo', 'Por qué se reabre.', true), 'Reabrir', false,
          function () { var t = need($('#m-tx').value, 'Escribe el motivo.'); return send('reabrir', t).then(function () { toast('Evaluación reabierta'); evaDetail(plantaId, r.periodo, standalone); return null; }); });
      };
    }).catch(function (e) { if ($('#e-body')) $('#e-body').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  function evaHistory() {
    view(head('Evaluación mensual', 'Histórico de la calificación por planta') + evaTabs('hist') + '<div id="e-body"><div class="loading">Cargando…</div></div>');
    bindEvaTabs();
    FH.cached('eva.history', {}, function (d) {
      if (!$('#e-body')) return;
      var rows = d.rows.filter(function (r) { return !S.plant || r.planta_id === S.plant; });
      var cell = function (x) { return x ? '<b>' + esc(pctTxt(x.global)) + '</b><br>' + clasPill(x.clasificacion) + (x.estado !== 'Cerrada' ? ' <small class="muted">' + esc(x.estado.toLowerCase()) + '</small>' : '') : '<span class="muted">—</span>'; };
      var avgCell = function (a) { return a ? '<b>' + esc(pctTxt(a.pct)) + '</b><br>' + clasPill(a.clasificacion) + ' <small class="muted">' + a.meses + (a.meses === 1 ? ' mes' : ' meses') + '</small>' : '<span class="muted">—</span>'; };
      var anios = {};
      rows.forEach(function (r) { r.resumen.forEach(function (x) { anios[x.anio] = 1; }); });
      $('#e-body').innerHTML = '<div class="card"><div class="tablewrap"><table><thead><tr><th>Mes</th>' + rows.map(function (r) { return '<th>' + esc(plantName(r.planta_id)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        d.meses.slice().reverse().map(function (m) {
          return '<tr><td class="nowrap"><a href="#evaluacion" data-per="' + esc(m) + '">' + esc(perLabel(m)) + '</a></td>' + rows.map(function (r) {
            return '<td>' + cell(r.meses.filter(function (x) { return x.periodo === m; })[0]) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div></div>' +
        Object.keys(anios).sort().reverse().map(function (a) {
          return '<div class="card"><div class="card-h"><div><h2>Promedios ' + esc(a) + '</h2><p>Solo meses cerrados.</p></div></div><div class="tablewrap"><table><thead><tr><th>Periodo</th>' +
            rows.map(function (r) { return '<th>' + esc(plantName(r.planta_id)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
            [['s1', 'Enero a junio'], ['s2', 'Julio a diciembre'], ['anual', 'Año']].map(function (k) {
              return '<tr><td>' + k[1] + '</td>' + rows.map(function (r) { var y = r.resumen.filter(function (x) { return x.anio === a; })[0]; return '<td>' + avgCell(y && y[k[0]]) + '</td>'; }).join('') + '</tr>';
            }).join('') + '</tbody></table></div></div>';
        }).join('');
      $$('[data-per]').forEach(function (b) { b.onclick = function (e) { e.preventDefault(); S.evaPer = b.dataset.per; S.evaTab = 'mes'; location.hash = '#evaluacion'; viewEvaluacion('evaluacion', ''); }; });
    }).catch(function (e) { if ($('#e-body')) $('#e-body').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  // ---------------- reportes ----------------
  function viewReportes() {
    view(head('Reportes', 'Reporte mensual del servicio de comedor: imprímelo o guárdalo en PDF, o descárgalo en Excel') +
      '<div id="r-ctl" class="no-print"></div><div id="r-doc" class="rdoc"><div class="loading">Cargando…</div></div>');
    var per = S.repPer || S.evaPer || '';
    FH.cached('rep.month', { periodo: per, planta_id: S.plant || '' }, function (d) {
      S.repPer = d.periodo; S.rep = d;
      if (!$('#r-doc')) return;
      var actual = nowLocal().slice(0, 7);
      $('#r-ctl').innerHTML = '<div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:12px">' + monthNav(d.periodo, actual) +
        '<div class="row"><button class="btn pri" type="button" id="r-pdf">' + I('file-text', 18) + 'Imprimir o guardar PDF</button>' +
        '<button class="btn" type="button" id="r-xls">' + I('download', 18) + 'Descargar Excel</button></div></div>' +
        '<p class="muted note">' + I('info', 14) + ' Usa el selector de planta de arriba para una planta o las cuatro. En la ventana de impresión elige "Guardar como PDF". Incluye comentarios de la encuesta: es un reporte interno.</p>';
      $('#m-prev').onclick = function () { S.repPer = perShift(d.periodo, -1); viewReportes(); };
      $('#m-next').onclick = function () { if (d.periodo < actual) { S.repPer = perShift(d.periodo, 1); viewReportes(); } };
      if (d.periodo >= actual) $('#m-next').disabled = true;
      var t = $('#m-today'); if (t) t.onclick = function () { S.repPer = actual; viewReportes(); };
      $('#r-pdf').onclick = function () { window.print(); };
      $('#r-xls').onclick = function () { repExcel(d); };
      $('#r-doc').innerHTML = repDoc(d);
    }).catch(function (e) { if ($('#r-doc')) $('#r-doc').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  function repTitle(d) { return d.plantas.length > 1 ? 'Todas las plantas' : plantName(d.plantas[0]); }
  function repTable(h, rows, cls) {
    return '<table class="rt' + (cls ? ' ' + cls : '') + '"><thead><tr>' + h.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + h.length + '" class="muted">Sin registros</td></tr>') + '</tbody></table>';
  }
  function repDoc(d) {
    var multi = d.plantas.length > 1;
    var out = '<header class="rh"><div><span class="rk"><img class="rep-logo" src="img/logo.png?v=2" alt="Food Track"> Reporte mensual del servicio de comedor</span><h2>' + esc(repTitle(d)) + ' · ' + esc(perLabel(d.periodo)) + '</h2></div>' +
      '<div class="rmeta">Generado el ' + esc(fmtDate(d.generado)) + '<br>por ' + esc(d.generado_por) + '</div></header>';
    out += '<section><h3>Cómo se calcula</h3><p class="rsmall">Seis grupos con los pesos del formato de evaluación (25/20/20/15/10/10). Incidencias: días de operación menos servicios afectados (cada servicio con falla, según su horario, resta una vez; el mismo servicio reportado varias veces cuenta una), entre días de operación; cuentan aunque ya estén cerradas. ' +
      'Auditoría: Cumple ÷ (Cumple + No cumple) por sección. Encuesta: % de respuestas con 4 o 5 y % sin queja de sabor, porción o temperatura. Clasificación: Excelente ≥ 90 %, Satisfactorio ≥ 80 %, Requiere mejora ≥ 70 %, Crítico &lt; 70 %. ' +
      'Con comensales sin comida o intoxicación en el mes: plan de acción obligatorio y máximo Satisfactorio.</p></section>';
    if (multi && d.todas) {
      out += '<section><h3>Resumen de las plantas</h3>' + repTable(['Planta', 'Calificación', 'Clasificación', 'Estado', 'Plan de acción'].concat(d.evaluaciones[0].grupos.map(function (g) { return esc(g.nombre) + ' (' + g.peso + ' %)'; })),
        d.evaluaciones.map(function (e) {
          return ['<b>' + esc(plantName(e.planta_id)) + '</b>', '<b>' + esc(pctTxt(e.global)) + '</b>', esc(e.clasificacion || 'Sin dato') + ((e.faltan || []).length ? ' (incompleta)' : ''), esc(e.estado), e.plan_accion ? 'Sí' : 'No']
            .concat(e.grupos.map(function (g) { return esc(pctTxt(g.pct)); }));
        }).concat([['<b>Promedio</b>', '<b>' + esc(pctTxt(d.todas.global)) + '</b>', esc(d.todas.clasificacion || ''), '', d.todas.plan_accion + ' de ' + d.evaluaciones.length]
          .concat(d.todas.grupos.map(function (g) { return '<b>' + esc(pctTxt(g.pct)) + '</b>'; }))]), 'rt-sm') + '</section>';
    }
    d.evaluaciones.forEach(function (e, ix) {
      var pid = e.planta_id;
      var inc = d.incidencias.filter(function (r) { return r.planta_id === pid; });
      var hz = d.hallazgos.filter(function (r) { return r.planta_id === pid; });
      var au = d.auditorias.filter(function (r) { return r.planta_id === pid && r.estado !== 'Cancelada'; })[0];
      var porTipo = {};
      inc.forEach(function (r) { var k = r.tipo; porTipo[k] = porTipo[k] || { n: 0, dias: {}, com: 0 }; porTipo[k].n++; porTipo[k].dias[r.dia] = 1; porTipo[k].com += r.comensales; });
      var enc = e.encuesta || {};
      out += '<section class="' + (multi || ix ? 'pb' : '') + '"><h3 class="rplant">' + esc(plantName(pid)) + '</h3>' +
        '<div class="rsum"><div><span class="rbig">' + esc(pctTxt(e.global)) + '</span><b>' + esc(e.clasificacion || 'Sin dato') + '</b></div><ul>' +
        '<li>Estado: ' + esc(e.estado) + (e.mes_completo ? '' : ' (al ' + esc(fmtDay(e.hasta)) + ')') + '</li>' +
        '<li>' + e.dias_operacion + ' días de operación' + (e.dias_fin_semana ? ', ' + e.dias_fin_semana + ' de fin de semana' : '') + '</li>' +
        ((e.faltan || []).length ? '<li><b>Incompleta:</b> falta ' + esc(e.faltan.join(' y ')) + '</li>' : '') +
        (e.plan_accion ? '<li><b>Plan de acción obligatorio</b> por ' + e.criticas.map(function (c) { return esc(c.folio); }).join(', ') + '</li>' : '') +
        (e.tope_critico ? '<li>Clasificación limitada a Satisfactorio por evento crítico</li>' : '') + '</ul></div>' +
        repTable(['Grupo', 'Peso', 'Resultado', 'Indicadores'], e.grupos.map(function (g) {
          return ['<b>' + esc(g.nombre) + '</b>', g.peso + ' %', '<b>' + esc(pctTxt(g.pct)) + '</b>', g.indicadores.map(function (i) { return esc(i.nombre) + ': <b>' + esc(pctTxt(i.valor)) + '</b> <span class="muted">(' + esc(i.detalle) + ')</span>'; }).join('<br>')];
        })) +
        '<h4>Incidencias del mes (' + inc.length + ')</h4>' + repTable(['Tipo', 'Incidencias', 'Días con incidencia', 'Comensales afectados'], Object.keys(porTipo).sort().map(function (k) {
          return [esc(k), porTipo[k].n, Object.keys(porTipo[k].dias).length, porTipo[k].com];
        }), 'rt-sm') +
        '<h4>Auditoría mensual</h4>' + (au ? '<p class="rsmall">' + esc(au.estado) + ' · ' + esc(fmtDate(au.fecha)) + ' · ' + esc(au.evaluador || '') + (au.total !== null && au.total !== undefined ? ' · <b>' + esc(pctTxt(au.total)) + '</b>' : '') + ' · ' + au.hallazgos + ' hallazgos</p>' : '<p class="rsmall">Sin auditoría en el mes.</p>') +
        (hz.length ? repTable(['Folio', 'Sección', 'Punto', 'Estado', 'Fecha compromiso'], hz.map(function (h) { return [esc(h.folio), esc(h.seccion), esc(h.punto), esc(h.estado), esc(h.fecha_compromiso ? fmtDay(String(h.fecha_compromiso).slice(0, 10)) : '—')]; }), 'rt-sm') : '') +
        '<h4>Encuesta</h4>' + (enc.respuestas ? '<p class="rsmall">' + enc.respuestas + ' respuestas · promedio ' + esc(enc.promedio) + ' de 5 · ' + Math.round(enc.positivas / enc.respuestas * 1000) / 10 + ' % con 4 o 5 · motivos: ' +
          enc.motivos.slice(0, 6).map(function (m) { return esc(m.motivo) + ' ' + m.total; }).join(', ') + '</p>' +
          (enc.comentarios_mejorar.length ? '<p class="rsmall"><b>Comentarios a mejorar:</b></p><ul class="rlist">' + enc.comentarios_mejorar.slice(0, 8).map(function (c) { return '<li>' + c.calificacion + '/5 · ' + esc(fmtDay(String(c.fecha).slice(0, 10))) + ': ' + esc(c.comentario) + '</li>'; }).join('') + '</ul>' : '')
          : '<p class="rsmall">Sin respuestas en el mes.</p>') +
        '<h4>Datos informativos (no suman)</h4><p class="rsmall">Comensales afectados: ' + e.informativo.comensales_afectados + ' · Quejas de comensal: ' + e.informativo.quejas_comensal +
        ' · Compromisos cumplidos a tiempo: ' + (e.informativo.compromisos ? e.informativo.compromisos_a_tiempo + ' de ' + e.informativo.compromisos : '—') + ' · Compromisos vencidos: ' + e.informativo.compromisos_vencidos +
        ' · Horas a la primera respuesta: ' + (e.informativo.horas_primera_respuesta === null ? '—' : e.informativo.horas_primera_respuesta) + '</p></section>';
    });
    return out;
  }

  function repExcel(d) {
    var pn = function (id) { return plantName(id); };
    var num = function (v) { return v === null || v === undefined || v === '' ? '' : Number(v); };
    var day = function (v) { return v ? String(v).slice(0, 10) : ''; };
    var dt = function (v) { return v ? String(v).slice(0, 16).replace('T', ' ') : ''; };
    var grupos = d.evaluaciones.length ? d.evaluaciones[0].grupos : [];
    var resumen = [['Planta', 'Mes', 'Calificación (%)', 'Clasificación', 'Estado', 'Incompleta (falta)', 'Plan de acción', 'Días de operación'].concat(grupos.map(function (g) { return g.nombre + ' (' + g.peso + ' %)'; }))]
      .concat(d.evaluaciones.map(function (e) {
        return [pn(e.planta_id), d.periodo, num(e.global), e.clasificacion || 'Sin dato', e.estado, (e.faltan || []).join(', '), e.plan_accion ? 'Sí' : 'No', e.dias_operacion]
          .concat(e.grupos.map(function (g) { return num(g.pct); }));
      }));
    if (d.todas) resumen.push(['Promedio de las plantas', d.periodo, num(d.todas.global), d.todas.clasificacion || '', '', '', d.todas.plan_accion + ' con plan', ''].concat(d.todas.grupos.map(function (g) { return num(g.pct); })));
    var ind = [['Planta', 'Grupo', 'Peso (%)', 'Indicador', 'Fuente', 'Resultado (%)', 'Detalle']];
    d.evaluaciones.forEach(function (e) { e.grupos.forEach(function (g) { g.indicadores.forEach(function (i) { ind.push([pn(e.planta_id), g.nombre, g.peso, i.nombre, i.fuente, num(i.valor), i.detalle]); }); }); });
    var inc = [['Folio', 'Planta', 'Día', 'Detectada', 'Servicio', 'Categoría', 'Tipo', 'Crítica', 'Estado', 'Comensales afectados', 'Descripción', 'Fecha compromiso', 'Primera respuesta', 'Cerrada', 'Registró']]
      .concat(d.incidencias.map(function (r) { return [r.folio, pn(r.planta_id), r.dia, dt(r.detectada), r.servicio, r.categoria, r.tipo, r.critica ? 'Sí' : 'No', r.estado, r.comensales, r.descripcion, day(r.fecha_compromiso), dt(r.primera_respuesta), dt(r.cerrada), r.reporta]; }));
    var aud = [['Planta', 'Fecha', 'Estado', 'Evaluador', 'Acompañó', 'Resultado (%)', 'Hallazgos', 'Motivo de cancelación']]
      .concat(d.auditorias.map(function (a) { return [pn(a.planta_id), dt(a.fecha), a.estado, a.evaluador, a.acompana, num(a.total), a.hallazgos, a.motivo_cancelacion]; }));
    var hz = [['Folio', 'Planta', 'Día', 'Sección', 'Punto', 'Observación', 'Estado', 'Fecha compromiso', 'Cerrada']]
      .concat(d.hallazgos.map(function (h) { return [h.folio, pn(h.planta_id), h.dia, h.seccion, h.punto, h.observacion, h.estado, day(h.fecha_compromiso), dt(h.cerrada)]; }));
    var en = [['Fecha', 'Planta', 'Servicio', 'Calificación', 'Etiqueta', 'Motivos', 'Comentario']]
      .concat(d.encuesta.map(function (r) { return [dt(r.fecha), pn(r.planta_id), r.servicio, r.calificacion, r.etiqueta, r.motivos, r.comentario]; }));
    var blob = FHXlsx.build([
      { name: 'Resumen', header: true, cols: [24, 10, 16, 18, 12, 18, 14, 16].concat(grupos.map(function () { return 18; })), rows: resumen },
      { name: 'Indicadores', header: true, cols: [14, 26, 9, 52, 12, 14, 40], rows: ind },
      { name: 'Incidencias', header: true, cols: [20, 12, 11, 17, 16, 16, 30, 8, 18, 12, 50, 15, 17, 17, 22], rows: inc },
      { name: 'Auditorías', header: true, cols: [12, 17, 12, 24, 24, 14, 10, 30], rows: aud },
      { name: 'Hallazgos', header: true, cols: [20, 12, 11, 28, 50, 50, 18, 15, 17], rows: hz },
      { name: 'Encuesta', header: true, cols: [17, 12, 18, 12, 12, 30, 60], rows: en }
    ]);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'FoodTrack_reporte_' + d.periodo + '_' + repTitle(d).replace(/\s+/g, '_') + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Excel descargado');
  }

  function viewConfig() {
    var isAdm = S.me.permisos.indexOf('*') >= 0;
    var tabs = [['usuarios', 'Usuarios', isAdm], ['contactos', 'Contactos', isAdm], ['parametros', 'Parámetros', isAdm], ['correos', 'Correos', isAdm], ['encuesta', 'Encuesta', isAdm],
      ['plantas', 'Plantas y servicios', true], ['plantilla', 'Plantilla', true], ['bitacora', 'Bitácora', isAdm]].filter(function (t) { return t[2]; });
    if (!tabs.some(function (t) { return t[0] === S.tab; })) S.tab = tabs[0][0];
    view(head('Configuración', 'Usuarios, contactos del concesionario, parámetros, encuesta, plantas, plantilla y bitácora') +
      '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '</div><div class="card" id="cfg" style="display:flex;flex-direction:column;gap:12px"><div class="loading">Cargando…</div></div>');
    $$('[data-tab]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.tab; viewConfig(); }; });
    ({ usuarios: cfgUsers, contactos: cfgContacts, parametros: cfgParams, correos: cfgMail, encuesta: cfgEncuesta, plantas: cfgPlants, plantilla: cfgStaff, bitacora: cfgLog })[S.tab]();
  }
  function tbl(h, rows) {
    return '<div class="tablewrap"><table style="min-width:520px"><thead><tr>' + h.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + h.length + '" class="empty-row">Sin registros</td></tr>') + '</tbody></table></div>';
  }
  function plantName(id) { var p = S.cat.plantas.filter(function (x) { return x.planta_id === id; })[0]; return p ? p.nombre : id; }

  function cfgUsers() {
    FH.call('admin.users.list').then(function (users) {
      S.users = users;
      var e = S.editing || {};
      var allPlants = S.cat.plantas;
      var sel = String(e.plantas || '').split(',');
      $('#cfg').innerHTML =
        '<h2>' + (e.usuario_id ? 'Editar usuario' : 'Dar de alta un usuario') + '</h2><form id="uf" class="form" novalidate>' +
        '<div class="field"><label for="u-co">Correo</label><input id="u-co" type="text" autocomplete="off" value="' + esc(e.correo || '') + '" required></div>' +
        '<div class="field"><label for="u-no">Nombre</label><input id="u-no" type="text" value="' + esc(e.nombre || '') + '"></div>' +
        '<div class="field"><label for="u-ro">Rol</label><select id="u-ro">' + [['enf', 'Enfermería'], ['ser', 'Servicios'], ['adm', 'Administrador']].map(function (r) {
          return '<option value="' + r[0] + '"' + (e.rol === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><span class="lbl">Plantas</span><div class="row">' + allPlants.map(function (p) {
          return '<label class="row" style="gap:6px"><input type="checkbox" class="u-pl" value="' + esc(p.planta_id) + '"' + (e.plantas === '*' || sel.indexOf(p.planta_id) >= 0 ? ' checked' : '') + '>' + esc(p.nombre) + '</label>'; }).join('') +
        '</div><small class="muted">El administrador ve todas. Las enfermeras que se cubren entre plantas llevan todas marcadas.</small></div>' +
        '<div class="field"><label for="u-pb">Planta base</label><select id="u-pb"><option value="">Ninguna</option>' + allPlants.map(function (p) {
          return '<option value="' + esc(p.planta_id) + '"' + (e.planta_base === p.planta_id ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') +
        '</select><small class="muted">Solo para avisos: recibe el resumen diario de esa planta. No limita lo que puede ver.</small></div>' +
        (e.usuario_id ? '<div class="field"><label for="u-ac">Estado</label><select id="u-ac"><option value="SI"' + (e.activo !== 'NO' ? ' selected' : '') + '>Activo</option><option value="NO"' + (e.activo === 'NO' ? ' selected' : '') + '>Inactivo (cierra sus sesiones)</option></select></div>' : '') +
        '<div class="field wide"><p id="u-err" class="err" role="alert" style="margin:0"></p><div class="row"><button class="btn pri" type="submit" id="u-save">' + (e.usuario_id ? 'Guardar cambios' : 'Dar de alta') + '</button>' +
        (e.usuario_id ? '<button class="btn" type="button" id="u-cancel">Cancelar</button>' : '') + '</div></div></form>' +
        tbl(['Correo', 'Nombre', 'Rol', 'Plantas', 'Planta base', 'Estado', ''], users.map(function (u) {
          return [esc(u.correo), esc(u.nombre), { adm: 'Administrador', enf: 'Enfermería', ser: 'Servicios' }[u.rol] || esc(u.rol),
            u.plantas === '*' ? 'Todas' : esc(String(u.plantas).split(',').map(plantName).join(', ')), u.planta_base ? esc(plantName(u.planta_base)) : '<span class="muted">—</span>',
            u.activo === 'SI' ? '<span class="pill p-cer">Activo</span>' : '<span class="pill p-neu">Inactivo</span>',
            '<button class="btn sm" data-edit="' + esc(u.usuario_id) + '">Editar</button>'];
        }));
      $('#uf').onsubmit = saveUser;
      var cancel = $('#u-cancel'); if (cancel) cancel.onclick = function () { S.editing = null; cfgUsers(); };
      $$('[data-edit]').forEach(function (b) { b.onclick = function () { S.editing = S.users.filter(function (u) { return u.usuario_id === b.dataset.edit; })[0]; cfgUsers(); }; });
    }).catch(cfgError);
  }
  var pendingSave = null;
  function saveUser(ev) {
    ev.preventDefault();
    var e = S.editing || {};
    var btn = $('#u-save'); btn.disabled = true;
    pendingSave = pendingSave || FH.uuid(); // el mismo requestId si se reintenta tras un error de red
    FH.call('admin.users.save', {
      usuario_id: e.usuario_id, version: e.version, correo: $('#u-co').value, nombre: $('#u-no').value, rol: $('#u-ro').value,
      plantas: $$('.u-pl').filter(function (x) { return x.checked; }).map(function (x) { return x.value; }).join(','),
      planta_base: $('#u-pb').value, activo: $('#u-ac') ? $('#u-ac').value : 'SI'
    }, { write: true, requestId: pendingSave }).then(function () {
      pendingSave = null; toast(e.usuario_id ? 'Usuario actualizado' : 'Usuario dado de alta'); S.editing = null; cfgUsers();
    }).catch(function (err) {
      if (err.code !== 'NETWORK') pendingSave = null;
      $('#u-err').textContent = err.message; btn.disabled = false;
    });
  }
  var CTIPO = { concesionario: 'Comedor (concesionario)', coordinador: 'Coordinador del concesionario', servicios: 'Servicios (resumen diario)' };
  function cfgContacts() {
    FH.call('admin.contacts.list').then(function (rows) {
      S.contacts = rows;
      var e = S.cEdit || { tipo: 'concesionario', planta_id: '' };
      var plOpts = '<option value="*"' + (e.planta_id === '*' ? ' selected' : '') + '>Todas</option>' + S.cat.plantas.map(function (p) { return '<option value="' + esc(p.planta_id) + '"' + (e.planta_id === p.planta_id ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('');
      $('#cfg').innerHTML = '<h2>' + (e.contacto_id ? 'Editar contacto' : 'Agregar contacto') + '</h2>' +
        '<p class="muted" style="font-size:13px;margin:0">El comedor recibe el aviso de cada incidencia con su enlace. El coordinador recibe copia de los recordatorios por falta de respuesta y un aviso cuando el comedor responde. Servicios recibe el resumen diario de las 8:00.</p>' +
        '<form id="cf" class="form" novalidate><div class="field"><label for="c-ti">Tipo</label><select id="c-ti">' + Object.keys(CTIPO).map(function (k) { return '<option value="' + k + '"' + (e.tipo === k ? ' selected' : '') + '>' + CTIPO[k] + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="c-pl">Planta</label><select id="c-pl"><option value="">Elige</option>' + plOpts + '</select></div>' +
        '<div class="field"><label for="c-co">Correo</label><input id="c-co" type="text" autocomplete="off" value="' + esc(e.correo || '') + '"></div>' +
        '<div class="field"><label for="c-no">Nombre o puesto</label><input id="c-no" type="text" value="' + esc(e.nombre || '') + '"></div>' +
        (e.contacto_id ? '<div class="field"><label for="c-ac">Estado</label><select id="c-ac"><option value="SI"' + (e.activo !== 'NO' ? ' selected' : '') + '>Activo</option><option value="NO"' + (e.activo === 'NO' ? ' selected' : '') + '>Inactivo (deja de recibir)</option></select></div>' : '') +
        '<div class="field wide"><p id="c-err" class="err" role="alert" style="margin:0"></p><div class="row"><button class="btn pri" type="submit" id="c-save">' + (e.contacto_id ? 'Guardar cambios' : 'Agregar') + '</button>' +
        (e.contacto_id ? '<button class="btn" type="button" id="c-cancel">Cancelar</button>' : '') + '</div></div></form>' +
        tbl(['Tipo', 'Planta', 'Correo', 'Nombre', 'Estado', ''], rows.map(function (c) {
          return [esc(CTIPO[c.tipo] || c.tipo), c.planta_id === '*' ? 'Todas' : esc(plantName(c.planta_id)), esc(c.correo), esc(c.nombre),
            c.activo === 'NO' ? '<span class="pill p-neu">Inactivo</span>' : '<span class="pill p-cer">Activo</span>', '<button class="btn sm" data-cedit="' + esc(c.contacto_id) + '">Editar</button>'];
        }));
      var rid = FH.uuid();
      $('#cf').onsubmit = function (ev) {
        ev.preventDefault(); $('#c-save').disabled = true;
        FH.call('admin.contacts.save', { contacto_id: e.contacto_id, version: e.version, tipo: $('#c-ti').value, planta_id: $('#c-pl').value, correo: $('#c-co').value, nombre: $('#c-no').value, activo: $('#c-ac') ? $('#c-ac').value : 'SI' }, { write: true, requestId: rid })
          .then(function () { toast(e.contacto_id ? 'Contacto actualizado' : 'Contacto agregado'); S.cEdit = null; cfgContacts(); })
          .catch(function (err) { if (err.code !== 'NETWORK') rid = FH.uuid(); $('#c-err').textContent = err.message; $('#c-save').disabled = false; });
      };
      var cc = $('#c-cancel'); if (cc) cc.onclick = function () { S.cEdit = null; cfgContacts(); };
      $$('[data-cedit]').forEach(function (b) { b.onclick = function () { S.cEdit = S.contacts.filter(function (c) { return c.contacto_id === b.dataset.cedit; })[0]; cfgContacts(); }; });
    }).catch(cfgError);
  }
  var PNAME = { plazo_respuesta_horas: 'Plazo de primera respuesta (horas)', enlace_dias_tras_cierre: 'Días que el enlace sigue abierto tras el cierre', roles_validan: 'Quién aprueba prórrogas, valida y cierra', correo_responder_a: 'Las respuestas a los correos llegan a' };
  function cfgParams() {
    FH.call('admin.params.list').then(function (rows) {
      $('#cfg').innerHTML = '<h2>Parámetros del seguimiento</h2>' + rows.map(function (p) {
        var ctl = p.clave === 'roles_validan'
          ? '<select id="p-' + p.clave + '">' + [['enf,ser', 'Enfermería y Servicios'], ['enf', 'Solo Enfermería'], ['ser', 'Solo Servicios']].map(function (o) { return '<option value="' + o[0] + '"' + (p.valor === o[0] || (p.valor === 'ser,enf' && o[0] === 'enf,ser') ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'
          : p.clave === 'correo_responder_a' ? '<input id="p-' + p.clave + '" type="email" maxlength="120" placeholder="correo@empresa.com" value="' + esc(p.valor) + '">'
          : '<input id="p-' + p.clave + '" type="number" min="1" step="1" inputmode="numeric" value="' + esc(p.valor) + '">';
        return '<form class="form" data-param="' + p.clave + '" novalidate><div class="field"><label for="p-' + p.clave + '">' + esc(PNAME[p.clave] || p.clave) + '</label>' + ctl + '<small class="muted">' + esc(p.descripcion) + '</small></div>' +
          '<div class="field" style="align-self:end"><button class="btn" type="submit">Guardar</button><p class="err" role="alert" style="margin:0"></p></div></form>';
      }).join('') + '<p class="muted" style="font-size:13px;margin:0">El administrador siempre puede hacer todas las acciones. Los cambios aplican de inmediato y quedan en la bitácora.</p>';
      $$('[data-param]').forEach(function (f) {
        f.onsubmit = function (ev) {
          ev.preventDefault();
          var k = f.dataset.param, btn = f.querySelector('button'), er = f.querySelector('.err'); btn.disabled = true; er.textContent = '';
          FH.call('admin.params.save', { clave: k, valor: $('#p-' + k).value }, { write: true })
            .then(function () { toast('Parámetro guardado'); btn.disabled = false; return loadCatalog(); })
            .catch(function (err) { er.textContent = err.message; btn.disabled = false; });
        };
      });
    }).catch(cfgError);
  }
  var NEST = { Pendiente: 'p-sol', Enviada: 'p-cer', Error: 'p-ven', Omitida: 'p-neu' };
  var MOD = { incidencia: 'Incidencia', auditoria: 'Auditoría', resumen: 'Resumen diario', acceso: 'Código de acceso', encuesta: 'Encuesta', prueba: 'Prueba' };
  function cfgMail() {
    Promise.all([FH.call('admin.notif.list'), FH.call('admin.mail.status')]).then(function (x) {
      var d = x[0], m = x[1];
      var pend = d.rows.filter(function (r) { return r.estado === 'Pendiente'; });
      var prov = m.resend ? 'Resend · ' + esc(m.remitente) : 'Gmail de la cuenta del sistema';
      $('#cfg').innerHTML = '<h2>Envío de correos</h2>' +
        '<div class="summary"><div><span>Se envía por</span><b>' + prov + '</b></div>' +
        (m.resend ? '<div><span>Resend hoy / este mes</span><b>' + esc(m.resend_hoy) + ' de ' + esc(m.tope_dia) + ' · ' + esc(m.resend_mes) + ' de ' + esc(m.tope_mes) + '</b></div>' : '') +
        '<div><span>Respaldo Gmail disponible hoy</span><b>' + esc(m.gmail_cuota) + '</b></div><div><span>Pendientes de enviar</span><b>' + pend.length + '</b></div></div>' +
        (m.resend ? '' : '<div class="note">' + I('info', 18) + '<div><b>Resend no está activo</b>Falta la propiedad del script RESEND_API_KEY. Mientras tanto los correos salen por Gmail.</div></div>') +
        '<p class="muted" style="font-size:13px;margin:0">' + (m.responder_a ? 'Si alguien contesta un correo, la respuesta llega a ' + esc(m.responder_a) + '.' : 'Nadie puede contestar los correos: define a quién llegan las respuestas en Parámetros.') +
        ' Si Resend falla o llega a su tope, el correo sale por Gmail.</p>' +
        '<form class="form" id="mt-form" novalidate style="margin-top:14px"><div class="field"><label for="mt-to">Enviar un correo de prueba a</label><input id="mt-to" type="email" maxlength="120" placeholder="correo@empresa.com" value="' + esc(S.me.correo) + '"></div>' +
        '<div class="field" style="align-self:end"><button class="btn" type="submit" id="mt-go">' + I('mail', 18) + 'Enviar prueba</button><p class="err" role="alert" style="margin:0" id="mt-err"></p></div></form>' +
        (pend.some(function (r) { return r.error; }) ? '<div class="note warn">' + I('triangle-alert', 18) + '<div><b>Hay avisos detenidos</b>' + esc(pend.filter(function (r) { return r.error; })[0].error) + '</div></div>' : '') +
        '<h3 style="margin-top:22px">Correos enviados</h3>' +
        (m.rows.length ? tbl(['Fecha', 'Tipo', 'Para', 'Asunto', 'Medio', 'Estado'], m.rows.map(function (r) {
          var ok = /^Enviado/.test(r.estado);
          return [esc(fmtDate(r.fecha)), esc(MOD[r.modulo] || r.modulo || '—'), esc(r.destinatarios || '—'), esc(r.asunto), esc(r.proveedor),
            '<span class="pill ' + (ok ? 'p-cer' : 'p-ven') + '">' + esc(r.estado) + '</span>' + (r.error ? '<br><small class="muted">' + esc(r.error) + '</small>' : '')];
        })) : '<p class="muted">Todavía no hay correos registrados.</p>') +
        '<h3 style="margin-top:22px">Avisos programados</h3><p class="muted" style="font-size:13px;margin:0">Los avisos se envían cada 15 minutos. Si se acaba la cuota del día, salen al día siguiente.</p>' +
        tbl(['Fecha', 'Aviso', 'Folio', 'Para', 'Estado'], d.rows.map(function (r) {
          return [esc(fmtDate(r.fecha)), esc(AVISO[r.plantilla] || (r.plantilla === 'resumen' ? 'Resumen diario' : r.plantilla)), r.plantilla === 'resumen' ? '—' : '<a href="#seguimiento/' + encodeURIComponent(r.folio) + '">' + esc(r.folio) + '</a>',
            esc(r.destinatarios || '—'), '<span class="pill ' + (NEST[r.estado] || 'p-neu') + '">' + esc(r.estado) + '</span>' + (r.error && r.estado !== 'Enviada' ? '<br><small class="muted">' + esc(r.error) + '</small>' : '')];
        }));
      $('#mt-form').onsubmit = function (ev) {
        ev.preventDefault();
        var b = $('#mt-go'); b.disabled = true; $('#mt-err').textContent = '';
        FH.call('admin.mail.test', { correo: $('#mt-to').value.trim() }, { write: true })
          .then(function (r) { toast('Prueba enviada por ' + r.proveedor); cfgMail(); })
          .catch(function (err) { $('#mt-err').textContent = err.message; b.disabled = false; });
      };
    }).catch(cfgError);
  }
  function cfgPlants() {
    $('#cfg').innerHTML = S.cat.plantas.map(function (p) {
      var srv = S.cat.servicios.filter(function (s) { return s.planta_id === p.planta_id; });
      return '<h3>' + esc(p.nombre) + ' <span class="muted">(' + srv.length + ' servicios)</span></h3>' +
        tbl(['Servicio', 'Turno / esquema', 'Horario', 'Clasificar hasta', 'Días'], srv.map(function (s) {
          return [esc(s.servicio), esc(s.turno_esquema), esc(s.inicio + '–' + s.fin), esc(s.clasificar_hasta), esc(s.dias_operacion)]; }));
    }).join('');
  }
  function cfgStaff() {
    var pu = {}; S.cat.puestos.forEach(function (p) { pu[p.puesto_id] = p.nombre; });
    $('#cfg').innerHTML = tbl(['Planta', 'Turno', 'Horario', 'Días', 'Puesto', 'Cantidad', 'Origen'], S.cat.plantilla.map(function (r) {
      var t = S.cat.turnosConcesionario.filter(function (x) { return x.turno_conc_id === r.turno_conc_id; })[0] || {};
      return [esc(plantName(r.planta_id)), esc(r.turno_conc_id), esc(t.inicio + '–' + t.fin), esc(t.dias), esc(pu[r.puesto_id] || r.puesto_id), esc(r.cantidad),
        /PROPUESTO/.test(r.origen) ? '<span class="pill p-sol">Validar con Oralia</span>' : '<span class="muted">Plantilla real</span>'];
    }));
  }
  function cfgLog() {
    FH.call('admin.log.list', { limit: 100 }).then(function (rows) {
      $('#cfg').innerHTML = tbl(['Fecha', 'Quién', 'Acción', 'Registro'], rows.map(function (r) {
        return [esc(String(r.fecha).replace('T', ' ').slice(0, 16)), esc(r.actor), esc(r.accion), esc(r.entidad_id)]; }));
    }).catch(cfgError);
  }
  function cfgEncuesta() {
    FH.call('admin.enc.status').then(function (st) {
      var last = st.sincronizaciones[0];
      $('#cfg').innerHTML = '<h2>Encuesta de satisfacción</h2><p class="muted" style="margin:0">Food Track lee la hoja de la encuesta cada hora, solo para lectura: nunca la modifica. ' +
        'La hoja debe estar compartida como Lector con la cuenta de Food Track.</p>' +
        '<form id="ef" class="form" novalidate><div class="field wide"><label for="e-id">ID o dirección de la hoja</label><input id="e-id" type="text" autocomplete="off" value="' + esc(st.hoja_id) + '" placeholder="https://docs.google.com/spreadsheets/d/…"></div>' +
        '<div class="field"><label for="e-tab">Pestaña</label><input id="e-tab" type="text" value="' + esc(st.pestana) + '"></div>' +
        '<div class="field"><label for="e-de">Leer respuestas desde</label><input id="e-de" type="date" value="' + esc(st.hoja_id ? st.desde : nowLocal().slice(0, 8) + '01') + '">' +
        '<small class="muted">Las anteriores no se importan. Déjalo vacío para traer todo el histórico.</small></div>' +
        '<div class="field wide"><p id="e-err" class="err" role="alert" style="margin:0"></p><div class="row"><button class="btn pri" type="submit">Guardar</button>' +
        '<button class="btn" type="button" id="e-sync"' + (st.hoja_id ? '' : ' disabled') + '>' + I('refresh-cw', 16) + 'Leer ahora</button></div></div></form>' +
        '<div class="grid g4"><div class="kv"><span class="muted">Última lectura exitosa</span><b style="font-size:15px">' + (st.ultima_ok ? esc(fmtDate(st.ultima_ok)) : 'Nunca') + '</b></div>' +
        '<div class="kv"><span class="muted">Respuestas importadas</span><b>' + st.total + '</b></div>' +
        S.cat.plantas.map(function (p) { return '<div class="kv"><span class="muted">' + esc(p.nombre) + '</span><b>' + (st.por_planta[p.planta_id] || 0) + '</b></div>'; }).join('') + '</div>' +
        (last && last.estado === 'error' ? '<div class="alert">' + I('triangle-alert', 18) + '<span>La última lectura falló: ' + esc(last.error) + ' Los datos anteriores se conservan.</span></div>' : '') +
        tbl(['Fecha', 'Leídas', 'Nuevas', 'Ya no están en la hoja', 'Estado', 'Nota'], st.sincronizaciones.map(function (x) {
          return [esc(fmtDate(x.inicio)), x.leidas, x.nuevas, x.faltantes, x.estado === 'ok' ? '<span class="pill p-cer">Correcta</span>' : '<span class="pill p-ven">Error</span>', esc(x.error || '')];
        }));
      $('#ef').onsubmit = function (ev) {
        ev.preventDefault();
        FH.call('admin.enc.config', { hoja_id: $('#e-id').value, pestana: $('#e-tab').value, desde: $('#e-de').value }, { write: true, requestId: FH.uuid() })
          .then(function () { toast('Encuesta configurada'); cfgEncuesta(); }).catch(function (e) { $('#e-err').textContent = e.message; });
      };
      $('#e-sync').onclick = function () {
        var b = $('#e-sync'); b.disabled = true; b.textContent = 'Leyendo…';
        FH.call('admin.enc.sync').then(function (r) {
          toast(r.estado === 'ok' ? 'Encuesta leída: ' + r.nuevas + (r.nuevas === 1 ? ' respuesta nueva' : ' respuestas nuevas') : 'La lectura falló');
          cfgEncuesta();
        }).catch(function (e) { $('#e-err').textContent = e.message; b.disabled = false; });
      };
    }).catch(cfgError);
  }
  function cfgError(e) { $('#cfg').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }

  start();
})();
