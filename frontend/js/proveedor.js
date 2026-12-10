/*
 * FoodHub — página del concesionario. Se abre desde el enlace del correo de cada folio.
 * No hay usuario ni contraseña: el código del enlace va después del "#", que el navegador no envía
 * a ningún servidor al abrir la página. Se quita de la barra de direcciones y se guarda solo en esta pestaña.
 * El backend revisa el código en cada acción; esta página no decide permisos.
 */
(function () {
  'use strict';
  var CFG = window.FOODHUB_CONFIG, I = window.FHIcon;
  var KEY = 'fh_prov';
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safe(fn) { try { return fn(); } catch (e) { return null; } }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = I('circle-check', 18) + '<span>' + esc(t) + '</span>'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3500); }

  // El código del enlace: se toma del "#", se quita de la dirección y se guarda solo en esta pestaña.
  var m = /[#&]t=([A-Za-z0-9_-]{40,64})/.exec(location.hash);
  if (m) { safe(function () { sessionStorage.setItem(KEY, m[1]); }); history.replaceState(null, '', location.pathname + location.search); }
  var TOKEN = m ? m[1] : safe(function () { return sessionStorage.getItem(KEY); });

  function call(action, payload, write, rid) {
    var body = { action: action, payload: Object.assign({ token: TOKEN }, payload || {}) };
    if (write) body.requestId = rid || uuid();
    return fetch(CFG.API_URL, { method: 'POST', redirect: 'follow', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw { code: 'NETWORK', message: 'El servidor no respondió. Revisa tu conexión e intenta de nuevo.' }; return r.json(); },
        function () { throw { code: 'NETWORK', message: 'Sin conexión. Revisa tu red e intenta de nuevo.' }; })
      .then(function (res) { if (res.ok) return res.data; throw res.error || { code: 'INTERNAL', message: 'Respuesta inesperada del servidor.' }; });
  }

  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fmtDate(v) {
    var p = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v || '');
    return p ? +p[3] + ' ' + MES[p[2] - 1] + ' ' + p[1] + (p[4] ? ', ' + p[4] + ':' + p[5] : '') : '—';
  }
  function today() {
    var o = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chihuahua', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day;
  }
  var ESTADO = { Registrada: ['p-reg', 'Pendiente de tu respuesta'], Respondida: ['p-res', 'Respondida'], 'Solución reportada': ['p-sol', 'Solución en revisión'], Cerrada: ['p-cer', 'Cerrada'] };
  function pill(e) { var x = ESTADO[e] || ['p-neu', e]; return '<span class="pill ' + x[0] + '">' + esc(x[1]) + '</span>'; }

  function shell(inner) {
    $('#root').innerHTML = '<header class="pv-top"><div class="in"><div class="logo-card"><img src="img/logo.png?v=2" alt="Food Track"></div><small class="pv-sub">Seguimiento de incidencias del comedor</small></div></header><main class="pv">' + inner + '</main>';
  }
  function fail(msg) {
    shell('<div class="empty"><span class="e-ic">' + I('lock', 26) + '</span><h2>No se puede abrir este folio</h2><p>' + esc(msg) + '</p></div>');
  }

  var D = null, ACT = null;
  function load() {
    if (!TOKEN) return fail('El enlace está incompleto. Ábrelo directamente desde el correo que recibiste.');
    call('prov.get').then(function (d) { D = d; draw(); }).catch(function (e) { fail(e.message); });
  }

  function dl(pairs) { return '<dl class="dl">' + pairs.filter(function (p) { return p[1]; }).map(function (p) { return '<dt>' + esc(p[0]) + '</dt><dd>' + p[1] + '</dd>'; }).join('') + '</dl>'; }
  function field(id, label, html, req, hint) { return '<div class="field"><label for="' + id + '">' + label + (req ? '<span class="req">*</span>' : '') + '</label>' + html + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>'; }
  function ta(id, ph) { return '<textarea id="' + id + '" rows="3" maxlength="2000" placeholder="' + esc(ph || '') + '"></textarea>'; }

  function draw() {
    var d = D, p = d.puede;
    var resp = d.respuestas.filter(function (x) { return x.tipo === 'respuesta'; })[0];
    var status = '';
    if (d.estado === 'Registrada') status = '<div class="note' + (d.limite_respuesta && Date.parse(d.limite_respuesta) < Date.now() ? ' warn' : '') + '">' + I('clock', 18) + '<div><b>Esperamos tu respuesta</b>' +
      (d.limite_respuesta ? 'Plazo: ' + esc(fmtDate(d.limite_respuesta)) + '. ' : '') + 'Indica la causa, la acción correctiva y la fecha en que quedará resuelto.</div></div>';
    if (d.estado === 'Respondida') status = '<div class="note">' + I('calendar-days', 18) + '<div><b>Fecha compromiso: ' + esc(fmtDate(d.fecha_compromiso)) + '</b>Cuando quede resuelto, repórtalo aquí. Si necesitas más tiempo, pide una prórroga antes de la fecha.</div></div>';
    if (d.estado === 'Solución reportada') status = '<div class="note">' + I('hourglass', 18) + '<div><b>Solución en revisión</b>Teleflex verificará la solución en el comedor. Te avisaremos por correo.</div></div>';
    if (d.estado === 'Cerrada') status = '<div class="note ok">' + I('circle-check', 18) + '<div><b>Folio cerrado ' + esc(fmtDate(d.cerrada)) + '</b>Ya no requiere acciones. Este enlace queda solo para consulta por un tiempo.</div></div>';

    var acts = [['responder', 'Responder', 'pri'], ['solucion', 'Reportar solución', 'pri'], ['prorroga', 'Pedir prórroga', ''], ['comentar', 'Agregar comentario', ''], ['evidencia', 'Agregar fotos', '']]
      .filter(function (a) { return p[a[0]] && !(a[0] === 'comentar' && p.responder); });

    var comp = d.compromisos.length ? '<div class="sub-h"><h3>Fechas compromiso</h3></div><div class="tablewrap"><table class="ev"><thead><tr><th>Fecha</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>' +
      d.compromisos.map(function (c) {
        var cls = { Original: 'p-reg', Pendiente: 'p-sol', Aprobada: 'p-cer', Rechazada: 'p-ven' }[c.estado] || 'p-neu';
        var lbl = c.estado === 'Original' ? 'Original' : c.estado === 'Pendiente' ? 'Prórroga en revisión' : 'Prórroga ' + c.estado.toLowerCase();
        return '<tr><td>' + esc(fmtDate(c.fecha)) + '</td><td><span class="pill ' + cls + '">' + esc(lbl) + '</span></td><td>' + (c.motivo ? esc(c.motivo) : '') + (c.nota ? '<br><span class="muted">Teleflex: ' + esc(c.nota) + '</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '';

    var tl = d.respuestas.slice().reverse().map(function (x) {
      var t = { respuesta: 'Respuesta', comentario: 'Comentario', solucion: 'Solución reportada', validacion: x.datos && x.datos.resultado === 'aceptada' ? 'Solución validada' : 'Solución no aceptada' }[x.tipo] || x.tipo;
      var body = x.tipo === 'respuesta'
        ? dl([['Causa', esc(x.causa)], ['Acción correctiva', esc(x.accion)], ['Responsable', esc(x.responsable)], ['Motivo de la ausencia', esc(x.datos && x.datos.motivo_ausencia)], ['Comentario', esc(x.texto)]])
        : (x.texto ? '<p class="pre">' + esc(x.texto) + '</p>' : '');
      return '<li><span class="tl-dot"></span><div><b>' + esc(t) + '</b><span class="muted"> · ' + esc(x.autor) + ' · ' + esc(fmtDate(x.fecha)) + '</span>' + body + '</div></li>';
    }).join('');

    shell('<div class="head"><div><h1>' + esc(d.folio) + ' ' + pill(d.estado) + (d.critica ? ' <span class="badge crit">' + I('flame', 12) + 'Crítica</span>' : '') + '</h1><p>' + esc(d.tipo) + ' · Comedor ' + esc(d.planta) + '</p></div></div>' +
      status +
      (acts.length ? '<div class="card"><div class="acts">' + acts.map(function (a) { return '<button class="btn ' + a[2] + (ACT === a[0] ? ' on' : '') + '" data-act="' + a[0] + '" type="button">' + esc(a[1]) + '</button>'; }).join('') + '</div><div id="pv-form"></div></div>' : '') +
      '<div class="card"><div class="card-h"><div><h2>' + I('file-text', 18) + 'Lo que se reportó</h2><p>' + I('lock', 13) + ' Reporte de Enfermería. Si no estás de acuerdo, dilo en un comentario.</p></div></div>' +
      dl([['Servicio', esc(d.servicio)], ['Detectada', esc(fmtDate(d.detectada))], ['Categoría', esc(d.categoria)], ['Tipo', esc(d.tipo)], ['Comensales afectados', esc(d.comensales_afectados)]]) +
      '<div class="sub-h"><h3>Descripción</h3></div><p class="pre">' + esc(d.descripcion) + '</p>' +
      (d.datos.length ? '<div class="sub-h"><h3>Datos</h3></div>' + dl(d.datos.map(function (x) { return [x[0], esc(x[1])]; })) : '') +
      (d.evidencias.length ? '<div class="sub-h"><h3>Fotos y documentos</h3></div><ul class="thumbs">' + d.evidencias.map(function (e) {
        return '<li><div class="th" data-ev="' + esc(e.evidencia_id) + '">' + (e.tipo === 'application/pdf' ? I('file-text', 28) : '<span class="skel"></span>') + '</div><div class="fmeta"><b>' + esc(e.nombre) + '</b><span>' + esc(e.subida_por) + ' · ' + esc(fmtDate(e.subida)) + '</span>' +
          (e.tipo === 'application/pdf' ? '<button class="btn sm" data-dl="' + esc(e.evidencia_id) + '" type="button">' + I('download', 14) + 'Descargar</button>' : '') + '</div></li>';
      }).join('') + '</ul>' : '') + '</div>' +
      (comp || tl ? '<div class="card"><div class="card-h"><div><h2>' + I('history', 18) + 'Seguimiento</h2></div></div>' + comp + (tl ? '<ol class="tl" style="margin-top:12px">' + tl + '</ol>' : '') + '</div>' : '') +
      '<p class="muted" style="font-size:12.5px;text-align:center">Este enlace es solo para este folio. No lo reenvíes fuera del equipo del comedor.</p>');
    $$('[data-act]').forEach(function (b) { b.onclick = function () { ACT = ACT === b.dataset.act ? null : b.dataset.act; draw(); if (ACT) $('#pv-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }; });
    $$('[data-dl]').forEach(function (b) { b.onclick = function () { download(b.dataset.dl); }; });
    if (ACT && p[ACT]) form(ACT); else ACT = null;
    thumbs();
  }

  function form(act) {
    var d = D, box = $('#pv-form'), html = '', hoy = today();
    if (act === 'responder') {
      html = '<div class="form">' +
        field('f-causa', 'Causa', ta('f-causa', 'Por qué pasó.'), true) +
        field('f-acc', 'Acción correctiva', ta('f-acc', 'Qué harás para que no se repita.'), true) +
        field('f-resp', 'Puesto responsable', '<input id="f-resp" type="text" maxlength="120" placeholder="Por ejemplo: gerente de comedor">', true, 'El puesto, no el nombre de la persona.') +
        field('f-fecha', 'Fecha compromiso', '<input id="f-fecha" type="date" min="' + hoy + '">', true, 'Cuándo quedará resuelto.') +
        (d.motivos_ausencia ? field('f-mot', 'Motivo de la ausencia', '<select id="f-mot"><option value="">Elige</option>' + d.motivos_ausencia.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select>', true,
          d.motivo_ausencia_reportado && d.motivo_ausencia_reportado !== 'No se sabe' ? 'Enfermería registró: ' + esc(d.motivo_ausencia_reportado) + '.' : '') : '') +
        '<div class="field wide">' + '<label for="f-tx">Comentario</label>' + ta('f-tx', 'Opcional.') + '</div></div>';
    }
    if (act === 'solucion') html = field('f-tx', 'Qué se hizo', ta('f-tx', 'Describe cómo quedó resuelto. Puedes agregar fotos después.'), true);
    if (act === 'prorroga') html = '<div class="form">' + field('f-fecha', 'Nueva fecha', '<input id="f-fecha" type="date" min="' + hoy + '">', true, 'Fecha vigente: ' + esc(fmtDate(d.fecha_compromiso)) + '.') +
      '<div class="field wide"><label for="f-tx">Motivo<span class="req">*</span></label>' + ta('f-tx', 'Por qué necesitas más tiempo.') + '<span class="hint">Teleflex revisará la solicitud. Mientras tanto sigue vigente la fecha actual.</span></div></div>';
    if (act === 'comentar') html = field('f-tx', 'Comentario', ta('f-tx', ''), true);
    if (act === 'evidencia') html = '<div class="field"><label for="f-file">Fotos JPG o PNG, o documentos PDF</label><input id="f-file" type="file" accept="image/jpeg,image/png,application/pdf" multiple><span class="hint">Hasta 5 MB cada uno. Las fotos se reducen antes de enviarse.</span></div>';
    box.innerHTML = '<form class="panel" novalidate style="margin-top:16px">' + html + '<p class="err" id="f-err" role="alert" style="margin:0"></p><div class="row"><button class="btn pri" type="submit" id="f-ok">' +
      ({ responder: 'Enviar respuesta', solucion: 'Reportar solución', prorroga: 'Pedir prórroga', comentar: 'Enviar comentario', evidencia: 'Subir archivos' })[act] + '</button><button class="btn ghost" type="button" id="f-x">Cancelar</button></div></form>';
    $('#f-x').onclick = function () { ACT = null; draw(); };
    box.querySelector('form').oninput = function () { var er = $('#f-err'); if (er && !$('#f-ok').disabled) er.textContent = ''; };
    var rid = uuid();
    var v = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    box.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var ok = $('#f-ok'), er = $('#f-err'); er.textContent = '';
      var need = function (val, msg) { if (!val) throw { message: msg }; return val; };
      var job;
      try {
        if (act === 'evidencia') {
          var files = Array.prototype.slice.call($('#f-file').files);
          need(files.length, 'Elige al menos un archivo.');
          job = files.reduce(function (pr, f) {
            return pr.then(function () { er.textContent = 'Subiendo ' + f.name + '…'; return prepareFile(f); }).then(function (x) { return call('prov.evidence.add', { nombre: x.nombre, data: x.data }, true); });
          }, Promise.resolve()).then(function () { return files.length === 1 ? 'Archivo agregado' : files.length + ' archivos agregados'; });
        } else {
          var payload = { accion: act, texto: v('f-tx') };
          if (act === 'responder') {
            payload.causa = need(v('f-causa'), 'Escribe la causa.');
            payload.accion_correctiva = need(v('f-acc'), 'Escribe la acción correctiva.');
            payload.responsable = need(v('f-resp'), 'Indica el puesto responsable.');
            payload.fecha_compromiso = need(v('f-fecha'), 'Indica la fecha compromiso.');
            if (D.motivos_ausencia) payload.motivo_ausencia = need(v('f-mot'), 'Elige el motivo de la ausencia.');
          }
          if (act === 'prorroga') { payload.fecha = need(v('f-fecha'), 'Indica la nueva fecha.'); need(payload.texto, 'Explica por qué necesitas más tiempo.'); }
          if (act === 'solucion') need(payload.texto, 'Describe qué se hizo.');
          if (act === 'comentar') need(payload.texto, 'Escribe el comentario.');
          job = call('prov.action', payload, true, rid).then(function () {
            return { responder: 'Respuesta enviada', solucion: 'Solución reportada', prorroga: 'Prórroga solicitada', comentar: 'Comentario enviado' }[act];
          });
        }
      } catch (x) { er.textContent = x.message; return; }
      ok.disabled = true;
      job.then(function (msg) { toast(msg); ACT = null; load(); }, function (x) {
        if (x.code !== 'NETWORK') rid = uuid();
        ok.disabled = false; er.textContent = x.message;
      });
    };
    var first = box.querySelector('textarea,input,select'); if (first) first.focus();
  }

  // ---- archivos ----
  var URLS = {};
  function b64Blob(b64, type) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: type }); }
  function thumbs() {
    $$('.th[data-ev]').forEach(function (el) {
      var id = el.dataset.ev, e = D.evidencias.filter(function (x) { return x.evidencia_id === id; })[0];
      if (!e || e.tipo === 'application/pdf') return;
      var show = function (url) { el.innerHTML = '<a href="' + url + '" target="_blank" rel="noopener" class="thb"><img src="' + url + '" alt="' + esc(e.nombre) + '"></a>'; };
      if (URLS[id]) return show(URLS[id]);
      call('prov.evidence.get', { evidencia_id: id }).then(function (r) { URLS[id] = URL.createObjectURL(b64Blob(r.data, r.tipo)); show(URLS[id]); }).catch(function () { el.innerHTML = I('circle-alert', 22); });
    });
  }
  function download(id) {
    call('prov.evidence.get', { evidencia_id: id }).then(function (r) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b64Blob(r.data, r.tipo)); a.download = r.nombre; document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { toast(e.message); });
  }
  function readAsBase64(blob) { return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = function () { bad(new Error('No se pudo leer el archivo.')); }; r.readAsDataURL(blob); }); }
  function prepareFile(file) {
    if (file.type === 'application/pdf') {
      if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error(file.name + ': el PDF pasa de 5 MB.'));
      return readAsBase64(file).then(function (b64) { return { nombre: file.name, data: b64 }; });
    }
    if (!/^image\/(jpeg|png)$/.test(file.type)) return Promise.reject(new Error(file.name + ': solo fotos JPG o PNG y documentos PDF.'));
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (!b) return bad(new Error(file.name + ': no se pudo procesar la foto.')); readAsBase64(b).then(function (b64) { ok({ nombre: file.name.replace(/\.(png|jpe?g)$/i, '') + '.jpg', data: b64 }); }, bad); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error(file.name + ': no se pudo abrir la foto.')); };
      img.src = url;
    });
  }

  load();
})();
