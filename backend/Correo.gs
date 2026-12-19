/**
 * FoodTrack — servicio central de correo. Todos los módulos envían por aquí (sendMail_).
 *
 * Proveedor principal: Resend (https://resend.com) con el dominio propio.
 *   - La clave va SOLO en la propiedad del script RESEND_API_KEY (Configuración del proyecto →
 *     Propiedades de la secuencia de comandos). Nunca en la hoja, en el frontend ni en el repositorio.
 *   - Remitente: MAIL_FROM (propiedad opcional) o MAIL.FROM.
 * Respaldo: Gmail (MailApp) de la cuenta del script, si falta la clave, si Resend falla o si se llegó
 * al tope del plan (se cuenta cada destinatario: 100 al día y 3,000 al mes en el plan gratuito).
 * Cada envío queda en SYS_Correos (hoja de bitácora): fecha, módulo, destinatarios, asunto, proveedor,
 * ID de Resend, estado y error. Una clave única por aviso evita que un reintento duplique el correo.
 */

var MAIL = {
  FROM: 'notificaciones@foodtrack.com.mx',
  NAME: 'FoodTrack',
  API: 'https://api.resend.com/emails',
  DIA: 100,          // plan gratuito de Resend
  MES: 3000
};

/** Cuántos envíos lleva Resend hoy y este mes (hora de planta). */
function resendCount_() {
  var hoy = nowIso_().slice(0, 10), mes = hoy.slice(0, 7);
  var c = parseJson_(prop_('MAIL_RESEND_CNT'));
  if (c.d !== hoy) { c.d = hoy; c.nd = 0; }
  if (c.m !== mes) { c.m = mes; c.nm = 0; }
  c.nd = Number(c.nd || 0); c.nm = Number(c.nm || 0);
  return c;
}

function resendLeft_() {
  if (!prop_('RESEND_API_KEY')) return 0;
  var c = resendCount_();
  return Math.max(0, Math.min(MAIL.DIA - c.nd, MAIL.MES - c.nm));
}

/** ¿Se pueden enviar n correos (destinatarios) ahora, por cualquiera de los dos medios? */
function mailCanSend_(n) {
  n = n || 1;
  return resendLeft_() >= n || MailApp.getRemainingDailyQuota() >= n;
}

function mailList_(v) {
  if (!v) return [];
  return (Array.isArray(v) ? v : String(v).split(',')).map(function (x) { return String(x).trim().toLowerCase(); }).filter(String);
}

/** Diseño institucional: encabezado con el logo, contenido y pie. */
function mailLayout_(inner, replyTo) {
  var base = String(prop_('FRONTEND_URL') || APP.FRONTEND_URL).replace(/\/?$/, '/');
  var foot = replyTo ? 'Correo automático de FoodTrack. Si tienes dudas, responde a este correo y le llegará a Servicios.'
    : 'Correo automático de FoodTrack. Por favor no respondas a este correo.';
  return '<div style="background:#F5F7FA;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">' +
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #D9E2EC;border-radius:12px;overflow:hidden">' +
    '<div style="padding:18px 24px;border-bottom:1px solid #E4E9EF"><img src="' + escHtml_(base + 'img/logo.png') + '" alt="FoodTrack" width="170" style="display:block;height:auto;border:0"></div>' +
    '<div style="padding:22px 24px;font-size:14px;line-height:1.5;color:#1F2933">' + inner + '</div>' +
    '<div style="padding:14px 24px;background:#102A43;color:#BFD8E8;font-size:12px">' + escHtml_(foot) + '</div>' +
    '</div></div>';
}

/** Registro del envío en la hoja de bitácora (nunca guarda el código de acceso). Nunca detiene el envío si falla. */
function mailLog_(m, rec) {
  try {
    insert_('SYS_Correos', {
      correo_id: uid_('COR'), fecha: nowIso_(), modulo: m.modulo || '', entidad_id: m.entidad_id || '', plantilla: m.plantilla || '',
      destinatarios: rec.dest, asunto: m.plantilla === 'codigo' ? 'Código de acceso' : String(m.subject || '').slice(0, 200), proveedor: rec.proveedor, proveedor_id: rec.id || '',
      estado: rec.estado, error: String(rec.error || '').slice(0, 300)
    });
  } catch (e) { console.error(e); }
}

/**
 * Envía un correo. m: { to, cc, subject, text|body, html|htmlBody, modulo, entidad_id, plantilla, clave }.
 * Devuelve { proveedor, id }. Lanza error solo si fallan los dos medios (la cola lo reintenta).
 */
