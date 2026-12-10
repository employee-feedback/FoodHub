/**
 * FoodHub — evaluación mensual automática del concesionario (aprobada por Cristian el 9 dic 2026).
 *
 * - Pesos y umbrales del Excel original: 25/20/20/15/10/10 y 90/80/70.
 * - Cada grupo = promedio de sus indicadores con dato. Global = Σ peso × grupo ÷ Σ pesos de grupos con dato.
 * - Incidencias: 100 × (días de operación − servicios afectados) ÷ días de operación, mínimo 0 (decidido 10 dic 2026).
 *   Servicio afectado = día + comida (desayuno, comida, cena…); el mismo servicio reportado varias veces cuenta una.
 *   Se divide entre días, no entre todos los servicios, para no inflar el resultado. Cada planta se evalúa por separado.
 *   Cuentan todas las incidencias válidas (abiertas o cerradas); las canceladas y los hallazgos de auditoría no.
 * - Días de operación: lunes a viernes; sábado y domingo solo si ese día hubo incidencia o respuestas de la encuesta de esa planta.
 * - Auditoría: % Cumple ÷ (Cumple + No cumple) de su sección. Sin auditoría finalizada = sin dato (ni 0 ni 100).
 * - Encuesta: % de respuestas 4 y 5; calidad = % de respuestas sin queja de sabor, porción o temperatura (calificación 1–3).
 * - Tope: si hubo comensales sin comida (TIP-01) o malestar/intoxicación (TIP-10), plan de acción obligatorio y como máximo "Satisfactorio".
 * - Cumplir compromisos no suma: solo se muestra como dato informativo.
 * - El mes se congela solo el día 5 del mes siguiente. Reabrir y volver a cerrar: solo el administrador, con motivo.
 */

var EVA_UMBRALES = [['Excelente', 90], ['Satisfactorio', 80], ['Requiere mejora', 70], ['Crítico', 0]];
var EVA_DIA_CIERRE = 5;
var EVA_CRITICOS = ['TIP-01', 'TIP-10'];
var EVA_GRUPOS = [
  { id: 'SRV', nombre: 'Servicio y menú', peso: 25, ind: [
    { id: 'D-01', nombre: 'Días sin comensales sin comida', tipos: ['TIP-01'] },
    { id: 'D-02', nombre: 'Días sin retraso ni cierre anticipado', tipos: ['TIP-02', 'TIP-03'] },
    { id: 'D-03', nombre: 'Días sin cambio de menú', tipos: ['TIP-04'] },
    { id: 'A-06', seccion: 'SEC-06' }] },
  { id: 'ABA', nombre: 'Abastecimiento y plantilla', peso: 20, ind: [
    { id: 'D-04', nombre: 'Días sin faltante de insumo', tipos: ['TIP-05'] },
    { id: 'D-05', nombre: 'Días sin personal incompleto', tipos: ['TIP-07'] },
    { id: 'A-04', seccion: 'SEC-04' }] },
  { id: 'INO', nombre: 'Inocuidad e higiene', peso: 20, ind: [
    { id: 'D-06', nombre: 'Días sin incidencia de higiene, plaga, malestar o cuerpo extraño', tipos: ['TIP-08', 'TIP-09', 'TIP-10', 'TIP-11'] },
    { id: 'A-02', seccion: 'SEC-02' }, { id: 'A-03', seccion: 'SEC-03' }, { id: 'A-05', seccion: 'SEC-05' }, { id: 'A-08', seccion: 'SEC-08' }] },
  { id: 'SAT', nombre: 'Satisfacción del comensal', peso: 15, ind: [
    { id: 'E-01', nombre: 'Encuesta: respuestas con 4 o 5', encuesta: 'positiva' }] },
  { id: 'CAL', nombre: 'Calidad y nutrición', peso: 10, ind: [
    { id: 'E-02', nombre: 'Encuesta: respuestas sin queja de sabor, porción o temperatura', encuesta: 'calidad' },
    { id: 'D-07', nombre: 'Días sin queja de calidad del alimento', tipos: ['TIP-06'] }] },
  { id: 'INS', nombre: 'Instalaciones y equipo', peso: 10, ind: [
    { id: 'D-08', nombre: 'Días sin falla de equipo, limpieza del comedor o condición insegura', tipos: ['TIP-12', 'TIP-13', 'TIP-14'] },
    { id: 'A-01', seccion: 'SEC-01' }, { id: 'A-07', seccion: 'SEC-07' }] }
];

