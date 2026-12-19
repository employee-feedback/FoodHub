/**
 * FoodHub — calendario y auditoría mensual.
 *
 * Reglas (decididas con Cristian, 9 dic 2026):
 *  - Una auditoría por planta y por mes. La programa Enfermería (o el administrador): fecha, hora,
 *    enfermera que la realiza y, opcional, la persona del comedor que acompaña. Servicios no participa.
 *  - Se hace dentro del mismo mes. Si el mes termina sin finalizarla, esa planta queda "Sin dato"
 *    (no cuenta como 0). Cancelada (causa interna, con motivo) también queda "Sin dato".
 *  - Cada punto se marca Cumple, No cumple o No aplica. Observación obligatoria en No cumple y en No aplica.
 *    Foto: "Sí" = siempre que aplique; "Sí si no cumple" = cuando no cumple.
 *  - Calificación por sección = Cumple ÷ (Cumple + No cumple). "No aplica" no cuenta.
 *  - Al finalizar, cada "No cumple" se vuelve un hallazgo (folio AUD-<PLANTA>-<AÑO>-0001) que sigue el mismo
 *    flujo del concesionario que una incidencia. Todos los hallazgos de una auditoría van en un solo correo.
 *  - Una auditoría finalizada solo la corrige Servicios o el administrador, con motivo; queda en el historial.
 */

var AUD = { PRG: 'Programada', CUR: 'En curso', FIN: 'Finalizada', CAN: 'Cancelada' };
var AUD_RES = ['Cumple', 'No cumple', 'No aplica'];
var HALLAZGO = { tipo_id: 'TIP-AUD', categoria_id: 'CAT-AUD' };
var AUD_FOTOS_POR_PUNTO = 5;

function audIsFinding_(r) { return r.tipo_id === HALLAZGO.tipo_id; }

function audPoints_() {
  return cachedAll_('AUD_Puntos').filter(function (p) { return p.activo !== 'NO'; })
    .sort(function (a, b) { return a.punto_id < b.punto_id ? -1 : 1; });
}

function audSections_() {
  return cachedAll_('AUD_Secciones').filter(function (s) { return s.activo !== 'NO'; })
    .sort(function (a, b) { return a.seccion_id < b.seccion_id ? -1 : 1; });
}

function curPeriod_() { return nowIso_().slice(0, 7); }

function audFind_(user, id) {
  var a = findBy_('AUD_Programacion', 'programacion_id', String(id || ''));
  if (!a || !canSeePlant_(user, a.planta_id)) throw new AppError('NOT_FOUND', 'No se encontró la auditoría o no tienes acceso a esa planta.', 404);
  return a;
}

function audAnswers_(id) {
  return all_('AUD_Respuestas').filter(function (r) { return r.auditoria_id === id && r.activo !== 'NO'; });
}

/** Estado que se muestra: el guardado más "Vencida" (pasó la fecha) y "Sin dato" (terminó el mes). */
function audView_(a) {
  var hoy = nowIso_().slice(0, 10);
  var open = a.estado === AUD.PRG || a.estado === AUD.CUR;
  var sinDato = open && a.periodo < curPeriod_();
  return { estado: sinDato ? 'Sin dato' : a.estado, vencida: open && !sinDato && String(a.fecha).slice(0, 10) < hoy, sin_dato: sinDato || a.estado === AUD.CAN };
}

function audScore_(answers) {
  var by = {};
  answers.forEach(function (r) { by[r.punto_id] = r.resultado; });
  var tot = { cumple: 0, no_cumple: 0, no_aplica: 0, puntos: 0 };
  var pts = audPoints_();
  var secciones = audSections_().map(function (s) {
    var o = { seccion_id: s.seccion_id, nombre: s.nombre, cumple: 0, no_cumple: 0, no_aplica: 0, puntos: 0 };
    pts.forEach(function (p) {
      if (p.seccion_id !== s.seccion_id) return;
      o.puntos++;
      var r = by[p.punto_id];
      if (r === 'Cumple') o.cumple++; else if (r === 'No cumple') o.no_cumple++; else if (r === 'No aplica') o.no_aplica++;
    });
    ['cumple', 'no_cumple', 'no_aplica', 'puntos'].forEach(function (k) { tot[k] += o[k]; });
    o.pct = pct_(o.cumple, o.no_cumple);
    return o;
  }).filter(function (o) { return o.puntos > 0; });
  tot.pct = pct_(tot.cumple, tot.no_cumple);
  return { secciones: secciones, total: tot };
}

function pct_(ok, bad) { return ok + bad === 0 ? null : Math.round(ok / (ok + bad) * 1000) / 10; }

function userByEmail_(correo) {
  var c = String(correo || '').toLowerCase();
  return cachedAll_('SYS_Usuarios', APP.CACHE_USERS_SEC).filter(function (u) { return String(u.correo).toLowerCase() === c; })[0] || null;
}

/** Enfermeras activas que pueden hacer la auditoría de esa planta (para elegir al programar). */
function audEvaluators_(plantaId) {
  return cachedAll_('SYS_Usuarios', APP.CACHE_USERS_SEC).filter(function (u) {
    return u.activo === 'SI' && (u.rol === 'enf' || u.rol === 'adm') && (!plantaId || canSeePlant_(u, plantaId));
  }).map(function (u) { return { correo: u.correo, nombre: u.nombre || u.correo, rol: u.rol, plantas: userPlants_(u) }; });
}