function sendMail_(m) {
  var to = mailList_(m.to), cc = mailList_(m.cc).filter(function (x) { return to.indexOf(x) < 0; });
  if (!to.length) throw new AppError('VALIDATION', 'El correo no tiene destinatario.');
  var n = to.length + cc.length, dest = to.concat(cc).join(', ');
  var text = m.text || m.body || '', inner = m.html || m.htmlBody || '<p>' + escHtml_(text).replace(/\n/g, '<br>') + '</p>';
  var replyTo = param_('correo_responder_a');
  var html = mailLayout_(inner, replyTo);
  var subject = String(m.subject || '');
  var key = prop_('RESEND_API_KEY'), fallo = '';

  if (key && resendLeft_() >= n) {
    var body = { from: MAIL.NAME + ' <' + (prop_('MAIL_FROM') || MAIL.FROM) + '>', to: to, subject: subject, html: html, text: text };
    if (cc.length) body.cc = cc;
    if (replyTo) body.reply_to = replyTo;
    var headers = { Authorization: 'Bearer ' + key };
    if (m.clave) headers['Idempotency-Key'] = String(m.clave).slice(0, 256);
    try {
      var res = UrlFetchApp.fetch(MAIL.API, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(body), muteHttpExceptions: true });
      var code = res.getResponseCode(), out = parseJson_(res.getContentText());
      if (code >= 200 && code < 300) {
        var c = resendCount_(); c.nd += n; c.nm += n; setProp_('MAIL_RESEND_CNT', JSON.stringify(c));
        mailLog_(m, { dest: dest, proveedor: 'Resend', id: out.id, estado: 'Enviado' });
        return { proveedor: 'Resend', id: out.id || '' };
      }
      fallo = 'Resend ' + code + ': ' + (out.message || out.name || res.getContentText());
    } catch (e) {
      fallo = 'Resend: ' + (e && e.message || e);
    }
  } else if (key) {
    fallo = 'Se llegó al tope del plan de Resend (' + MAIL.DIA + ' al día / ' + MAIL.MES + ' al mes).';
  }
  if (fallo) mailLog_(m, { dest: dest, proveedor: 'Resend', estado: 'Error', error: fallo });

  // Respaldo: Gmail de la cuenta del script.
  if (MailApp.getRemainingDailyQuota() < n) {
    var sin = 'Sin cuota de correo hoy.' + (fallo ? ' ' + fallo : '');
    mailLog_(m, { dest: dest, proveedor: 'Gmail', estado: 'Error', error: sin });
    throw new AppError('CUOTA', sin, 503);
  }
  var msg = { to: to.join(','), subject: subject, body: text, htmlBody: html, name: MAIL.NAME };
  if (cc.length) msg.cc = cc.join(',');
  if (replyTo) msg.replyTo = replyTo;
  try {
    MailApp.sendEmail(msg);
  } catch (e2) {
    mailLog_(m, { dest: dest, proveedor: 'Gmail', estado: 'Error', error: e2 && e2.message || e2 });
    throw e2;
  }
  mailLog_(m, { dest: dest, proveedor: 'Gmail', estado: fallo ? 'Enviado (respaldo)' : 'Enviado', error: fallo });
  return { proveedor: 'Gmail', id: '' };
}

// ---------------- Configuración → Correo (solo administrador) ----------------

function apiMailStatus_() {
  var c = resendCount_();
  var rows = [];
  try {
    rows = all_('SYS_Correos').slice(-150).reverse().map(function (r) {
      return { fecha: r.fecha, modulo: r.modulo, entidad_id: r.entidad_id, destinatarios: r.destinatarios, asunto: r.asunto, proveedor: r.proveedor, estado: r.estado, error: r.error };
    });
  } catch (e) { /* la hoja se crea al correr setup */ }
  return {
    resend: !!prop_('RESEND_API_KEY'), remitente: MAIL.NAME + ' <' + (prop_('MAIL_FROM') || MAIL.FROM) + '>', responder_a: param_('correo_responder_a'),
    resend_hoy: c.nd, resend_mes: c.nm, tope_dia: MAIL.DIA, tope_mes: MAIL.MES, gmail_cuota: MailApp.getRemainingDailyQuota(), rows: rows
  };
}

function apiMailTest_(admin, p) {
  var to = String(p.correo || '').trim().toLowerCase();
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new AppError('VALIDATION', 'Escribe un correo válido.');
  rateLimit_('mailtest|' + admin.correo, 10, 3600, 'Ya enviaste varias pruebas. Espera un rato.');
  var r = sendMail_({
    to: to, subject: 'FoodTrack · Correo de prueba', modulo: 'prueba', plantilla: 'prueba',
    text: 'Este es un correo de prueba de FoodTrack enviado por ' + admin.correo + ' el ' + fmtLocal_(nowIso_()) + '.',
    html: '<p style="margin:0 0 10px"><b>Correo de prueba</b></p><p style="margin:0 0 10px">Si lo recibes, el envío de notificaciones de FoodTrack funciona.</p>' +
      '<p style="margin:0;color:#52667D;font-size:12px">Enviado por ' + escHtml_(admin.correo) + ' el ' + escHtml_(fmtLocal_(nowIso_())) + '.</p>'
  });
  logEvent_(admin.correo, 'correo.prueba', 'correo', to, null, r);
  return r;
}
