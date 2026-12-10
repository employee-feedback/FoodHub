/**
 * FoodHub — datos del reporte mensual (PDF desde el navegador y Excel generado en el navegador).
 * Un solo llamado trae la evaluación de cada planta y el detalle del mes: incidencias, hallazgos, auditorías y encuesta.
 * Respeta las plantas del usuario. Los comentarios de la encuesta son internos: este reporte no se envía al concesionario.
 */

var REP_TEXT = 500;

function apiRepMonth_(user, p) {
  var per = evaPeriod_(p.periodo);
  var plants = evaPlants_(user).filter(function (pl) { return !p.planta_id || pl.planta_id === p.planta_id; });
  if (!plants.length) throw new AppError('NOT_FOUND', 'No se encontró esa planta.', 404);
  var ids = plants.map(function (pl) { return pl.planta_id; });
  var D = evaData_(), stored = evaStored_(), names = userNames_();
  var inicio = per + '-01', fin = lastDay_(per);
  var inMonth = function (d) { return d >= inicio && d <= fin; };
  var tipos = {}, cats = {}, srvs = {};
  D.tipos.forEach(function (t) { tipos[t.tipo_id] = t.nombre; });
  cachedAll_('CAT_Categorias').forEach(function (c) { cats[c.categoria_id] = c.nombre; });
  cachedAll_('CAT_Servicios').forEach(function (s) { srvs[s.servicio_id] = s.servicio + ' ' + s.inicio; });
  srvs[ENC_FUERA] = 'Fuera de horario';
  var cut = function (v) { return String(v || '').slice(0, REP_TEXT); };

  var evals = plants.map(function (pl) { return evaGet_(pl.planta_id, per, D, stored); }).filter(Boolean);
  var monthInc = D.inc.filter(function (r) { return ids.indexOf(r.planta_id) >= 0 && inMonth(incDay_(r)); })
    .sort(function (a, b) { return incDay_(a) < incDay_(b) ? -1 : 1; });

  var incidencias = monthInc.filter(function (r) { return r.tipo_id !== HALLAZGO.tipo_id; }).map(function (r) {
    return { folio: r.folio, planta_id: r.planta_id, dia: incDay_(r), detectada: r.detectada, servicio: srvs[r.servicio_id] || '', categoria: cats[r.categoria_id] || r.categoria_id,
      tipo: tipos[r.tipo_id] || r.tipo_id, tipo_id: r.tipo_id, critica: r.critica === 'SI', estado: r.estado, comensales: Number(r.comensales_afectados) || 0,
      descripcion: cut(r.descripcion), fecha_compromiso: r.fecha_compromiso, primera_respuesta: r.primera_respuesta, cerrada: r.cerrada, reporta: names[r.reporta_usuario_id] || '' };
  });
  var hallazgos = monthInc.filter(function (r) { return r.tipo_id === HALLAZGO.tipo_id; }).map(function (r) {
    var d = parseJson_(r.datos);
    return { folio: r.folio, planta_id: r.planta_id, dia: incDay_(r), seccion: d.seccion || '', punto: d.punto || '', observacion: cut(r.descripcion),
      estado: r.estado, fecha_compromiso: r.fecha_compromiso, cerrada: r.cerrada };
  });
  var auditorias = D.aud.filter(function (a) { return ids.indexOf(a.planta_id) >= 0 && a.periodo === per; }).map(function (a) {
    var res = parseJson_(a.resultado);
    return { planta_id: a.planta_id, fecha: a.fecha, estado: a.estado, evaluador: names[String(a.responsable_enfermeria).toLowerCase()] || a.responsable_enfermeria,
      acompana: a.contacto_proveedor, total: res.total ? res.total.pct : null, hallazgos: Number(a.hallazgos) || 0, motivo_cancelacion: a.motivo_cancelacion };
  });
  var encuesta = D.enc.filter(function (r) { return ids.indexOf(r.planta_id) >= 0 && inMonth(encDay_(r)); })
    .sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }).map(function (r) {
      return { fecha: r.fecha, planta_id: r.planta_id, calificacion: Number(r.calificacion), etiqueta: r.etiqueta, motivos: r.motivos, comentario: cut(r.comentario), servicio: srvs[r.servicio_id] || '' };
    });

  logEvent_(user.correo, 'reporte.generar', 'reporte', per, null, { plantas: ids });
  return {
    periodo: per, generado: nowIso_(), generado_por: user.nombre || user.correo, plantas: ids, umbrales: EVA_UMBRALES,
    evaluaciones: evals, todas: evals.length > 1 ? evaAll_(evals, D, per, plants) : null,
    incidencias: incidencias, hallazgos: hallazgos, auditorias: auditorias, encuesta: encuesta
  };
}