function round1_(x) { return x === null || x === undefined ? null : Math.round(x * 10) / 10; }
function lastDay_(periodo) { var p = periodo.split('-').map(Number); return addDays_(periodo + '-01', new Date(Date.UTC(p[0], p[1], 0)).getUTCDate() - 1); }
function prevPeriod_(periodo) { return addDays_(periodo + '-01', -1).slice(0, 7); }
function nextPeriod_(periodo) { return addDays_(lastDay_(periodo), 1).slice(0, 7); }
/** Comida del folio (desayuno, comida, cena…): los turnos de la misma comida cuentan como un solo servicio afectado. */
function evaMeal_(r, D) { return (D.comidas && D.comidas[r.servicio_id]) || r.servicio_id || 'sin servicio'; }
function evaClass_(pct) { if (pct === null) return ''; for (var i = 0; i < EVA_UMBRALES.length; i++) if (pct >= EVA_UMBRALES[i][1]) return EVA_UMBRALES[i][0]; return 'Crítico'; }
function evaId_(plantaId, periodo) { return 'EVA-' + plantaId + '-' + periodo; }

/** Carga una sola vez todo lo que usa el cálculo. */
function evaData_() {
  var comp = {};
  all_('TRX_Compromisos').forEach(function (c) {
    if (!comp[c.folio] || Number(c.numero) < Number(comp[c.folio].numero)) comp[c.folio] = c;
  });
  return {
    inc: all_('TRX_Incidencias').filter(function (r) { return r.activo !== 'NO' && r.estado !== INC.CAN; }),
    enc: all_('ENC_Respuestas').filter(function (r) { return r.activo !== 'NO' && r.en_origen !== 'NO'; }),
    aud: all_('AUD_Programacion').filter(function (a) { return a.activo !== 'NO'; }),
    compOriginal: comp,
    secciones: cachedAll_('AUD_Secciones'),
    comidas: (function () { var m = {}; cachedAll_('CAT_Servicios').forEach(function (x) { m[x.servicio_id] = String(x.servicio || '').toLowerCase(); }); return m; })(),
    tipos: cachedAll_('CAT_TiposIncidencia'),
    hoy: nowIso_().slice(0, 10)
  };
}

function incDay_(r) { return String(r.dia_operativo || r.detectada || '').slice(0, 10); }
function encDay_(r) { return String(r.dia_operativo || r.fecha || '').slice(0, 10); }