function audPublic_(a, counts, names) {
  var v = audView_(a);
  var res = parseJson_(a.resultado);
  return {
    programacion_id: a.programacion_id, planta_id: a.planta_id, periodo: a.periodo, fecha: a.fecha, fecha_original: a.fecha_original,
    evaluador: a.responsable_enfermeria, evaluador_nombre: names[a.responsable_enfermeria] || a.responsable_enfermeria,
    contacto_proveedor: a.contacto_proveedor, estado: v.estado, vencida: v.vencida, sin_dato: v.sin_dato,
    avance: { respondidos: counts[a.programacion_id] || 0, total: audPoints_().length },
    pct: res.total ? res.total.pct : null, hallazgos: Number(a.hallazgos || 0),
    iniciada: a.iniciada, finalizada: a.finalizada, motivo_cancelacion: a.motivo_cancelacion, version: Number(a.version)
  };
}

function answeredCounts_() {
  var m = {};
  all_('AUD_Respuestas').forEach(function (r) { if (r.resultado && r.activo !== 'NO') m[r.auditoria_id] = (m[r.auditoria_id] || 0) + 1; });
  return m;
}

// ---------------- lectura ----------------

function apiAudList_(user, p) {
  var periodo = /^\d{4}-\d{2}$/.test(String(p.periodo || '')) ? p.periodo : curPeriod_();
  var names = userNames_();
  var counts = answeredCounts_();
  var rows = all_('AUD_Programacion').filter(function (a) {
    return a.activo !== 'NO' && canSeePlant_(user, a.planta_id) && (!p.planta_id || a.planta_id === p.planta_id) &&
      (p.todas ? true : a.periodo === periodo);
  }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  var out = { periodo: periodo, actual: curPeriod_(), rows: rows.map(function (a) { return audPublic_(a, counts, names); }) };
  if (hasPerm_(user, 'auditoria.programar')) out.evaluadores = audEvaluators_('');
  return out;
}

function apiAudGet_(user, p) {
  var a = audFind_(user, p.programacion_id);
  var names = userNames_();
  var answers = audAnswers_(a.programacion_id);
  var counts = {}; counts[a.programacion_id] = answers.filter(function (r) { return r.resultado; }).length;
  var out = audPublic_(a, counts, names);
  var respIds = {};
  answers.forEach(function (r) { respIds[r.respuesta_id] = r.punto_id; });
  out.respuestas = answers.map(function (r) {
    return { respuesta_id: r.respuesta_id, punto_id: r.punto_id, resultado: r.resultado, observacion: r.observacion, folio: r.folio_generado };
  });
  out.fotos = all_('TRX_Evidencias').filter(function (e) { return e.entidad === 'auditoria' && respIds[e.entidad_id] && e.retirada !== 'SI'; }).map(function (e) {
    return { evidencia_id: e.evidencia_id, punto_id: respIds[e.entidad_id], nombre: e.nombre, tipo: e.tipo, propia: e.creado_por === user.correo };
  });
  out.resultado = parseJson_(a.resultado);
  out.hallazgos_lista = all_('TRX_Incidencias').filter(function (r) { return audIsFinding_(r) && parseJson_(r.datos).auditoria === a.programacion_id; }).map(function (r) {
    var d = parseJson_(r.datos);
    return { folio: r.folio, estado: r.estado, punto: d.punto, seccion: d.seccion, fecha_compromiso: r.fecha_compromiso };
  });
  out.historial = all_('TRX_HistorialIncidencia').filter(function (h) { return h.folio === a.programacion_id; }).map(function (h) {
    return { fecha: h.fecha, actor: names[h.actor] || h.actor, accion: h.accion, campo: h.campo, antes: h.antes, despues: h.despues };
  });
  out.cancelada_por = names[a.cancelada_por] || a.cancelada_por;
  out.finalizada_por = names[a.finalizada_por] || a.finalizada_por;
  out.puede = audAllowed_(user, a);
  if (out.puede.reprogramar) out.evaluadores = audEvaluators_(a.planta_id);
  return out;
}

function audAllowed_(user, a) {
  var v = audView_(a);
  var open = (a.estado === AUD.PRG || a.estado === AUD.CUR) && !v.sin_dato;
  return {
    iniciar: a.estado === AUD.PRG && open && hasPerm_(user, 'auditoria.realizar'),
    responder: a.estado === AUD.CUR && open && hasPerm_(user, 'auditoria.realizar'),
    finalizar: a.estado === AUD.CUR && open && hasPerm_(user, 'auditoria.realizar'),
    reprogramar: a.estado === AUD.PRG && open && hasPerm_(user, 'auditoria.programar'),
    cancelar: open && hasPerm_(user, 'auditoria.programar'),
    corregir: a.estado === AUD.FIN && hasPerm_(user, 'auditoria.corregir'),
    // Solo el administrador (permiso '*'), p. ej. para auditorías de prueba. En cualquier estado.
    eliminar: hasPerm_(user, 'auditoria.eliminar')
  };
}

// ---------------- programar ----------------

/** Fecha y hora local 'aaaa-mm-ddTHH:mm' → ISO con zona. Debe caer en un mes actual o futuro. */
function audDate_(local) {
  var d = localToDate_(local);
  var iso = isoDate_(d);
  if (iso.slice(0, 7) < curPeriod_()) throw new AppError('VALIDATION', 'La fecha debe ser de este mes o de un mes próximo.');
  if (iso.slice(0, 4) > String(Number(curPeriod_().slice(0, 4)) + 1)) throw new AppError('VALIDATION', 'La fecha está demasiado lejos.');
  return iso;
}

function audEvaluator_(correo, plantaId) {
  var u = userByEmail_(correo);
  if (!u || u.activo !== 'SI' || (u.rol !== 'enf' && u.rol !== 'adm') || !canSeePlant_(u, plantaId)) {
    throw new AppError('VALIDATION', 'Elige a la enfermera que hará la auditoría (debe tener acceso a esa planta).');
  }
  return u;
}

function apiAudSchedule_(user, p) {
  var plantaId = String(p.planta_id || '');
  if (!catRow_('CAT_Plantas', 'planta_id', plantaId) || !canSeePlant_(user, plantaId)) throw new AppError('VALIDATION', 'Elige la planta.');
  var fecha = audDate_(p.fecha);
  var periodo = fecha.slice(0, 7);
  var ev = audEvaluator_(p.evaluador, plantaId);
  var dup = all_('AUD_Programacion').filter(function (a) { return a.planta_id === plantaId && a.periodo === periodo && a.estado !== AUD.CAN && a.activo !== 'NO'; });
  if (dup.length) throw new AppError('VALIDATION', 'Esa planta ya tiene auditoría programada en ese mes. Reprográmala en lugar de crear otra.');
  var id = uid_('AUD');
  var now = nowIso_();
  insert_('AUD_Programacion', {
    programacion_id: id, planta_id: plantaId, periodo: periodo, fecha: fecha, fecha_original: fecha, responsable_enfermeria: ev.correo,
    responsable_servicios: '', contacto_proveedor: cleanText_(p.contacto_proveedor, 120), estado: AUD.PRG, programada_en: now
  }, user.correo);
  history_(id, user.correo, 'aud.programada', 'fecha', '', fecha);
  logEvent_(user.correo, 'auditoria.programar', 'auditoria', id, null, { planta_id: plantaId, fecha: fecha, evaluador: ev.correo });
  return { programacion_id: id };
}

// ---------------- acciones ----------------

function apiAudAction_(user, p) {
  var a = audFind_(user, p.programacion_id);
  var can = audAllowed_(user, a);
  var accion = String(p.accion || '');
  if (!can.hasOwnProperty(accion) || accion === 'responder') throw new AppError('BAD_REQUEST', 'Acción desconocida.');
  if (!can[accion]) {
    var perm = { iniciar: 'auditoria.realizar', finalizar: 'auditoria.realizar', reprogramar: 'auditoria.programar', cancelar: 'auditoria.programar', corregir: 'auditoria.corregir', eliminar: 'auditoria.eliminar' }[accion];
    if (!hasPerm_(user, perm)) throw new AppError('FORBIDDEN', 'Tu rol no tiene permiso para esta acción.', 403);
    var v = audView_(a);
    if (v.estado === 'Sin dato' && a.estado !== AUD.CAN) throw new AppError('VALIDATION', 'Ese mes ya terminó: la auditoría quedó sin dato.');
    throw new AppError('VALIDATION', 'La auditoría está ' + a.estado.toLowerCase() + '; ya no admite esa acción.');
  }
  if (accion === 'eliminar') return audDelete_(a, p, user.correo, cleanText_(p.texto, INC_TEXT_MAX));
  if (p.version !== undefined && p.version !== null && accion !== 'corregir' && Number(p.version) !== Number(a.version)) {
    throw new AppError('CONFLICT', 'Otra persona modificó esta auditoría. Recarga para ver la versión actual.', 409);
  }
  var actor = user.correo, now = nowIso_(), texto = cleanText_(p.texto, INC_TEXT_MAX);

  if (accion === 'reprogramar') {
    var patch = {}, changes = [];
    if (p.fecha) {
      var f = audDate_(p.fecha);
      if (f.slice(0, 7) !== a.periodo) throw new AppError('VALIDATION', 'La nueva fecha debe quedar en el mismo mes de la auditoría.');
      if (f !== a.fecha) { patch.fecha = f; changes.push(['fecha', a.fecha, f]); }
    }
    if (p.evaluador && String(p.evaluador).toLowerCase() !== String(a.responsable_enfermeria).toLowerCase()) {
      var ev = audEvaluator_(p.evaluador, a.planta_id);
      patch.responsable_enfermeria = ev.correo; changes.push(['evaluador', a.responsable_enfermeria, ev.correo]);
    }
    if (p.contacto_proveedor !== undefined) {
      var cp = cleanText_(p.contacto_proveedor, 120);
      if (cp !== String(a.contacto_proveedor || '')) { patch.contacto_proveedor = cp; changes.push(['contacto_proveedor', a.contacto_proveedor, cp]); }
    }
    if (!changes.length) throw new AppError('VALIDATION', 'No hay cambios.');
    if (patch.fecha && !texto) throw new AppError('VALIDATION', 'Escribe el motivo del cambio de fecha.');
    patch.programada_en = now;
    var res = update_('AUD_Programacion', a.programacion_id, patch, actor, p.version);
    changes.forEach(function (c) { history_(a.programacion_id, actor, 'aud.reprogramada', c[0], c[1], c[2]); });
    if (texto) history_(a.programacion_id, actor, 'nota', '', '', texto);
    logEvent_(actor, 'auditoria.reprogramar', 'auditoria', a.programacion_id, res.before, patch);
    return { programacion_id: a.programacion_id, version: Number(res.after.version) };
  }

  if (accion === 'cancelar') {
    if (!texto) throw new AppError('VALIDATION', 'Escribe el motivo de la cancelación.');
    var rc = update_('AUD_Programacion', a.programacion_id, { estado: AUD.CAN, cancelada: now, cancelada_por: actor, motivo_cancelacion: texto }, actor, p.version);
    history_(a.programacion_id, actor, 'aud.cancelada', 'estado', a.estado, AUD.CAN);
    history_(a.programacion_id, actor, 'nota', '', '', texto);
    logEvent_(actor, 'auditoria.cancelar', 'auditoria', a.programacion_id, rc.before, { estado: AUD.CAN });
    return { programacion_id: a.programacion_id, version: Number(rc.after.version) };
  }

  if (accion === 'iniciar') {
    var ip = { estado: AUD.CUR, iniciada: now };
    if (p.contacto_proveedor !== undefined) ip.contacto_proveedor = cleanText_(p.contacto_proveedor, 120);
    if (String(a.responsable_enfermeria).toLowerCase() !== String(actor).toLowerCase()) {
      ip.responsable_enfermeria = actor;
      history_(a.programacion_id, actor, 'aud.reprogramada', 'evaluador', a.responsable_enfermeria, actor);
    }
    var ri = update_('AUD_Programacion', a.programacion_id, ip, actor, p.version);
    history_(a.programacion_id, actor, 'aud.iniciada', 'estado', a.estado, AUD.CUR);
    logEvent_(actor, 'auditoria.iniciar', 'auditoria', a.programacion_id, null, ip);
    return { programacion_id: a.programacion_id, version: Number(ri.after.version) };
  }

  if (accion === 'finalizar') return audFinalize_(user, a, p);
  if (accion === 'corregir') return audCorrect_(user, a, p, texto);
}

/** Guarda (o borra) la respuesta de un punto mientras la auditoría está en curso. */
function apiAudAnswer_(user, p) {
  var a = audFind_(user, p.programacion_id);
  if (!audAllowed_(user, a).responder) throw new AppError('VALIDATION', 'La auditoría no está en curso.');
  var punto = audPoints_().filter(function (x) { return x.punto_id === String(p.punto_id || ''); })[0];
  if (!punto) throw new AppError('VALIDATION', 'Punto desconocido.');
  var resultado = String(p.resultado || '');
  if (resultado && AUD_RES.indexOf(resultado) < 0) throw new AppError('VALIDATION', 'Elige Cumple, No cumple o No aplica.');
  var r = audAnswerRow_(a, punto.punto_id, user.correo);
  var patch = { resultado: resultado, observacion: cleanText_(p.observacion, INC_TEXT_MAX), respondido_en: nowIso_(), respondido_por: user.correo };
  update_('AUD_Respuestas', r.respuesta_id, patch, user.correo);
  return { respuesta_id: r.respuesta_id, respondidos: audAnswers_(a.programacion_id).filter(function (x) { return x.resultado; }).length };
}

function audAnswerRow_(a, puntoId, actor) {
  var r = audAnswers_(a.programacion_id).filter(function (x) { return x.punto_id === puntoId; })[0];
  if (r) return r;
  r = { respuesta_id: uid_('ARS'), auditoria_id: a.programacion_id, punto_id: puntoId, resultado: '', observacion: '', justificacion: '', folio_generado: '' };
  insert_('AUD_Respuestas', r, actor);
  return r;
}

/** Revisa que todo esté completo; devuelve la lista de faltantes legible. */
function audMissing_(a, answers, fotos) {
  var by = {}, nfotos = {};
  answers.forEach(function (r) { by[r.punto_id] = r; });
  fotos.forEach(function (e) { nfotos[e.punto_id] = (nfotos[e.punto_id] || 0) + 1; });
  var out = [];
  audPoints_().forEach(function (p, i) {
    var r = by[p.punto_id] || {}, n = i + 1;
    if (!r.resultado) { out.push('punto ' + n + ': sin resultado'); return; }
    if (r.resultado !== 'Cumple' && !String(r.observacion || '').trim()) out.push('punto ' + n + ': falta la observación');
    var foto = p.evidencia_requerida === 'Sí' ? r.resultado !== 'No aplica' : p.evidencia_requerida === 'Sí si no cumple' ? r.resultado === 'No cumple' : false;
    if (foto && !nfotos[p.punto_id]) out.push('punto ' + n + ': falta la foto');
  });
  return out;
}

function audPhotos_(answers) {
  var ids = {};
  answers.forEach(function (r) { ids[r.respuesta_id] = r.punto_id; });
  return all_('TRX_Evidencias').filter(function (e) { return e.entidad === 'auditoria' && ids[e.entidad_id] && e.retirada !== 'SI'; })
    .map(function (e) { return { e: e, punto_id: ids[e.entidad_id] }; });
}

function audFinalize_(user, a, p) {
  var answers = audAnswers_(a.programacion_id);
  var fotos = audPhotos_(answers);
  var miss = audMissing_(a, answers, fotos);
  if (miss.length) {
    throw new AppError('VALIDATION', 'Antes de finalizar completa: ' + miss.slice(0, 6).join('; ') + (miss.length > 6 ? ' y ' + (miss.length - 6) + ' más' : '') + '.');
  }
  var score = audScore_(answers);
  var now = nowIso_();
  var folios = [];
  var pts = {};
  audPoints_().forEach(function (x) { pts[x.punto_id] = x; });
  answers.filter(function (r) { return r.resultado === 'No cumple'; }).forEach(function (r) {
    folios.push(createFinding_(a, r, pts[r.punto_id], user.correo, fotos));
  });
  var res = update_('AUD_Programacion', a.programacion_id, {
    estado: AUD.FIN, finalizada: now, finalizada_por: user.correo, resultado: JSON.stringify(score), hallazgos: folios.length
  }, user.correo, p.version);
  history_(a.programacion_id, user.correo, 'aud.finalizada', 'estado', a.estado, AUD.FIN);
  if (folios.length) enqueueAudit_('hallazgos', a.programacion_id, { folios: folios });
  logEvent_(user.correo, 'auditoria.finalizar', 'auditoria', a.programacion_id, null, { pct: score.total.pct, hallazgos: folios });
  return { programacion_id: a.programacion_id, version: Number(res.after.version), resultado: score, hallazgos: folios };
}

/** Un "No cumple" se vuelve un folio de hallazgo con el flujo del concesionario. */
function createFinding_(a, r, punto, actor, fotos) {
  var planta = catRow_('CAT_Plantas', 'planta_id', a.planta_id);
  var sec = catRow_('AUD_Secciones', 'seccion_id', punto.seccion_id) || {};
  var ev = userByEmail_(a.responsable_enfermeria) || userByEmail_(actor) || {};
  var now = nowIso_(), yr = now.slice(0, 4);
  var n = nextCounter_('AUD-' + planta.clave + '-' + yr);
  var folio = 'AUD-' + planta.clave + '-' + yr + '-' + ('000' + n).slice(-4);
  insert_('TRX_Incidencias', {
    folio: folio, planta_id: a.planta_id, servicio_id: '', tipo_id: HALLAZGO.tipo_id, categoria_id: HALLAZGO.categoria_id,
    reporta_usuario_id: ev.usuario_id || '', detectada: a.iniciada || a.fecha, registrada: now, estado: INC.REG, critica: 'NO',
    comensales_afectados: '', descripcion: r.observacion, auditoria_respuesta_id: r.respuesta_id,
    datos: JSON.stringify({ seccion: sec.nombre || '', punto: punto.texto, criterio: punto.criterio, auditoria: a.programacion_id }),
    dia_operativo: String(a.iniciada || a.fecha).slice(0, 10), turno: ''
  }, actor);
  history_(folio, actor, 'registro', '', '', { tipo_id: HALLAZGO.tipo_id, estado: INC.REG, origen: 'auditoría' });
  (fotos || audPhotos_([r])).filter(function (f) { return f.punto_id === r.punto_id; }).forEach(function (f) {
    insert_('TRX_Evidencias', {
      evidencia_id: uid_('EVI'), entidad: 'incidencia', entidad_id: folio, archivo_id: f.e.archivo_id, nombre: f.e.nombre,
      tipo: f.e.tipo, bytes: f.e.bytes, visible_proveedor: 'SI', retirada: 'NO'
    }, f.e.creado_por);
  });
  updateQuiet_('AUD_Respuestas', r.respuesta_id, { folio_generado: folio });
  return folio;
}

/** Corrección de un punto en una auditoría finalizada (Servicios o administrador, con motivo). */
function audCorrect_(user, a, p, motivo) {
  if (!motivo) throw new AppError('VALIDATION', 'Escribe el motivo de la corrección.');
  var punto = audPoints_().filter(function (x) { return x.punto_id === String(p.punto_id || ''); })[0];
  if (!punto) throw new AppError('VALIDATION', 'Punto desconocido.');
  var resultado = String(p.resultado || '');
  if (AUD_RES.indexOf(resultado) < 0) throw new AppError('VALIDATION', 'Elige Cumple, No cumple o No aplica.');
  var obs = cleanText_(p.observacion, INC_TEXT_MAX);
  if (resultado !== 'Cumple' && !obs) throw new AppError('VALIDATION', 'Escribe la observación.');
  var r = audAnswerRow_(a, punto.punto_id, user.correo);
  if (r.resultado === resultado && String(r.observacion || '') === obs) throw new AppError('VALIDATION', 'No hay cambios.');
  var actor = user.correo;
  update_('AUD_Respuestas', r.respuesta_id, { resultado: resultado, observacion: obs, respondido_en: nowIso_(), respondido_por: actor }, actor);
  history_(a.programacion_id, actor, 'aud.correccion', punto.punto_id, r.resultado, resultado);
  history_(a.programacion_id, actor, 'nota', '', '', motivo);

  var folio = r.folio_generado;
  var prev = folio ? findBy_('TRX_Incidencias', 'folio', folio) : null;
  var nuevos = [];
  if (resultado !== 'No cumple' && prev && isOpen_(prev)) {
    update_('TRX_Incidencias', prev.folio, { estado: INC.CAN, cancelada: nowIso_(), cancelada_por: actor, motivo_cancelacion: 'Corrección de la auditoría: ' + motivo }, actor);
    history_(prev.folio, actor, 'cancelacion', 'estado', prev.estado, INC.CAN);
    history_(prev.folio, actor, 'nota', '', '', 'Corrección de la auditoría: ' + motivo);
    revokeTokens_(prev.folio);
  }
  if (resultado === 'No cumple' && !(prev && prev.estado !== INC.CAN)) {
    r.observacion = obs;
    nuevos.push(createFinding_(a, r, punto, actor));
    enqueueAudit_('hallazgos', a.programacion_id, { folios: nuevos });
  }
  var answers = audAnswers_(a.programacion_id);
  var score = audScore_(answers);
  var abiertos = all_('TRX_Incidencias').filter(function (x) { return audIsFinding_(x) && x.estado !== INC.CAN && parseJson_(x.datos).auditoria === a.programacion_id; }).length;
  updateQuiet_('AUD_Programacion', a.programacion_id, { resultado: JSON.stringify(score), hallazgos: abiertos });
  logEvent_(actor, 'auditoria.corregir', 'auditoria', a.programacion_id, { punto_id: punto.punto_id, resultado: r.resultado }, { resultado: resultado, motivo: motivo, hallazgos_nuevos: nuevos });
  return { programacion_id: a.programacion_id, resultado: score, hallazgos: nuevos };
}

// ---------------- eliminar (solo administrador) ----------------

/**
 * Eliminación definitiva de una auditoría (p. ej. de prueba). Antes hay que cancelar sus hallazgos.
 * Borra los hallazgos cancelados (como "Eliminar definitivamente" de un folio), las respuestas, las fotos
 * (a la papelera de Drive), el historial, los avisos y la programación. Deja de contar en la evaluación.
 * En la bitácora queda quién la eliminó, cuándo, por qué y una copia del registro.
 */
function audDelete_(a, p, actor, texto) {
  if (String(p.confirmar || '').trim().toUpperCase() !== 'ELIMINAR') {
    throw new AppError('VALIDATION', 'Para confirmar, escribe ELIMINAR.');
  }
  if (!texto) throw new AppError('VALIDATION', 'Escribe el motivo de la eliminación.');
  var hall = all_('TRX_Incidencias').filter(function (x) { return audIsFinding_(x) && parseJson_(x.datos).auditoria === a.programacion_id; });
  var vivos = hall.filter(function (x) { return x.estado !== INC.CAN; });
  if (vivos.length) {
    throw new AppError('VALIDATION', 'Primero cancela sus hallazgos: ' + vivos.map(function (x) { return x.folio; }).join(', ') + '.');
  }
  hall.forEach(function (x) { deleteIncident_(x, { confirmar: x.folio }, actor, 'Se eliminó la auditoría: ' + texto); });
  var resp = all_('AUD_Respuestas').filter(function (r) { return r.auditoria_id === a.programacion_id; });
  var ids = {}; resp.forEach(function (r) { ids[r.respuesta_id] = 1; });
  var fotos = 0, evs = 0;
  all_('TRX_Evidencias').filter(function (e) { return e.entidad === 'auditoria' && ids[e.entidad_id]; }).forEach(function (e) {
    if (e.archivo_id) { try { DriveApp.getFileById(e.archivo_id).setTrashed(true); fotos++; } catch (err) { /* ya no existe */ } }
  });
  Object.keys(ids).forEach(function (id) { evs += deleteWhere_('TRX_Evidencias', 'entidad_id', id); });
  var borrados = {
    hallazgos: hall.map(function (x) { return x.folio; }),
    respuestas: deleteWhere_('AUD_Respuestas', 'auditoria_id', a.programacion_id),
    evidencias: evs, fotos_a_papelera: fotos,
    historial: deleteWhere_('TRX_HistorialIncidencia', 'folio', a.programacion_id),
    avisos: deleteWhere_('SYS_Notificaciones', 'entidad_id', a.programacion_id)
  };
  var copia = {};
  Object.keys(a).forEach(function (k) { if (k !== '_row') copia[k] = a[k]; });
  deleteWhere_('AUD_Programacion', 'programacion_id', a.programacion_id);
  logEvent_(actor, 'auditoria.eliminar', 'auditoria', a.programacion_id, copia, { motivo: texto, borrados: borrados });
  return { programacion_id: a.programacion_id, eliminado: true };
}

// ---------------- fotos de la auditoría ----------------

function apiAudEvidAdd_(user, p) {
  var a = audFind_(user, p.programacion_id);
  if (!audAllowed_(user, a).responder) throw new AppError('VALIDATION', 'Solo se agregan fotos mientras la auditoría está en curso.');
  var punto = audPoints_().filter(function (x) { return x.punto_id === String(p.punto_id || ''); })[0];
  if (!punto) throw new AppError('VALIDATION', 'Punto desconocido.');
  var up = decodeUpload_(p);
  if (up.mime === 'application/pdf') throw new AppError('VALIDATION', 'En la auditoría solo se aceptan fotos.');
  var r = audAnswerRow_(a, punto.punto_id, user.correo);
  var n = all_('TRX_Evidencias').filter(function (e) { return e.entidad === 'auditoria' && e.entidad_id === r.respuesta_id && e.retirada !== 'SI'; }).length;
  if (n >= AUD_FOTOS_POR_PUNTO) throw new AppError('VALIDATION', 'Ese punto ya tiene ' + AUD_FOTOS_POR_PUNTO + ' fotos.');
  var id = uid_('EVI');
  var file = evidFolder_().createFile(Utilities.newBlob(up.bytes, up.mime, a.programacion_id + '_' + punto.punto_id + '_' + id + '.' + EVID.TIPOS[up.mime]));
  insert_('TRX_Evidencias', {
    evidencia_id: id, entidad: 'auditoria', entidad_id: r.respuesta_id, archivo_id: file.getId(), nombre: up.nombre,
    tipo: up.mime, bytes: up.bytes.length, visible_proveedor: 'SI', retirada: 'NO'
  }, user.correo);
  logEvent_(user.correo, 'evidencia.subir', 'auditoria', a.programacion_id, null, { evidencia_id: id, punto_id: punto.punto_id, bytes: up.bytes.length });
  return { evidencia_id: id };
}

function audEvidFind_(user, id) {
  var e = findBy_('TRX_Evidencias', 'evidencia_id', String(id || ''));
  if (!e || e.entidad !== 'auditoria') throw new AppError('NOT_FOUND', 'No se encontró la foto.', 404);
  var r = findBy_('AUD_Respuestas', 'respuesta_id', e.entidad_id);
  var a = audFind_(user, r && r.auditoria_id);
  return { e: e, a: a };
}

function apiAudEvidGet_(user, p) {
  var f = audEvidFind_(user, p.evidencia_id);
  var blob = DriveApp.getFileById(f.e.archivo_id).getBlob();
  return { evidencia_id: f.e.evidencia_id, nombre: f.e.nombre, tipo: f.e.tipo, data: Utilities.base64Encode(blob.getBytes()) };
}

/** Quita una foto tomada por error mientras la auditoría sigue en curso (no se borra del Drive). */
function apiAudEvidRemove_(user, p) {
  var f = audEvidFind_(user, p.evidencia_id);
  if (!audAllowed_(user, f.a).responder) throw new AppError('VALIDATION', 'Solo se quitan fotos mientras la auditoría está en curso.');
  if (f.e.retirada === 'SI') return { ok: true };
  update_('TRX_Evidencias', f.e.evidencia_id, { retirada: 'SI', motivo_retiro: 'Quitada durante la auditoría' }, user.correo);
  return { ok: true };
}

// ---------------- correos de auditoría ----------------

function enqueueAudit_(plantilla, id, datos) {
  insert_('SYS_Notificaciones', {
    notificacion_id: uid_('NOT'), clave: plantilla + '|' + id + '|' + nowIso_(), plantilla: plantilla, destinatarios: '', entidad: 'auditoria',
    entidad_id: id, programada: nowIso_(), enviada: '', estado: NOTIF.PEN, error: '', intentos: 0, datos: JSON.stringify(datos || {})
  }, 'sistema');
}

/** Recordatorios a la enfermera: un día antes y el mismo día. No si se programó ese mismo día. */
function scheduleAuditReminders_() {
  var now = nowIso_(), hoy = now.slice(0, 10), manana = addDays_(hoy, 1);
  all_('AUD_Programacion').forEach(function (a) {
    if (a.estado !== AUD.PRG || a.activo === 'NO') return;
    var dia = String(a.fecha).slice(0, 10);
    var hoyProgramada = String(a.programada_en || a.creado_en).slice(0, 10) === hoy;
    if (dia === manana && a.recordatorio_previo !== a.fecha) {
      if (!hoyProgramada) enqueueAudit_('aud_recordatorio', a.programacion_id, { cuando: 'manana' });
      updateQuiet_('AUD_Programacion', a.programacion_id, { recordatorio_previo: a.fecha });
    }
    var t = Date.parse(a.fecha);
    if (dia === hoy && a.recordatorio_dia !== a.fecha && Date.now() < t && (now.slice(11, 16) >= '08:00' || Date.now() > t - 2 * 3600e3)) {
      if (!hoyProgramada) enqueueAudit_('aud_recordatorio', a.programacion_id, { cuando: 'hoy' });
      updateQuiet_('AUD_Programacion', a.programacion_id, { recordatorio_dia: a.fecha });
    }
    // Aviso al supervisor del comedor: el mismo día, 2 h antes (si eso cae antes de las 8:00 y la auditoría es
    // después de las 8:00, a las 8:00). Nunca al programarla, para que la auditoría refleje la operación normal.
    if (dia === hoy && a.aviso_proveedor !== a.fecha && Date.now() < t) {
      var desde = t - 2 * 3600e3, ocho = Date.parse(hoy + 'T08:00:00' + now.slice(19));
      if (desde < ocho && t > ocho) desde = ocho;
      if (Date.now() >= desde) {
        enqueueAudit_('aud_aviso_proveedor', a.programacion_id, {});
        updateQuiet_('AUD_Programacion', a.programacion_id, { aviso_proveedor: a.fecha });
      }
    }
  });
}

/** Envía un aviso de auditoría de la cola. Devuelve 'enviada' | 'pendiente' | 'omitida' | 'sin_cuota' | 'error'. */
function sendAuditNotice_(n) {
  var a = findBy_('AUD_Programacion', 'programacion_id', n.entidad_id);
  var datos = parseJson_(n.datos);
  var planta = a ? ((catRow_('CAT_Plantas', 'planta_id', a.planta_id) || {}).nombre || a.planta_id) : '';
  var skip = function (msg) { updateQuiet_('SYS_Notificaciones', n.notificacion_id, { estado: NOTIF.OMI, error: msg }); return 'omitida'; };
  if (!a) return skip('La auditoría ya no existe.');

  if (n.plantilla === 'aud_recordatorio') {
    if (a.estado !== AUD.PRG) return skip('La auditoría ya no está programada.');
    var to = String(a.responsable_enfermeria || '').toLowerCase();
    if (!mailCanSend_(1)) return 'sin_cuota';
    var base = String(prop_('FRONTEND_URL') || APP.FRONTEND_URL).replace(/\/?$/, '/');
    var link = base + '#auditoria/' + a.programacion_id;
    var cuando = datos.cuando === 'hoy' ? 'hoy' : 'mañana';
    var subject = 'FoodTrack · Auditoría de ' + planta + ' ' + cuando + ' a las ' + String(a.fecha).slice(11, 16);
    var lines = ['Tienes programada la auditoría mensual del comedor de ' + planta + ' el ' + fmtLocal_(a.fecha) + '.',
      a.contacto_proveedor ? 'Acompaña por el comedor: ' + a.contacto_proveedor + '.' : '', 'Ábrela desde la tablet para capturarla.'].filter(String);
    return audMail_(n, { to: to, subject: subject, body: lines.join('\n') + '\n\n' + link,
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933;max-width:560px">' + lines.map(function (l) { return '<p style="margin:0 0 10px">' + escHtml_(l) + '</p>'; }).join('') +
        '<p style="margin:20px 0"><a href="' + escHtml_(link) + '" style="background:#087F8C;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir la auditoría</a></p></div>' }, []);
  }

  if (n.plantilla === 'aud_aviso_proveedor') {
    if (a.estado !== AUD.PRG) return skip('La auditoría ya no está programada.');
    if (Date.now() >= Date.parse(a.fecha)) return skip('La hora de la auditoría ya pasó.');
    var sup = contacts_('concesionario', a.planta_id);
    if (!sup.length) {
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { error: 'Falta el correo del concesionario de esa planta en Configuración → Contactos.' });
      return 'pendiente';
    }
    if (!mailCanSend_(sup.length)) return 'sin_cuota';
    var enf = userNames_()[String(a.responsable_enfermeria).toLowerCase()] || 'Enfermería';
    var hora = String(a.fecha).slice(11, 16);
    var av = ['Hoy a las ' + hora + ' se realizará la auditoría mensual del comedor de ' + planta + '.',
      'La realizará ' + enf + ' (Enfermería). Por favor asigna a una persona del comedor para que la acompañe en el recorrido.',
      'Este aviso es solo informativo; no necesitas responderlo.'];
    return audMail_(n, { to: sup.join(','), subject: 'FoodTrack · Auditoría del comedor de ' + planta + ' hoy a las ' + hora, body: av.join('\n\n'),
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933;max-width:560px">' + av.map(function (l) { return '<p style="margin:0 0 10px">' + escHtml_(l) + '</p>'; }).join('') + '</div>' }, []);
  }

  if (n.plantilla === 'hallazgos') {
    var incs = (datos.folios || []).map(function (f) { return findBy_('TRX_Incidencias', 'folio', f); }).filter(function (r) { return r && isOpen_(r); });
    if (!incs.length) return skip('Los hallazgos ya no están abiertos.');
    var rc = contacts_('concesionario', a.planta_id);
    if (!rc.length) {
      updateQuiet_('SYS_Notificaciones', n.notificacion_id, { error: 'Falta el correo del concesionario de esa planta en Configuración → Contactos.' });
      return 'pendiente';
    }
    var cc = contacts_('coordinador', a.planta_id).filter(function (x) { return rc.indexOf(x) < 0; });   // copia al coordinador (10 dic 2026)
    if (!mailCanSend_(rc.length + cc.length)) return 'sin_cuota';
    var tokens = withLock_(function () { return incs.map(function (r) { return issueToken_(r.folio); }); });
    var limite = Number(param_('plazo_respuesta_horas')) || 24;
    var items = incs.map(function (r, i) { var d = parseJson_(r.datos); return { folio: r.folio, texto: d.seccion + ': ' + d.punto, obs: r.descripcion, link: provLink_(tokens[i]) }; });
    var head = 'Auditoría mensual · Comedor ' + planta + ' · ' + fmtLocal_(a.iniciada || a.fecha).slice(0, 10);
    var intro = 'En la auditoría del comedor de ' + planta + ' hubo ' + items.length + (items.length === 1 ? ' punto que no cumplió' : ' puntos que no cumplieron') +
      '. Cada uno tiene su folio: por favor responde cada folio con la causa, la acción correctiva y la fecha compromiso en las próximas ' + limite + ' horas.';
    var foot = 'Cada enlace es solo para su folio. No los reenvíes fuera del equipo del comedor.';
    var text = head + '\n\n' + intro + '\n\n' + items.map(function (x) { return x.folio + ' · ' + x.texto + '\nObservación: ' + x.obs + '\nAbrir: ' + x.link; }).join('\n\n') + '\n\n' + foot;
    var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933;max-width:600px"><p style="color:#52667D;font-size:12px;margin:0 0 12px">' + escHtml_(head) + '</p>' +
      '<p style="margin:0 0 14px">' + escHtml_(intro) + '</p>' + items.map(function (x) {
        return '<div style="border:1px solid #D9E2EC;border-radius:8px;padding:12px 14px;margin:0 0 10px"><b>' + escHtml_(x.folio) + '</b><br>' + escHtml_(x.texto) +
          '<br><span style="color:#52667D">Observación: ' + escHtml_(x.obs) + '</span><br><a href="' + escHtml_(x.link) + '" style="display:inline-block;margin-top:8px;color:#087F8C;font-weight:bold">Abrir el folio</a></div>';
      }).join('') + '<p style="color:#52667D;font-size:12px">' + escHtml_(foot) + '</p></div>';
    var msgH = { to: rc.join(','), subject: 'FoodTrack · Hallazgos de la auditoría · ' + planta + ' (' + items.length + ')', body: text, htmlBody: html };
    if (cc.length) msgH.cc = cc.join(',');
    var r = audMail_(n, msgH, tokens);
    if (r === 'enviada') {
      withLock_(function () {
        incs.forEach(function (x) {
          if (!x.notificada) updateQuiet_('TRX_Incidencias', x.folio, { notificada: nowIso_() });
          history_(x.folio, 'sistema', 'aviso', 'nuevo', '', rc.concat(cc).join(', '));
        });
      });
    }
    return r;
  }
  return skip('Aviso desconocido.');
}

function audMail_(n, msg, tokens) {
  try {
    msg.modulo = 'auditoria'; msg.entidad_id = n.entidad_id; msg.plantilla = n.plantilla; msg.clave = n.notificacion_id;
    sendMail_(msg);
  } catch (e) {
    withLock_(function () {
      tokens.forEach(function (t) {
        var tk = findBy_('TRX_TokensAcceso', 'token_hash', hashToken_('prov|' + t));
        if (tk) updateQuiet_('TRX_TokensAcceso', tk.token_id, { revocado: 'SI' });
      });
    });
    var k = Number(n.intentos || 0) + 1;
    updateQuiet_('SYS_Notificaciones', n.notificacion_id, { intentos: k, error: String(e && e.message || e).slice(0, 300), estado: k >= NOTIF_MAX_INTENTOS ? NOTIF.ERR : NOTIF.PEN });
    return 'error';
  }
  updateQuiet_('SYS_Notificaciones', n.notificacion_id, { estado: NOTIF.ENV, enviada: nowIso_(), destinatarios: String(msg.to + (msg.cc ? ',' + msg.cc : '')).replace(/,/g, ', '), error: '', intentos: Number(n.intentos || 0) + 1 });
  return 'enviada';
}

/** Plantas sin auditoría programada este mes (para el resumen diario, a partir del día 5). */
function plantsWithoutAudit_() {
  var hoy = nowIso_().slice(0, 10);
  if (Number(hoy.slice(8, 10)) < 5) return [];
  var per = hoy.slice(0, 7);
  var have = {};
  all_('AUD_Programacion').forEach(function (a) { if (a.periodo === per && a.estado !== AUD.CAN && a.activo !== 'NO') have[a.planta_id] = 1; });
  return cachedAll_('CAT_Plantas').filter(function (p) { return p.activo !== 'NO' && !have[p.planta_id]; }).map(function (p) { return p.planta_id; });
}