/** Calcula la evaluación de una planta en un mes. Devuelve null si el mes todavía no empieza. */
function evaCompute_(plantaId, periodo, D) {
  var inicio = periodo + '-01', fin = lastDay_(periodo);
  if (inicio > D.hoy) return null;
  var hasta = fin < D.hoy ? fin : D.hoy;
  var inRange = function (d) { return d >= inicio && d <= hasta; };
  var finding = function (r) { return r.tipo_id === HALLAZGO.tipo_id; };

  var incs = D.inc.filter(function (r) { return r.planta_id === plantaId && !finding(r) && inRange(incDay_(r)); });
  var encs = D.enc.filter(function (r) { return r.planta_id === plantaId && inRange(encDay_(r)); });

  // días de operación
  var extra = {};
  incs.forEach(function (r) { extra[incDay_(r)] = 1; });
  encs.forEach(function (r) { extra[encDay_(r)] = 1; });
  var dias = [], finde = 0;
  for (var d = inicio; d <= hasta; d = addDays_(d, 1)) {
    var w = dow_(d);
    if (w >= 1 && w <= 5) dias.push(d);
    else if (extra[d]) { dias.push(d); finde++; }
  }
  var nd = dias.length;

  // auditoría del mes
  var aud = D.aud.filter(function (a) { return a.planta_id === plantaId && a.periodo === periodo && a.estado !== AUD.CAN; })[0];
  var audRes = aud && aud.estado === AUD.FIN ? parseJson_(aud.resultado) : null;
  var audSec = {};
  ((audRes && audRes.secciones) || []).forEach(function (s) { audSec[s.seccion_id] = s; });
  var audEstado = audRes ? 'Finalizada' : (aud ? (hasta < fin ? 'Pendiente' : 'No se finalizó') : (hasta < fin ? 'Sin programar' : 'Sin auditoría'));
  var secName = function (id) { var s = D.secciones.filter(function (x) { return x.seccion_id === id; })[0]; return s ? s.nombre : id; };

  // encuesta
  var nEnc = encs.length;
  var pos = encs.filter(function (r) { return Number(r.calificacion) >= 4; }).length;
  var quejas = encs.filter(function (r) {
    if (Number(r.calificacion) > 3) return false;
    var m = encNorm_(r.motivos);
    return ENC_QUEJA_CALIDAD.some(function (k) { return m.indexOf(k) >= 0; });
  }).length;

  var grupos = EVA_GRUPOS.map(function (g) {
    var inds = g.ind.map(function (ind) {
      if (ind.tipos) {
        var rows = incs.filter(function (r) { return ind.tipos.indexOf(r.tipo_id) >= 0; });
        // Cada servicio afectado (día + comida) resta una vez; el mismo servicio reportado varias veces cuenta una.
        var con = {}, dset = {};
        rows.forEach(function (r) { con[incDay_(r) + '|' + evaMeal_(r, D)] = 1; dset[incDay_(r)] = 1; });
        var k = Object.keys(con).length, kd = Object.keys(dset).length;
        return { id: ind.id, fuente: 'incidencias', nombre: ind.nombre, valor: nd ? round1_(Math.max(0, nd - k) / nd * 100) : null,
          detalle: !nd ? 'Sin días de operación' : !k ? nd + ' días de operación sin incidencia' :
            k + (k === 1 ? ' servicio afectado' : ' servicios afectados') + ' en ' + kd + (kd === 1 ? ' día' : ' días') + ', de ' + nd + ' días de operación',
          servicios_con: k,
          folios: rows.slice(0, 30).map(function (r) { return { folio: r.folio, dia: incDay_(r), tipo_id: r.tipo_id, estado: r.estado }; }), dias_con: kd, incidencias: rows.length };
      }
      if (ind.seccion) {
        var s = audSec[ind.seccion];
        var v = s && s.pct !== null && s.pct !== undefined ? Number(s.pct) : null;
        return { id: ind.id, fuente: 'auditoria', nombre: 'Auditoría: ' + secName(ind.seccion), valor: v, seccion_id: ind.seccion,
          detalle: !audRes ? 'Sin dato: auditoría ' + audEstado.toLowerCase() : (v === null ? 'No aplica este mes' : s.cumple + ' cumple, ' + s.no_cumple + ' no cumple') };
      }
      var val = !nEnc ? null : ind.encuesta === 'positiva' ? round1_(pos / nEnc * 100) : round1_((nEnc - quejas) / nEnc * 100);
      return { id: ind.id, fuente: 'encuesta', nombre: ind.nombre, valor: val,
        detalle: !nEnc ? 'Sin respuestas este mes' : ind.encuesta === 'positiva' ? pos + ' de ' + nEnc + ' respuestas con 4 o 5' : quejas + ' de ' + nEnc + ' respuestas con queja' };
    });
    var vals = inds.filter(function (i) { return i.valor !== null; }).map(function (i) { return i.valor; });
    return { id: g.id, nombre: g.nombre, peso: g.peso, pct: vals.length ? round1_(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : null, indicadores: inds };
  });

  var conDato = grupos.filter(function (g) { return g.pct !== null; });
  var sw = conDato.reduce(function (a, g) { return a + g.peso; }, 0);
  var global = sw ? round1_(conDato.reduce(function (a, g) { return a + g.peso * g.pct; }, 0) / sw) : null;
  var criticas = incs.filter(function (r) { return EVA_CRITICOS.indexOf(r.tipo_id) >= 0; });
  var clasif = evaClass_(global), tope = false;
  if (criticas.length && clasif === 'Excelente') { clasif = 'Satisfactorio'; tope = true; }

  // informativos (no suman a la calificación)
  var mes = D.inc.filter(function (r) { return r.planta_id === plantaId && inRange(incDay_(r)); });
  var conComp = mes.filter(function (r) { return D.compOriginal[r.folio]; });
  var aTiempo = conComp.filter(function (r) { return r.cerrada && String(r.cerrada).slice(0, 10) <= String(D.compOriginal[r.folio].fecha_compromiso).slice(0, 10); }).length;
  var vencidos = conComp.filter(function (r) { return isOpen_(r) && r.fecha_compromiso && String(r.fecha_compromiso).slice(0, 10) < D.hoy; }).length;
  var resp = mes.filter(function (r) { return r.notificada && r.primera_respuesta; }).map(function (r) { return (Date.parse(r.primera_respuesta) - Date.parse(r.notificada)) / 3600e3; })
    .filter(function (h) { return h >= 0; });

  return {
    planta_id: plantaId, periodo: periodo, desde: inicio, hasta: hasta, mes_completo: hasta === fin,
    global: global, clasificacion: clasif, tope_critico: tope, plan_accion: criticas.length > 0,
    criticas: criticas.map(function (r) { return { folio: r.folio, tipo_id: r.tipo_id, dia: incDay_(r) }; }),
    dias_operacion: nd, dias_fin_semana: finde, grupos: grupos,
    faltan: [audRes ? '' : 'auditoría', nEnc ? '' : 'encuesta'].filter(String),
    auditoria: { estado: audEstado, programacion_id: aud ? aud.programacion_id : '', total: audRes && audRes.total ? audRes.total.pct : null },
    encuesta: evaSurvey_(encs, nEnc, pos, quejas),
    informativo: {
      incidencias: incs.length, hallazgos: mes.filter(finding).length,
      comensales_afectados: incs.reduce(function (a, r) { return a + (Number(r.comensales_afectados) || 0); }, 0),
      quejas_comensal: incs.filter(function (r) { return r.tipo_id === 'TIP-15'; }).length,
      otros: incs.filter(function (r) { return r.tipo_id === 'TIP-16'; }).length,
      compromisos: conComp.length, compromisos_a_tiempo: aTiempo, compromisos_vencidos: vencidos,
      horas_primera_respuesta: resp.length ? round1_(resp.reduce(function (a, b) { return a + b; }, 0) / resp.length) : null
    },
    calculada_en: nowIso_()
  };
}

var EVA_COMENTARIOS = 20;

/** Resumen de la encuesta del mes: motivos más mencionados y comentarios recientes (a mejorar y positivos). */
function evaSurvey_(encs, nEnc, pos, quejas) {
  var motivos = {};
  encs.forEach(function (r) {
    String(r.motivos || '').split(',').map(function (x) { return x.trim(); }).filter(String).forEach(function (m) {
      var k = m.charAt(0).toUpperCase() + m.slice(1);
      motivos[k] = motivos[k] || { motivo: k, total: 0, en_bajas: 0 };
      motivos[k].total++;
      if (Number(r.calificacion) <= 3) motivos[k].en_bajas++;
    });
  });
  var com = encs.filter(function (r) { return String(r.comentario || '').trim(); }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
  var pick = function (f) {
    return com.filter(f).slice(0, EVA_COMENTARIOS).map(function (r) {
      return { fecha: r.fecha, calificacion: Number(r.calificacion), servicio_id: r.servicio_id, planta_id: r.planta_id, motivos: r.motivos, comentario: String(r.comentario).slice(0, 280) };
    });
  };
  return {
    respuestas: nEnc, positivas: pos, quejas_calidad: quejas, con_comentario: com.length,
    promedio: nEnc ? round1_(encs.reduce(function (a, r) { return a + Number(r.calificacion); }, 0) / nEnc) : null,
    motivos: Object.keys(motivos).map(function (k) { return motivos[k]; }).sort(function (a, b) { return b.total - a.total; }),
    comentarios_mejorar: pick(function (r) { return Number(r.calificacion) <= 3; }),
    comentarios_positivos: pick(function (r) { return Number(r.calificacion) >= 4; })
  };
}

/** Vista "Todas las plantas": promedio simple de las plantas con dato, por grupo y global; encuesta combinada. */
function evaAll_(rows, D, periodo, plants) {
  var avg = function (vals) { vals = vals.filter(function (v) { return v !== null && v !== undefined; }); return vals.length ? round1_(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : null; };
  var inicio = periodo + '-01', fin = lastDay_(periodo), hasta = fin < D.hoy ? fin : D.hoy;
  var ids = plants.map(function (p) { return p.planta_id; });
  var encs = D.enc.filter(function (r) { var d = encDay_(r); return ids.indexOf(r.planta_id) >= 0 && d >= inicio && d <= hasta; });
  var pos = encs.filter(function (r) { return Number(r.calificacion) >= 4; }).length;
  var g = avg(rows.map(function (r) { return r.global; }));
  return {
    global: g, clasificacion: evaClass_(g), plantas_con_dato: rows.filter(function (r) { return r.global !== null; }).length,
    plan_accion: rows.filter(function (r) { return r.plan_accion; }).length,
    grupos: EVA_GRUPOS.map(function (gr) {
      return { id: gr.id, nombre: gr.nombre, peso: gr.peso, pct: avg(rows.map(function (r) { return (r.grupos.filter(function (x) { return x.id === gr.id; })[0] || {}).pct; })) };
    }),
    encuesta: evaSurvey_(encs, encs.length, pos, 0)
  };
}

/** Evaluación de un mes: la congelada si existe; si no, calculada al momento (preliminar). */
function evaGet_(plantaId, periodo, D, stored) {
  var row = stored[evaId_(plantaId, periodo)];
  if (row && row.estado === 'Cerrada') {
    var r = parseJson_(row.resultado);
    r.estado = 'Cerrada'; r.cerrada_en = row.cerrada_en; r.cerrada_por = row.cerrada_por;
    return r;
  }
  var c = evaCompute_(plantaId, periodo, D);
  if (!c) return null;
  c.estado = row && row.estado === 'Reabierta' ? 'Reabierta' : 'Preliminar';
  if (row && row.estado === 'Reabierta') { c.reabierta_en = row.reabierta_en; c.motivo_reapertura = row.motivo_reapertura; }
  return c;
}

function evaStored_() {
  var m = {};
  all_('EVA_Mensual').forEach(function (r) { if (r.activo !== 'NO') m[r.evaluacion_id] = r; });
  return m;
}

function evaPlants_(user) {
  return cachedAll_('CAT_Plantas').filter(function (p) { return p.activo !== 'NO' && canSeePlant_(user, p.planta_id); });
}

function evaSummary_(r) {
  return { planta_id: r.planta_id, periodo: r.periodo, estado: r.estado, global: r.global, clasificacion: r.clasificacion, plan_accion: r.plan_accion,
    tope_critico: r.tope_critico, faltan: r.faltan || [], auditoria: r.auditoria.estado, encuesta: r.encuesta.respuestas, dias_operacion: r.dias_operacion, mes_completo: r.mes_completo,
    grupos: r.grupos.map(function (g) { return { id: g.id, nombre: g.nombre, peso: g.peso, pct: g.pct }; }) };
}

function evaPeriod_(p) {
  var cur = curPeriod_();
  var per = /^\d{4}-\d{2}$/.test(String(p || '')) ? String(p) : cur;
  if (per > cur) throw new AppError('VALIDATION', 'Ese mes todavía no empieza.');
  return per;
}

// ---------------- congelar ----------------

function evaFreeze_(plantaId, periodo, D, actor) {
  var r = evaCompute_(plantaId, periodo, D);
  if (!r) return null;
  var id = evaId_(plantaId, periodo), now = nowIso_();
  var row = { planta_id: plantaId, periodo: periodo, estado: 'Cerrada', global: r.global === null ? '' : r.global, clasificacion: r.clasificacion,
    plan_accion: r.plan_accion ? 'SI' : 'NO', resultado: JSON.stringify(r), calculada_en: r.calculada_en, cerrada_en: now, cerrada_por: actor };
  if (findBy_('EVA_Mensual', 'evaluacion_id', id)) update_('EVA_Mensual', id, row, actor);
  else { row.evaluacion_id = id; insert_('EVA_Mensual', row, actor); }
  return r;
}

/** Congela el mes anterior a partir del día 5. Lo llama la cola de correos (cada 15 min); trabaja una vez al día. */
function evaAutoClose_() {
  var hoy = nowIso_().slice(0, 10);
  if (Number(hoy.slice(8, 10)) < EVA_DIA_CIERRE || prop_('EVA_CIERRE_REVISADO') === hoy) return 0;
  var per = prevPeriod_(hoy.slice(0, 7));
  var stored = evaStored_(), D = null, n = 0;
  withLock_(function () {
    cachedAll_('CAT_Plantas').forEach(function (p) {
      if (p.activo === 'NO' || stored[evaId_(p.planta_id, per)]) return;      // ya cerrada o reabierta a propósito
      D = D || evaData_();
      if (evaFreeze_(p.planta_id, per, D, 'sistema')) n++;
    });
  });
  setProp_('EVA_CIERRE_REVISADO', hoy);
  return n;
}

// ---------------- API ----------------

function apiEvaList_(user, p) {
  var per = evaPeriod_(p.periodo);
  var D = evaData_(), stored = evaStored_();
  var plants = evaPlants_(user);
  var full = plants.map(function (pl) { return evaGet_(pl.planta_id, per, D, stored); }).filter(Boolean);
  return { periodo: per, actual: curPeriod_(), cierre_dia: EVA_DIA_CIERRE, umbrales: EVA_UMBRALES, rows: full.map(evaSummary_),
    todas: full.length ? evaAll_(full, D, per, plants) : null,
    encuesta_ultima: prop_('ENC_ULTIMA_OK') || '' };
}

function apiEvaGet_(user, p) {
  var per = evaPeriod_(p.periodo);
  var plantaId = String(p.planta_id || '');
  if (!catRow_('CAT_Plantas', 'planta_id', plantaId) || !canSeePlant_(user, plantaId)) throw new AppError('NOT_FOUND', 'No se encontró esa planta.', 404);
  var r = evaGet_(plantaId, per, evaData_(), evaStored_());
  if (!r) throw new AppError('NOT_FOUND', 'Ese mes todavía no empieza.', 404);
  var esAdm = user.rol === 'adm';
  r.puede = { cerrar: esAdm && per < curPeriod_() && r.estado !== 'Cerrada', reabrir: esAdm && r.estado === 'Cerrada' };
  r.umbrales = EVA_UMBRALES;
  r.encuesta_ultima = prop_('ENC_ULTIMA_OK') || '';
  return r;
}

/** Histórico por planta: meses desde el primer registro de FoodHub (incidencias o auditorías), promedios por semestre y año. */
function apiEvaHistory_(user, p) {
  var D = evaData_(), stored = evaStored_();
  var firsts = D.inc.map(incDay_).concat(D.aud.map(function (a) { return a.periodo + '-01'; })).filter(Boolean).sort();
  var cur = curPeriod_();
  var desde = firsts.length ? firsts[0].slice(0, 7) : cur;
  var meses = [];
  for (var m = desde; m <= cur && meses.length < 36; m = nextPeriod_(m)) meses.push(m);
  var plants = evaPlants_(user);
  var rows = plants.map(function (pl) {
    var porMes = meses.map(function (m) {
      var r = evaGet_(pl.planta_id, m, D, stored);
      return r ? { periodo: m, global: r.global, clasificacion: r.clasificacion, estado: r.estado, plan_accion: r.plan_accion } : null;
    }).filter(Boolean);
    var avg = function (list) {
      var v = list.filter(function (x) { return x.estado === 'Cerrada' && x.global !== null; }).map(function (x) { return x.global; });
      return v.length ? { pct: round1_(v.reduce(function (a, b) { return a + b; }, 0) / v.length), meses: v.length, clasificacion: evaClass_(round1_(v.reduce(function (a, b) { return a + b; }, 0) / v.length)) } : null;
    };
    var anios = {};
    porMes.forEach(function (x) { anios[x.periodo.slice(0, 4)] = 1; });
    var resumen = Object.keys(anios).sort().map(function (a) {
      var del = porMes.filter(function (x) { return x.periodo.slice(0, 4) === a; });
      return { anio: a, s1: avg(del.filter(function (x) { return x.periodo.slice(5) <= '06'; })), s2: avg(del.filter(function (x) { return x.periodo.slice(5) > '06'; })), anual: avg(del) };
    });
    return { planta_id: pl.planta_id, meses: porMes, resumen: resumen };
  });
  return { meses: meses, rows: rows };
}

function apiEvaAction_(user, p) {
  if (user.rol !== 'adm') throw new AppError('FORBIDDEN', 'Solo el administrador puede cerrar o reabrir una evaluación.', 403);
  var per = evaPeriod_(p.periodo);
  var plantaId = String(p.planta_id || '');
  if (!catRow_('CAT_Plantas', 'planta_id', plantaId)) throw new AppError('NOT_FOUND', 'No se encontró esa planta.', 404);
  var id = evaId_(plantaId, per), texto = cleanText_(p.texto, 500);
  var row = findBy_('EVA_Mensual', 'evaluacion_id', id);
  if (p.accion === 'reabrir') {
    if (!row || row.estado !== 'Cerrada') throw new AppError('VALIDATION', 'Esa evaluación no está cerrada.');
    if (!texto) throw new AppError('VALIDATION', 'Escribe el motivo para reabrir.');
    update_('EVA_Mensual', id, { estado: 'Reabierta', reabierta_en: nowIso_(), reabierta_por: user.correo, motivo_reapertura: texto }, user.correo);
    logEvent_(user.correo, 'evaluacion.reabrir', 'evaluacion', id, { estado: 'Cerrada', global: row.global }, { estado: 'Reabierta', motivo: texto });
    return { estado: 'Reabierta' };
  }
  if (p.accion === 'cerrar') {
    if (per >= curPeriod_()) throw new AppError('VALIDATION', 'El mes todavía no termina.');
    if (row && row.estado === 'Cerrada') throw new AppError('VALIDATION', 'Esa evaluación ya está cerrada.');
    var r = evaFreeze_(plantaId, per, evaData_(), user.correo);
    logEvent_(user.correo, 'evaluacion.cerrar', 'evaluacion', id, row ? { estado: row.estado } : null, { estado: 'Cerrada', global: r.global, clasificacion: r.clasificacion });
    return { estado: 'Cerrada', global: r.global };
  }
  throw new AppError('BAD_REQUEST', 'Acción desconocida.');
}
