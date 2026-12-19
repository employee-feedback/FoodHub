/*
 * Pruebas locales del backend de FoodHub con simulaciones en memoria de los servicios de Google.
 * No sustituyen la prueba real en Apps Script, pero verifican la lógica: sesiones, permisos,
 * idempotencia, control de versión y protección contra fórmulas.
 *
 * Uso: node tools/test/harness.js
 */
const crypto = require('crypto');
const sim = require('./gas-sim');
const { ctx, vm, books, props, cache, mails, mailQuota, codeFor } = sim;
const advance = sim.advance;
// ---------- utilidades de prueba ----------
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FALLA ' + name + (extra ? ' → ' + JSON.stringify(extra) : '')); }
}
function call(action, payload, session, requestId) {
  return JSON.parse(sim.post({ action, payload, session, requestId }));
}
const rid = () => crypto.randomUUID();
/** Pide el código, lo toma del correo y entra. */
function login(email, recordar) {
  call('auth.requestCode', { correo: email });
  return call('auth.verifyCode', { correo: email, codigo: codeFor(email), recordar });
}


// ---------- pruebas ----------
console.log('Instalación');
props.ADMIN_EMAIL = 'admin@ejemplo.com';
const rep = vm.runInContext('setup()', ctx);
check('setup crea la base y el administrador', rep.some(l => l.includes('Administrador creado')), rep);
const rep2 = vm.runInContext('setup()', ctx);
check('setup es repetible y no duplica catálogos', !rep2.some(l => l.includes('Catálogo cargado')) && !rep2.some(l => l.includes('Administrador creado')));
const main = books[props.DB_ID];
check('catálogo de servicios cargado (41)', main.getSheetByName('CAT_Servicios').getLastRow() - 1 === 41);
check('PEPPER generado', (props.PEPPER || '').length > 40);

console.log('Inicio de sesión');
check('health responde sin sesión', call('sys.health').ok === true);
let r = call('auth.requestCode', { correo: 'desconocido@ejemplo.com' });
check('correo no dado de alta: misma respuesta y no se envía correo', r.ok && /Si tu correo/.test(r.data.mensaje) && mails.length === 0, r);
r = call('auth.requestCode', { correo: 'no-es-correo' });
check('valida el formato del correo', !r.ok && r.error.code === 'VALIDACION');
r = call('auth.requestCode', { correo: 'ADMIN@ejemplo.com' });
check('envía el código al correo dado de alta', r.ok && mails.length === 1 && mails[0].to === 'admin@ejemplo.com' && /^\d{6}$/.test(codeFor('admin@ejemplo.com')));
const good = codeFor('admin@ejemplo.com');
const bad = good === '000000' ? '111111' : '000000';
r = call('auth.verifyCode', { correo: 'admin@ejemplo.com', codigo: bad });
check('código incorrecto dice cuántos intentos quedan', !r.ok && /quedan 4 intentos/.test(r.error.message), r);
check('el código no se guarda en texto en la caché', !JSON.stringify(cache).includes(good));
r = call('auth.verifyCode', { correo: 'Admin@Ejemplo.com', codigo: good, recordar: true });
check('administrador entra con el código (sin importar mayúsculas)', r.ok && r.data.me.rol === 'adm', r);
const reuse = call('auth.verifyCode', { correo: 'admin@ejemplo.com', codigo: good });
check('el código solo sirve una vez', !reuse.ok && /venció o ya se usó/.test(reuse.error.message));
const adm = r.data.session;
check('token de sesión largo (≥ 43 caracteres)', adm.length >= 43);
const sesSheet = main.getSheetByName('SYS_Sesiones').data;
check('la hoja guarda el hash, nunca el token', !JSON.stringify(sesSheet).includes(adm));
r = call('auth.me', {}, adm);
check('auth.me devuelve todas las pantallas al admin', r.ok && r.data.pantallas.length === 8, r);
r = call('auth.me', {}, 'token-falso');
check('sesión falsa rechazada', !r.ok && r.error.code === 'AUTH');

console.log('Usuarios y permisos');
r = call('admin.users.save', { correo: 'enf.juv@ejemplo.com', nombre: 'Enfermería Juventud', rol: 'enf', plantas: 'PLT-JUV,PLT-BAR' }, adm, rid());
check('admin crea usuario de Enfermería', r.ok, r);
const enfId = r.data.usuario_id;
const reqId = rid();
const a1 = call('admin.users.save', { correo: 'ser@ejemplo.com', rol: 'ser', plantas: '*' }, adm, reqId);
const a2 = call('admin.users.save', { correo: 'ser@ejemplo.com', rol: 'ser', plantas: '*' }, adm, reqId);
check('mismo requestId no duplica (idempotencia)', a1.ok && a2.ok && a1.data.usuario_id === a2.data.usuario_id);
check('solo un registro del usuario de Servicios', main.getSheetByName('SYS_Usuarios').data.filter(x => x[1] === 'ser@ejemplo.com').length === 1);
r = call('admin.users.save', { correo: 'x@ejemplo.com', rol: 'enf', plantas: 'PLT-JUV' }, adm);
check('escritura sin requestId rechazada', !r.ok && r.error.code === 'BAD_REQUEST');
r = call('admin.users.save', { correo: 'x@ejemplo.com', rol: 'enf', plantas: 'PLT-XXX' }, adm, rid());
check('planta inexistente rechazada', !r.ok && r.error.code === 'VALIDATION');
r = call('admin.users.save', { correo: '=HYPERLINK("http://malo")@x.com', nombre: '=1+1', rol: 'enf', plantas: 'PLT-JUV' }, adm, rid());
check('correo con fórmula rechazado por validación', !r.ok);
r = call('admin.users.save', { correo: 'f@ejemplo.com', nombre: '=IMPORTXML("x")', rol: 'enf', plantas: 'PLT-JUV' }, adm, rid());
const stored = main.getSheetByName('SYS_Usuarios').data.find(x => x[1] === 'f@ejemplo.com');
check('nombre con "=" se guarda como texto, no como fórmula', r.ok && stored[2] === '=IMPORTXML("x")' && main.getSheetByName('SYS_Usuarios').written.includes('\'=IMPORTXML("x")'), stored);

r = login('enf.juv@ejemplo.com', true);
const enf = r.data.session;
check('Enfermería ve solo sus plantas', r.ok && JSON.stringify(r.data.me.plantas) === '["PLT-JUV","PLT-BAR"]', r.data && r.data.me);
check('Enfermería no ve Configuración', !r.data.me.pantallas.includes('configuracion'));
r = call('admin.users.list', {}, enf);
check('Enfermería no puede listar usuarios', !r.ok && r.error.code === 'FORBIDDEN');
r = call('catalog.get', {}, enf);
check('catálogo filtrado por planta (solo JUV y BAR)', r.ok && r.data.servicios.every(s => ['PLT-JUV', 'PLT-BAR'].includes(s.planta_id)) && r.data.plantas.length === 2);
check('catálogo trae tipos de incidencia (16 + hallazgo de auditoría) y puntos de auditoría', r.data.tipos.length === 17 && r.data.tipos.some(t => t.tipo_id === 'TIP-AUD') && r.data.auditoriaPuntos.length === 30);

console.log('Control de versión');
const list = call('admin.users.list', {}, adm).data;
const u = list.find(x => x.usuario_id === enfId);
r = call('admin.users.save', Object.assign({}, u, { nombre: 'Cambio A' }), adm, rid());
check('primera edición con versión correcta', r.ok, r);
r = call('admin.users.save', Object.assign({}, u, { nombre: 'Cambio B' }), adm, rid());
check('segunda edición con versión vieja rechazada', !r.ok && r.error.code === 'CONFLICT');

console.log('Baja de usuario');
const u2 = call('admin.users.list', {}, adm).data.find(x => x.usuario_id === enfId);
r = call('admin.users.save', Object.assign({}, u2, { activo: 'NO' }), adm, rid());
check('admin desactiva usuario', r.ok, r);
r = call('auth.me', {}, enf);
check('la sesión del usuario desactivado deja de funcionar', !r.ok && r.error.code === 'AUTH');
const me = call('admin.users.list', {}, adm).data.find(x => x.correo === 'admin@ejemplo.com');
r = call('admin.users.save', Object.assign({}, me, { activo: 'NO' }), adm, rid());
check('el admin no puede desactivarse a sí mismo', !r.ok && r.error.code === 'VALIDATION');

console.log('Sesiones');
call('auth.requestCode', { correo: 'ser@ejemplo.com' });
let last;
for (let i = 0; i < 5; i++) last = call('auth.verifyCode', { correo: 'ser@ejemplo.com', codigo: codeFor('ser@ejemplo.com') === '999999' ? '888888' : '999999' });
check('5 intentos fallidos anulan el código', !last.ok && /Demasiados intentos/.test(last.error.message));
check('después de bloquearse, ni el código correcto sirve', !call('auth.verifyCode', { correo: 'ser@ejemplo.com', codigo: codeFor('ser@ejemplo.com') }).ok);
advance(3600e3);
call('auth.requestCode', { correo: 'ser@ejemplo.com' });
advance(11 * 60e3);
r = call('auth.verifyCode', { correo: 'ser@ejemplo.com', codigo: codeFor('ser@ejemplo.com') });
check('el código vence a los 10 minutos', !r.ok && /venció/.test(r.error.message));
for (let i = 0; i < 4; i++) call('auth.requestCode', { correo: 'ser@ejemplo.com' });
r = call('auth.requestCode', { correo: 'ser@ejemplo.com' });
check('máximo 5 códigos por hora por correo', !r.ok && r.error.code === 'LIMITE', r);
advance(3600e3);
const tab = login('ser@ejemplo.com', false).data.session;
advance(5 * 3600e3);
check('sin "Recordar": sigue activa a las 5 h', call('auth.me', {}, tab).ok);
advance(1.1 * 3600e3);
check('sin "Recordar": vence a las 6 h', !call('auth.me', {}, tab).ok);
const q = mailQuota.n; mailQuota.n = 0;
r = call('auth.requestCode', { correo: 'ser@ejemplo.com' });
check('sin cuota de correo avisa claro', !r.ok && r.error.code === 'CUOTA');
mailQuota.n = q;
const desk = login('ser@ejemplo.com', true).data.session;
advance(29 * 86400e3);
for (const k of Object.keys(cache)) delete cache[k];
check('Recordar equipo: sigue activa a los 29 días (aunque se vacíe la caché)', call('auth.me', {}, desk).ok);
advance(2 * 86400e3);
check('Recordar equipo: vence a los 30 días', !call('auth.me', {}, desk).ok);
const d2 = login('ser@ejemplo.com', true).data.session;
check('cerrar sesión', call('auth.logout', {}, d2).ok && !call('auth.me', {}, d2).ok);

console.log('Incidencias');
advance(3600e3);
const admS = login('admin@ejemplo.com', true).data.session;
const rep3 = vm.runInContext('setup()', ctx);
check('setup agrega columnas nuevas y crea la carpeta de evidencias una sola vez', !!props.EVID_FOLDER_ID && Object.keys(sim.folders).length === 1 && !vm.runInContext('setup()', ctx).some(l => /Carpeta/.test(l)), rep3);
check('carpeta de evidencias sin compartir', Object.values(sim.drive).every(f => !f.shared));
call('admin.users.save', { correo: 'enf2@ejemplo.com', nombre: 'Ana Enfermería', rol: 'enf', plantas: 'PLT-JUV,PLT-BAR' }, admS, rid());
call('admin.users.save', { correo: 'enf.can@ejemplo.com', nombre: 'Enfermería Cantera', rol: 'enf', plantas: 'PLT-CAN' }, admS, rid());
call('admin.users.save', { correo: 'ser2@ejemplo.com', nombre: 'Servicios', rol: 'ser', plantas: 'PLT-JUV,PLT-BAR,PLT-CAN,PLT-AME' }, admS, rid());
const enfJ = login('enf2@ejemplo.com', true).data.session;
const enfCan = login('enf.can@ejemplo.com', true).data.session;
const ser = login('ser2@ejemplo.com', true).data.session;
const nowL = () => vm.runInContext('nowIso_()', ctx).slice(0, 16);
const year = nowL().slice(0, 4);
r = call('catalog.get', {}, enfJ);
check('el catálogo trae los campos de los 16 tipos', r.ok && Object.keys(r.data.campos).length === 17 && r.data.campos['TIP-07'].some(f => f.k === 'presentes'));
const base = { planta_id: 'PLT-JUV', servicio_id: 'SRV-JUV-05', detectada: nowL(), descripcion: 'Faltó personal en la línea' };
const t7 = Object.assign({}, base, { tipo_id: 'TIP-07', datos: { turno_conc_id: 'TCO-JUV-1', puesto_id: 'PUE-AUX', presentes: 2, motivo_ausencia: 'Permiso', afecto_servicio: 'Sí' } });
const idA = rid();
const c1 = call('inc.create', t7, enfJ, idA);
check('Enfermería registra Personal incompleto y recibe folio', c1.ok && c1.data.folio === 'INC-JUV-' + year + '-0001', c1);
const c1b = call('inc.create', t7, enfJ, idA);
check('doble clic (mismo requestId) no duplica el folio', c1b.ok && c1b.data.folio === c1.data.folio && main.getSheetByName('TRX_Incidencias').data.length === 2);
const f1 = c1.data.folio;
r = call('inc.get', { folio: f1 }, enfJ);
check('requerido sale de la plantilla y faltantes se calculan (4 - 2 = 2)', r.ok && r.data.datos.requerido === 4 && r.data.datos.faltantes === 2, r.data && r.data.datos);
check('se abre un evento de afectación', r.data.eventos.length === 1 && r.data.eventos[0].faltantes === '2' && !r.data.eventos[0].fin);
check('Enfermería cierra y cancela (parámetro por omisión) pero no reclasifica', r.data.puede.cerrar && !r.data.puede.reclasificar && r.data.puede.cancelar && r.data.puede.afectacion);
const c2 = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-15', descripcion: 'Queja por el guisado frío', datos: { tema: 'Comida fría' } }), enfJ, rid());
const c3 = call('inc.create', Object.assign({}, base, { planta_id: 'PLT-BAR', servicio_id: 'SRV-BAR-03', tipo_id: 'TIP-16', descripcion: '=HYPERLINK("http://x")' }), enfJ, rid());
check('folios consecutivos por planta', c2.data.folio === 'INC-JUV-' + year + '-0002' && c3.data.folio === 'INC-BAR-' + year + '-0001', [c2, c3]);
check('texto con fórmula se guarda como texto', main.getSheetByName('TRX_Incidencias').written.includes('\'=HYPERLINK("http://x")'));
r = call('inc.create', Object.assign({}, base, { planta_id: 'PLT-CAN', servicio_id: 'SRV-CAN-02', tipo_id: 'TIP-16' }), enfJ, rid());
check('no registra en una planta que no tiene asignada', !r.ok && r.error.code === 'FORBIDDEN');
r = call('inc.create', Object.assign({}, base, { servicio_id: 'SRV-CAN-02', tipo_id: 'TIP-16' }), enfJ, rid());
check('el servicio debe ser de la planta', !r.ok && r.error.code === 'VALIDATION');
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-07', datos: { turno_conc_id: 'TCO-JUV-1', puesto_id: 'PUE-AUX', afecto_servicio: 'Sí' } }), enfJ, rid());
check('falta un campo obligatorio del tipo', !r.ok && /Personal presente/.test(r.error.message), r);
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-07', datos: { turno_conc_id: 'TCO-JUV-1', puesto_id: 'PUE-AUX', presentes: 4, motivo_ausencia: 'Vacante', afecto_servicio: 'No' } }), enfJ, rid());
check('sin faltantes no se registra Personal incompleto', !r.ok && /no hay faltantes/.test(r.error.message));
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-03', datos: { hora_real_cierre: '08:40' } }), enfJ, rid());
check('TIP-03 exige comensales', !r.ok && /no alcanzaron/.test(r.error.message));
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-01', comensales_afectados: 999, datos: { sin_comida: 12, porcion_reducida: 5 } }), enfJ, rid());
const f01 = r.data.folio;
const g01 = call('inc.get', { folio: f01 }, enfJ).data;
check('TIP-01: comensales = sin comida + porción reducida, y es crítica', g01.comensales_afectados === '17' && g01.critica === true, g01);
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-02', datos: { hora_real_inicio: '06:05' } }), enfJ, rid());
check('TIP-02: minutos de retraso calculados (05:40 → 06:05 = 25)', r.ok && call('inc.get', { folio: r.data.folio }, enfJ).data.datos.minutos_retraso === 25, r);
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-04', datos: { componente: 'Pizza' } }), enfJ, rid());
check('opción fuera de la lista rechazada', !r.ok && /elige una opción/.test(r.error.message));
r = call('inc.create', Object.assign({}, base, { detectada: '2099-01-01T10:00', tipo_id: 'TIP-16' }), enfJ, rid());
check('detección en el futuro rechazada', !r.ok);
r = call('inc.create', Object.assign({}, base, { servicio_id: 'SRV-JUV-03', detectada: '2026-11-21T02:30', tipo_id: 'TIP-16', descripcion: 'Cena de madrugada' }), enfJ, rid());
check('día operativo: cena del sábado 02:30 cuenta para el viernes', r.ok && main.getSheetByName('TRX_Incidencias').data.some(x => x[0] === r.data.folio && x.includes('2026-11-20')), r);
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-16' }), admS, rid());
check('administrador registra en cualquier planta', r.ok);

console.log('Seguimiento y permisos por planta');
r = call('inc.list', {}, ser);
check('Servicios ve los folios de sus plantas', r.ok && r.data.rows.some(x => x.folio === f1) && r.data.rows.some(x => x.folio === c3.data.folio));
r = call('inc.list', {}, enfCan);
check('alguien sin esa planta no los ve', r.ok && r.data.rows.length === 0);
r = call('inc.get', { folio: f1 }, enfCan);
check('ni con el folio directo', !r.ok && r.error.code === 'NOT_FOUND');
r = call('inc.list', { planta_id: 'PLT-BAR' }, ser);
check('filtro por planta', r.data.rows.length === 1 && r.data.rows[0].folio === c3.data.folio);
r = call('inc.list', { q: '0002' }, ser);
check('búsqueda por folio', r.data.rows.length >= 1 && r.data.rows.every(x => x.folio.includes('0002')));
r = call('inc.list', { tipo_id: 'TIP-07', categoria_id: 'CAT-PLA' }, ser);
check('filtro por categoría y tipo', r.data.rows.length === 1);

console.log('Acciones sobre el folio');
let v = call('inc.get', { folio: f1 }, enfJ).data.version;
advance(24 * 3600e3);
r = call('inc.action', { folio: f1, accion: 'afectacion', presentes: 3, texto: 'Llegó una persona más', version: v }, enfJ, rid());
check('al día siguiente se actualizan faltantes del mismo folio', r.ok, r);
let g = call('inc.get', { folio: f1 }, ser).data;
check('la línea de tiempo muestra ambos eventos (el primero cerrado)', g.eventos.length === 2 && !!g.eventos[0].fin && g.eventos[1].faltantes === '1' && !g.eventos[1].fin, g.eventos);
check('historial guarda antes y después', g.historial.some(h => h.accion === 'afectacion' && h.campo === 'faltantes' && h.antes === '2' && h.despues === '1'));
check('historial muestra el nombre de quien hizo el cambio', g.historial.some(h => h.actor === 'Ana Enfermería'));
r = call('inc.action', { folio: f1, accion: 'afectacion', presentes: 3, version: v }, enfJ, rid());
check('versión vieja: avisa que otra persona lo cambió', !r.ok && r.error.code === 'CONFLICT');
r = call('inc.action', { folio: c2.data.folio, accion: 'reclasificar', tipo_id: 'TIP-06', datos: { aspecto: 'Temperatura' }, texto: 'Es calidad', version: 1 }, enfJ, rid());
check('Enfermería no puede reclasificar', !r.ok && r.error.code === 'FORBIDDEN');
r = call('inc.action', { folio: c2.data.folio, accion: 'reclasificar', tipo_id: 'TIP-06', datos: { aspecto: 'Temperatura', platillo: 'Guisado' }, texto: 'Es calidad del alimento', version: 1 }, ser, rid());
g = call('inc.get', { folio: c2.data.folio }, ser).data;
check('Servicios reclasifica la queja y el historial guarda el tipo anterior', r.ok && g.tipo_id === 'TIP-06' && g.tipo_original === 'TIP-15' && g.historial.some(h => h.accion === 'reclasificar' && h.antes === 'TIP-15'), r);
r = call('inc.list', { tipo_id: 'TIP-15' }, ser);
check('la queja reclasificada ya no cuenta como queja', r.data.rows.length === 0);
r = call('admin.params.save', { clave: 'roles_validan', valor: 'ser' }, admS, rid());
check('el administrador cambia quién valida y cierra', r.ok && r.data.valor === 'ser', r);
r = call('inc.action', { folio: f1, accion: 'cerrar', texto: 'Plantilla completa', version: g.version }, enfJ, rid());
check('con roles_validan = ser, Enfermería ya no puede cerrar', !r.ok && r.error.code === 'FORBIDDEN');
r = call('admin.params.save', { clave: 'roles_validan', valor: 'enfermeria' }, admS, rid());
check('roles_validan solo acepta enf o ser', !r.ok);
call('admin.params.save', { clave: 'roles_validan', valor: 'enf,ser' }, admS, rid());
v = call('inc.get', { folio: f1 }, ser).data.version;
r = call('inc.action', { folio: f1, accion: 'cerrar', texto: '', version: v }, ser, rid());
check('cerrar exige nota', !r.ok && /nota de cierre/.test(r.error.message));
r = call('inc.action', { folio: f1, accion: 'cerrar', texto: 'Plantilla completa desde el lunes', version: v }, ser, rid());
g = call('inc.get', { folio: f1 }, ser).data;
check('Servicios cierra con nota; los eventos abiertos se cierran', r.ok && g.estado === 'Cerrada' && g.nota_cierre && g.eventos.every(e => e.fin), r);
r = call('inc.action', { folio: f1, accion: 'afectacion', presentes: 4, version: g.version }, enfJ, rid());
check('un folio cerrado ya no admite afectación', !r.ok && /cerrada/.test(r.error.message));
r = call('inc.action', { folio: f1, accion: 'nota', texto: 'Verificado en piso' }, enfJ, rid());
check('pero sí notas', r.ok);
r = call('inc.action', { folio: c3.data.folio, accion: 'cancelar', texto: '', version: 1 }, enfJ, rid());
check('cancelar exige motivo', !r.ok && /motivo/.test(r.error.message));
r = call('inc.action', { folio: c3.data.folio, accion: 'cancelar', texto: 'Se registró dos veces', version: 1 }, enfJ, rid());
check('Enfermería cancela un registro por error, con motivo', r.ok && r.data.estado === 'Cancelada', r);
check('la cancelada sale de Seguimiento', !call('inc.list', {}, ser).data.rows.some(x => x.folio === c3.data.folio));
check('y ya no se abre para Enfermería ni Servicios', !call('inc.get', { folio: c3.data.folio }, ser).ok);
r = call('inc.list', { canceladas: true }, admS);
check('pero se conserva: el administrador la consulta con motivo', r.data.rows.some(x => x.folio === c3.data.folio && x.estado === 'Cancelada') && call('inc.get', { folio: c3.data.folio }, admS).data.motivo_cancelacion === 'Se registró dos veces');
check('ninguna fila se borró de la hoja', main.getSheetByName('TRX_Incidencias').data.length - 1 === 7);

console.log('Evidencias');
const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), crypto.randomBytes(2000)]).toString('base64');
r = call('inc.evidence.add', { folio: f01, nombre: 'linea.jpg', data: jpg }, enfJ, rid());
check('sube una foto JPG a la carpeta privada', r.ok && Object.keys(sim.drive).length === 1, r);
const ev1 = r.data.evidencia_id;
r = call('inc.evidence.add', { folio: f01, nombre: 'persona.jpg', data: jpg, interna: true }, enfJ, rid());
g = call('inc.get', { folio: f01 }, ser).data;
check('marca visible/interna para el concesionario', g.evidencias.length === 2 && g.evidencias[0].visible_proveedor === true && g.evidencias[1].visible_proveedor === false);
r = call('inc.evidence.add', { folio: f01, nombre: 'virus.jpg', data: Buffer.from('<script>alert(1)</script>').toString('base64') }, enfJ, rid());
check('revisa el tipo real del archivo, no el nombre', !r.ok && /JPG o PNG/.test(r.error.message));
r = call('inc.evidence.add', { folio: f01, nombre: 'grande.pdf', data: Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(5.2 * 1024 * 1024)]).toString('base64') }, enfJ, rid());
check('PDF de más de 5 MB rechazado', !r.ok && /5 MB/.test(r.error.message));
r = call('inc.evidence.get', { evidencia_id: ev1 }, ser);
check('Servicios ve la foto a través de FoodHub', r.ok && r.data.data === jpg && r.data.tipo === 'image/jpeg');
r = call('inc.evidence.get', { evidencia_id: ev1 }, enfCan);
check('alguien sin la planta no puede verla', !r.ok && r.error.code === 'NOT_FOUND');
r = call('inc.evidence.add', { folio: f01, nombre: 'x.jpg', data: jpg }, enfCan, rid());
check('ni subir evidencia a ese folio', !r.ok);
r = call('inc.evidence.retire', { evidencia_id: ev1, motivo: '' }, enfJ, rid());
check('retirar exige motivo', !r.ok);
r = call('inc.evidence.retire', { evidencia_id: ev1, motivo: 'Foto equivocada' }, enfJ, rid());
g = call('inc.get', { folio: f01 }, ser).data;
check('retirar marca la foto, no la borra de Drive', r.ok && g.evidencias[0].retirada && Object.keys(sim.drive).length === 2 && g.historial.some(h => h.accion === 'evidencia.retirada'));

console.log('Inicio');
r = call('inc.summary', {}, ser);
check('cifras reales sin contar canceladas', r.ok && r.data.abiertas === 5 && r.data.criticas_abiertas === 1 && r.data.cerradas_mes + r.data.abiertas === 6 && r.data.recientes.length === 6 && !r.data.recientes.some(x => x.estado === 'Cancelada'), r.data);
r = call('inc.summary', {}, enfCan);
check('Inicio de otra planta en ceros', r.data.abiertas === 0 && r.data.recientes.length === 0);

console.log('Concesionario: contactos y cola de correos');
const runQueue = () => vm.runInContext('procesarCola()', ctx);
const sheetText = () => JSON.stringify(Object.values(books).map(b => b.sheets.map(s => s.data)));
const tokenOf = m => { const x = /proveedor\.html#t=([A-Za-z0-9_-]+)/.exec(m.body); return x && x[1]; };
const pcall = (action, payload, requestId) => { advance(2000); return call(action, payload, undefined, requestId); };
check('setup instala las tareas programadas una sola vez', sim.triggers.filter(t => t === 'procesarCola').length === 1 && sim.triggers.filter(t => t === 'resumenDiario').length === 1);
let qq = runQueue();
check('sin contactos, los avisos se quedan pendientes con el motivo', qq.enviadas === 0 && qq.pendientes > 0 &&
  main.getSheetByName('SYS_Notificaciones').data.some(x => x.join('|').includes('Configuración → Contactos')), q);
r = call('admin.contacts.save', { tipo: 'concesionario', planta_id: 'PLT-JUV', correo: 'no-es-correo' }, admS, rid());
check('contacto con correo inválido rechazado', !r.ok);
r = call('admin.contacts.save', { tipo: 'concesionario', planta_id: 'PLT-JUV', correo: 'Comedor.Juv@Prov.com', nombre: 'Supervisor Juventud' }, admS, rid());
check('el administrador registra el correo del concesionario de una planta', r.ok, r);
call('admin.contacts.save', { tipo: 'concesionario', planta_id: 'PLT-BAR', correo: 'comedor.bar@prov.com' }, admS, rid());
call('admin.contacts.save', { tipo: 'coordinador', planta_id: '*', correo: 'coord@prov.com' }, admS, rid());
call('admin.contacts.save', { tipo: 'servicios', planta_id: '*', correo: 'servicios@cliente.com' }, admS, rid());
check('Enfermería no administra contactos', !call('admin.contacts.list', {}, enfJ).ok);
let m0 = mails.length;
qq = runQueue();
const sent0 = mails.slice(m0);
check('al haber contactos se envían los avisos pendientes de Juventud y Barrancas', qq.enviadas >= 2 && sent0.every(m => /comedor\.(juv|bar)@prov\.com/.test(m.to)), q);
check('el aviso inicial va al supervisor con copia al coordinador', sent0.every(m => m.cc === 'coord@prov.com' && !/coord@/.test(m.to)), sent0.map(m => [m.to, m.cc]));

const nueva = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-07', datos: { turno_conc_id: 'TCO-JUV-1', puesto_id: 'PUE-AUX', presentes: 3, motivo_ausencia: 'No se sabe', afecto_servicio: 'No' } }), enfJ, rid());
const fp = nueva.data.folio;
call('inc.evidence.add', { folio: fp, nombre: 'linea.jpg', data: jpg }, enfJ, rid());
call('inc.evidence.add', { folio: fp, nombre: 'interna.jpg', data: jpg, interna: true }, enfJ, rid());
m0 = mails.length;
runQueue();
let mail = mails.slice(m0).find(m => m.subject.includes(fp));
let tok = mail && tokenOf(mail);
check('aviso con enlace del folio al concesionario de esa planta', !!tok && mail.to === 'comedor.juv@prov.com' && tok.length >= 43, mail && mail.to);
check('el correo no lleva la descripción del reporte', !mail.body.includes('Faltó personal'));
check('el enlace no queda guardado en ninguna hoja (solo su huella)', !sheetText().includes(tok));
g = call('inc.get', { folio: fp }, enfJ).data;
check('se registra la hora del aviso y queda en la línea de tiempo', !!g.notificada && g.historial.some(h => h.accion === 'aviso'));
r = runQueue();
check('la cola no reenvía avisos ya enviados', r.enviadas === 0 && !mails.slice(m0 + 1).some(m => m.subject.includes(fp) && /Nueva/.test(m.subject)));

console.log('Concesionario: consulta y respuesta');
r = pcall('prov.get', { token: 'x'.repeat(43) });
check('enlace inventado no abre nada', !r.ok && r.error.code === 'ENLACE');
r = pcall('prov.get', { token: tok });
check('el enlace abre su folio', r.ok && r.data.folio === fp && r.data.estado === 'Registrada' && r.data.puede.responder, r);
check('no ve fotos internas ni quién registró', r.data.evidencias.length === 1 && r.data.evidencias[0].nombre === 'linea.jpg' && !JSON.stringify(r.data).includes('Ana Enfermería'));
check('ve los datos del tipo con nombres legibles', r.data.datos.some(d => d[0] === 'Puesto faltante' && !/PUE-/.test(d[1])));
const intEv = g.evidencias.find(e => !e.visible_proveedor).evidencia_id;
check('no puede descargar una foto interna aunque conozca su id', !pcall('prov.evidence.get', { token: tok, evidencia_id: intEv }).ok);
check('sí descarga la visible', pcall('prov.evidence.get', { token: tok, evidencia_id: r.data.evidencias[0].evidencia_id }).ok);
check('no puede reportar solución antes de responder', !pcall('prov.action', { token: tok, accion: 'solucion', texto: 'listo' }, rid()).ok);
const hoy = vm.runInContext('nowIso_()', ctx).slice(0, 10);
const plus = n => vm.runInContext(`addDays_('${hoy}', ${n})`, ctx);
r = pcall('prov.action', { token: tok, accion: 'responder', causa: 'Permiso', accion_correctiva: 'Cubrir con personal de otro turno', responsable: 'Gerente', fecha_compromiso: plus(-1), motivo_ausencia: 'Permiso' }, rid());
check('fecha compromiso anterior a hoy rechazada', !r.ok && /anterior a hoy/.test(r.error.message));
r = pcall('prov.action', { token: tok, accion: 'responder', causa: 'Permiso', accion_correctiva: 'Cubrir', responsable: 'Gerente', fecha_compromiso: plus(3) }, rid());
check('en falta de personal pide el motivo de la ausencia', !r.ok && /motivo de la ausencia/.test(r.error.message));
r = pcall('prov.action', { token: tok, accion: 'responder', causa: 'Permiso', accion_correctiva: 'Cubrir', fecha_compromiso: plus(3), motivo_ausencia: 'Permiso' }, rid());
check('pide puesto responsable', !r.ok && /responsable/.test(r.error.message));
const ridR = rid();
const resp = { token: tok, accion: 'responder', causa: 'Permiso no avisado', accion_correctiva: 'Cubrir con personal de otro turno', responsable: 'Gerente de comedor', fecha_compromiso: plus(3), motivo_ausencia: 'Permiso' };
r = pcall('prov.action', resp, ridR);
const r2 = pcall('prov.action', resp, ridR);
check('responde: queda Respondida (y el doble envío no duplica)', r.ok && r.data.estado === 'Respondida' && r2.ok &&
  main.getSheetByName('TRX_RespuestasProveedor').data.filter(x => x[1] === fp).length === 1, r);
g = call('inc.get', { folio: fp }, enfJ).data;
check('compromiso original con su fecha y hora de primera respuesta', g.compromisos.length === 1 && g.compromisos[0].estado === 'Original' && g.compromisos[0].fecha === plus(3) && !!g.primera_respuesta && g.fecha_compromiso === plus(3));
check('el reporte original de Enfermería no cambia', g.datos.motivo_ausencia === 'No se sabe' && g.respuestas[0].datos.motivo_ausencia === 'Permiso' && g.descripcion === base.descripcion);
m0 = mails.length; runQueue();
mail = mails.slice(m0).find(m => m.subject.includes(fp));
check('al responder se avisa al coordinador (incidencia y respuesta)', mail && mail.to === 'coord@prov.com' && /Respuesta registrada/.test(mail.subject) && !!tokenOf(mail));
check('ya no puede responder otra vez', !pcall('prov.action', resp, rid()).ok);
r = pcall('prov.action', { token: tok, accion: 'comentar', texto: 'Ya se habló con el supervisor' }, rid());
check('puede dejar comentarios', r.ok);

console.log('Prórrogas');
r = pcall('prov.action', { token: tok, accion: 'prorroga', fecha: plus(2), texto: 'Falta personal' }, rid());
check('la nueva fecha debe ser posterior a la vigente', !r.ok && /posterior/.test(r.error.message));
r = pcall('prov.action', { token: tok, accion: 'prorroga', fecha: plus(7), texto: '' }, rid());
check('la prórroga exige motivo', !r.ok);
r = pcall('prov.action', { token: tok, accion: 'prorroga', fecha: plus(7), texto: 'Contratación en proceso' }, rid());
check('pide prórroga: queda pendiente', r.ok);
check('no puede pedir otra mientras hay una pendiente', !pcall('prov.action', { token: tok, accion: 'prorroga', fecha: plus(9), texto: 'x' }, rid()).ok);
r = call('inc.list', { alerta: 'prorroga' }, enfJ);
check('Seguimiento filtra las prórrogas por aprobar', r.ok && r.data.rows.length === 1 && r.data.rows[0].folio === fp && r.data.rows[0].alertas.prorroga);
g = call('inc.get', { folio: fp }, enfJ).data;
check('Enfermería puede aprobar la prórroga', g.puede.prorroga);
r = call('inc.action', { folio: fp, accion: 'prorroga', decision: 'aprobar', version: g.version }, enfJ, rid());
g = call('inc.get', { folio: fp }, enfJ).data;
check('aprobada: cambia la fecha vigente y la original se conserva', r.ok && g.fecha_compromiso === plus(7) && g.compromisos[0].fecha === plus(3) && g.compromisos[0].estado === 'Original' && g.compromisos[1].estado === 'Aprobada', r);
pcall('prov.action', { token: tok, accion: 'prorroga', fecha: plus(10), texto: 'Otra vez' }, rid());
g = call('inc.get', { folio: fp }, enfJ).data;
r = call('inc.action', { folio: fp, accion: 'prorroga', decision: 'rechazar', texto: '', version: g.version }, enfJ, rid());
check('rechazar exige motivo', !r.ok);
r = call('inc.action', { folio: fp, accion: 'prorroga', decision: 'rechazar', texto: 'Ya hubo una prórroga', version: g.version }, enfJ, rid());
g = call('inc.get', { folio: fp }, enfJ).data;
check('rechazada: la fecha vigente no cambia y quedan las tres fechas', r.ok && g.fecha_compromiso === plus(7) && g.compromisos.length === 3 && g.compromisos[2].estado === 'Rechazada');
m0 = mails.length; runQueue();
check('el concesionario recibe el resultado de cada prórroga', mails.slice(m0).filter(m => /Prórroga/.test(m.subject) && m.subject.includes(fp)).length === 2);
r = pcall('prov.get', { token: tok });
check('el concesionario ve el motivo del rechazo', r.data.compromisos[2].nota === 'Ya hubo una prórroga');

console.log('Solución y validación');
r = pcall('prov.evidence.add', { token: tok, nombre: 'cubierto.jpg', data: jpg }, rid());
check('el concesionario sube una foto', r.ok, r);
r = pcall('prov.action', { token: tok, accion: 'solucion', texto: '' }, rid());
check('la solución exige descripción', !r.ok);
r = pcall('prov.action', { token: tok, accion: 'solucion', texto: 'Se contrató un auxiliar' }, rid());
check('reporta la solución', r.ok && r.data.estado === 'Solución reportada');
r = call('inc.list', { alerta: 'validar' }, enfJ);
check('Seguimiento filtra soluciones por validar', r.data.rows.some(x => x.folio === fp));
g = call('inc.get', { folio: fp }, enfJ).data;
check('Enfermería ve la foto del concesionario', g.evidencias.some(e => e.nombre === 'cubierto.jpg' && e.subida_por === 'concesionario'));
r = call('inc.action', { folio: fp, accion: 'validar', decision: 'rechazar', texto: 'Sigue faltando una persona en el turno', version: g.version }, enfJ, rid());
check('no aceptada: regresa a Respondida', r.ok && r.data.estado === 'Respondida', r);
r = pcall('prov.get', { token: tok });
check('el concesionario ve el motivo, firmado como Teleflex', r.data.respuestas.some(x => x.tipo === 'validacion' && x.autor === 'Teleflex' && /Sigue faltando/.test(x.texto)));
pcall('prov.action', { token: tok, accion: 'solucion', texto: 'Turno completo desde hoy' }, rid());
g = call('inc.get', { folio: fp }, enfJ).data;
r = call('inc.action', { folio: fp, accion: 'validar', decision: 'aceptar', version: g.version }, enfJ, rid());
g = call('inc.get', { folio: fp }, enfJ).data;
check('aceptada: se cierra con hora de verificación y eventos cerrados', r.ok && g.estado === 'Cerrada' && !!g.solucion_verificada && g.eventos.every(e => e.fin));
m0 = mails.length; runQueue();
check('se avisa al concesionario del cierre', mails.slice(m0).some(m => m.subject.includes(fp) && /cerrado/i.test(m.subject)));
r = pcall('prov.get', { token: tok });
check('después del cierre el enlace solo consulta', r.ok && r.data.estado === 'Cerrada' && !Object.values(r.data.puede).some(Boolean));
check('ya no admite comentarios', !pcall('prov.action', { token: tok, accion: 'comentar', texto: 'x' }, rid()).ok);
check('ni archivos', !pcall('prov.evidence.add', { token: tok, nombre: 'a.jpg', data: jpg }, rid()).ok);

console.log('Recordatorios, enlace nuevo y cancelación');
const n2 = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-15', descripcion: 'Queja por el pan', datos: { tema: 'Pan duro' } }), enfJ, rid()).data.folio;
m0 = mails.length; runQueue();
const tok2 = tokenOf(mails.slice(m0).find(m => m.subject.includes(n2)));
advance(23 * 3600e3);
m0 = mails.length; runQueue();
check('antes de 24 h no hay recordatorio', !mails.slice(m0).some(m => m.subject.includes(n2)));
advance(2 * 3600e3);
m0 = mails.length; runQueue(); runQueue();
const rem = mails.slice(m0).filter(m => m.subject.includes(n2) && /Recordatorio/.test(m.subject));
check('a las 24 h sin respuesta: un recordatorio, con copia al coordinador', rem.length === 1 && rem[0].to === 'comedor.juv@prov.com' && rem[0].cc === 'coord@prov.com', rem);
g = call('inc.get', { folio: n2 }, enfJ).data;
check('el folio se marca sin respuesta en plazo', g.alertas.sin_respuesta && call('inc.list', { alerta: 'sin_respuesta' }, enfJ).data.rows.some(x => x.folio === n2));
r = call('inc.action', { folio: n2, accion: 'enlace', version: g.version }, enfJ, rid());
m0 = mails.length; runQueue();
const tok3 = tokenOf(mails.slice(m0).find(m => m.subject.includes(n2)));
check('enlace nuevo: el anterior deja de servir y el nuevo funciona', r.ok && !pcall('prov.get', { token: tok2 }).ok && pcall('prov.get', { token: tok3 }).ok, r);
const hoy2 = vm.runInContext('nowIso_()', ctx).slice(0, 10);
pcall('prov.action', { token: tok3, accion: 'responder', causa: 'Proveedor de pan', accion_correctiva: 'Cambio de proveedor', responsable: 'Chef', fecha_compromiso: vm.runInContext(`addDays_('${hoy2}', 2)`, ctx) }, rid());
m0 = mails.length; runQueue();
check('sin recordatorio de compromiso el mismo día de la respuesta', !mails.slice(m0).some(m => m.subject.includes(n2) && /Mañana vence/.test(m.subject)));
check('detecta que la fecha se fijó hoy', vm.runInContext(`compromiseSetToday_(findBy_('TRX_Incidencias','folio','${n2}'))`, ctx) === true);
advance(86400e3);
check('al día siguiente ya no cuenta como fijada hoy', vm.runInContext(`compromiseSetToday_(findBy_('TRX_Incidencias','folio','${n2}'))`, ctx) === false);
m0 = mails.length; runQueue();
check('un día antes de la fecha compromiso se manda recordatorio', mails.slice(m0).some(m => m.subject.includes(n2) && /Mañana vence/.test(m.subject)));
advance(2 * 86400e3);
check('compromiso vencido sin solución se marca como vencido', call('inc.list', { alerta: 'vencida' }, enfJ).data.rows.some(x => x.folio === n2));
g = call('inc.get', { folio: n2 }, enfJ).data;
call('inc.action', { folio: n2, accion: 'cancelar', texto: 'Registro duplicado', version: g.version }, enfJ, rid());
check('al cancelar el folio, su enlace deja de servir', !pcall('prov.get', { token: tok3 }).ok);
advance(25 * 86400e3);
check('el enlace de un folio cerrado sigue abriendo hasta 30 días después del cierre', pcall('prov.get', { token: tok }).ok);
advance(4 * 86400e3);
r = pcall('prov.get', { token: tok });
check('y luego vence', !r.ok && /venció/.test(r.error.message));

console.log('Fallas de correo y cuota');
const enfJb = login('enf2@ejemplo.com', true).data.session;
const admB = login('admin@ejemplo.com', true).data.session;
const n3 = call('inc.create', Object.assign({}, base, { detectada: nowL(), tipo_id: 'TIP-15', descripcion: 'Queja', datos: { tema: 'Sal' } }), enfJb, rid()).data.folio;
sim.mailFail.on = true;
const toksBefore = main.getSheetByName('TRX_TokensAcceso').data.length;
qq = runQueue();
sim.mailFail.on = false;
const tokRows = main.getSheetByName('TRX_TokensAcceso').data;
check('si Gmail falla, el aviso sigue pendiente y el enlace emitido se revoca', qq.errores === 1 && tokRows.length === toksBefore + 1 && tokRows[tokRows.length - 1].includes('SI'));
const quota = mailQuota.n; mailQuota.n = 0;
qq = runQueue();
check('sin cuota no se pierde: queda para la siguiente corrida', qq.sin_cuota && qq.enviadas === 0);
mailQuota.n = quota;
m0 = mails.length; qq = runQueue();
check('con cuota se envía', mails.slice(m0).some(m => m.subject.includes(n3)));
r = call('admin.notif.list', {}, admB);
check('el administrador ve el estado de los correos y la cuota', r.ok && typeof r.data.cuota === 'number' && r.data.rows.length > 5);

console.log('Resumen diario');
call('admin.users.save', { correo: 'base@ejemplo.com', nombre: 'Enfermera Juventud', rol: 'enf', plantas: 'PLT-JUV,PLT-BAR', planta_base: 'PLT-CAN' }, admB, rid());
r = call('admin.users.save', { correo: 'base@ejemplo.com', nombre: 'Enfermera Juventud', rol: 'enf', plantas: 'PLT-JUV,PLT-BAR', planta_base: 'PLT-CAN' }, admB, rid());
check('la planta base debe estar entre sus plantas', !r.ok);
r = call('admin.users.save', { correo: 'base@ejemplo.com', nombre: 'Enfermera Juventud', rol: 'enf', plantas: '*', planta_base: 'PLT-JUV' }, admB, rid());
check('se guarda la planta base (acceso a todas las plantas)', r.ok, r);
const tk3 = tokenOf(mails.filter(m => m.subject.includes(n3)).pop());
pcall('prov.action', { token: tk3, accion: 'responder', causa: 'c', accion_correctiva: 'a', responsable: 'Chef', fecha_compromiso: vm.runInContext("addDays_(nowIso_().slice(0,10), 5)", ctx) }, rid());
pcall('prov.action', { token: tk3, accion: 'solucion', texto: 'Listo' }, rid());
let dow = vm.runInContext("dow_(nowIso_().slice(0,10))", ctx);
while (dow === 0 || dow === 6) { advance(86400e3); dow = vm.runInContext("dow_(nowIso_().slice(0,10))", ctx); }
m0 = mails.length;
r = vm.runInContext('resumenDiario()', ctx);
const sums = mails.slice(m0);
check('resumen a la enfermera de esa planta y a Servicios', sums.some(m => m.to === 'base@ejemplo.com' && m.body.includes(n3)) && sums.some(m => m.to === 'servicios@cliente.com' && m.body.includes(n3)), sums.map(m => m.to));
check('no manda resumen a quien no tiene pendientes ni planta base', !sums.some(m => m.to === 'enf2@ejemplo.com'));
advance((6 - dow) * 86400e3);
check('en fin de semana no hay resumen', !!vm.runInContext('resumenDiario()', ctx).omitido);

console.log('Fechas sin hora');
{
  const sh = main.getSheetByName('TRX_Compromisos');
  check('la fecha compromiso se guarda como texto aaaa-mm-dd', sh.written.some(t => /^'\d{4}-\d{2}-\d{2}$/.test(t)) && sh.data.slice(1).every(x => typeof x[3] === 'string'));
  const hdr = main.getSheetByName('TRX_Incidencias').data[0];
  const ci = hdr.indexOf('fecha_compromiso'), row = main.getSheetByName('TRX_Incidencias').data.findIndex((x, i) => i > 0 && x[ci]);
  main.getSheetByName('TRX_Incidencias').data[row][ci] = new ctx.Date('2026-12-15T00:00:00-06:00');   // como quedaron los registros anteriores
  vm.runInContext('DB_CACHE_ = {main: DB_CACHE_.main, log: DB_CACHE_.log}', ctx);
  const fo = main.getSheetByName('TRX_Incidencias').data[row][0];
  r = call('inc.get', { folio: fo }, admB);
  check('una fecha que Sheets ya convirtió se lee como aaaa-mm-dd', r.ok && r.data.fecha_compromiso === '2026-12-15', r);
}

console.log('Eliminar definitivamente');
const serX = login('ser@ejemplo.com', true).data.session;
check('Servicios no ve los folios cancelados ni con el filtro', !call('inc.list', { estado: 'Cancelada', canceladas: true }, serX).data.rows.some(x => x.folio === n2));
r = call('inc.list', { estado: 'Cancelada', canceladas: true }, admB);
check('el administrador ve los cancelados con el filtro', r.data.rows.some(x => x.folio === n2) && r.data.rows.every(x => x.estado === 'Cancelada'));
g = call('inc.get', { folio: n2 }, admB).data;
check('solo el administrador tiene la acción en folios cancelados', g.puede.eliminar === true);
const abierto = call('inc.list', { estado: 'abiertas' }, admB).data.rows[0];
check('no se ofrece en folios no cancelados', call('inc.get', { folio: abierto.folio }, admB).data.puede.eliminar === false);
r = call('inc.action', { folio: abierto.folio, accion: 'eliminar', texto: 'x', confirmar: abierto.folio }, admB, rid());
check('el servidor rechaza eliminar un folio no cancelado', !r.ok);
r = call('inc.action', { folio: n2, accion: 'eliminar', texto: 'Folio de prueba', confirmar: 'INC-X' }, admB, rid());
check('pide escribir el folio para confirmar', !r.ok && /escribe el folio/i.test(r.error.message));
r = call('inc.action', { folio: n2, accion: 'eliminar', texto: '', confirmar: n2 }, admB, rid());
check('pide motivo', !r.ok);
const hasRows = (t, col) => main.getSheetByName(t).data.some(x => x.includes(n2));
check('antes de eliminar hay historial, respuestas y avisos', hasRows('TRX_HistorialIncidencia') && hasRows('TRX_RespuestasProveedor') && hasRows('SYS_Notificaciones'));
r = call('inc.action', { folio: n2, accion: 'eliminar', texto: 'Folio de prueba', confirmar: n2.toLowerCase() }, admB, rid());
check('el administrador elimina el folio cancelado', r.ok && r.data.eliminado, r);
check('se borran el folio y todo lo relacionado', ['TRX_Incidencias', 'TRX_HistorialIncidencia', 'TRX_EventosAfectacion', 'TRX_RespuestasProveedor', 'TRX_Compromisos', 'TRX_TokensAcceso', 'SYS_Notificaciones', 'TRX_Evidencias'].every(t => !hasRows(t)));
check('ya no se puede abrir', !call('inc.get', { folio: n2 }, admB).ok);
check('los demás folios siguen', call('inc.get', { folio: abierto.folio }, admB).ok);
const lg = books[props.LOG_ID].getSheetByName('SYS_Bitacora').data.find(x => x[3] === 'incidencia.eliminar');
check('queda en la bitácora con motivo y copia del registro', lg && lg.join('|').includes('Folio de prueba') && lg.join('|').includes(n2));

console.log('Auditoría mensual: programar');
const enfA = login('enf2@ejemplo.com', true).data.session;
const serA = login('ser2@ejemplo.com', true).data.session;
const loc = () => vm.runInContext('nowIso_()', ctx).slice(0, 16);
const hoyA = loc().slice(0, 10);
const perA = hoyA.slice(0, 7);
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: hoyA + 'T23:00', evaluador: 'enf2@ejemplo.com' }, serA, rid());
check('Servicios no programa auditorías', !r.ok && r.error.code === 'FORBIDDEN');
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: hoyA + 'T23:00', evaluador: 'enf.can@ejemplo.com' }, enfA, rid());
check('la enfermera elegida debe tener acceso a la planta', !r.ok && /enfermera/.test(r.error.message));
const prevMonth = vm.runInContext(`addDays_('${perA}-01', -1)`, ctx);
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: prevMonth + 'T10:00', evaluador: 'enf2@ejemplo.com' }, enfA, rid());
check('no se programa en un mes que ya pasó', !r.ok);
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: hoyA + 'T23:00', evaluador: 'enf2@ejemplo.com', contacto_proveedor: 'Supervisor del comedor' }, enfA, rid());
check('Enfermería programa la auditoría de Juventud', r.ok, r);
const audJ = r.data.programacion_id;
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: hoyA + 'T22:00', evaluador: 'enf2@ejemplo.com' }, enfA, rid());
check('una sola auditoría por planta y mes', !r.ok && /ya tiene/.test(r.error.message));
r = call('aud.list', { periodo: perA }, enfA);
let ra = r.data.rows.find(x => x.programacion_id === audJ);
check('aparece en el calendario como Programada, 0 de 30', ra && ra.estado === 'Programada' && ra.avance.respondidos === 0 && ra.avance.total === 30 && r.data.evaluadores.some(e => e.correo === 'enf2@ejemplo.com'));
check('Servicios ve el calendario', call('aud.list', { periodo: perA }, serA).data.rows.some(x => x.programacion_id === audJ));
check('Enfermería de otra planta no la ve', !call('aud.list', { periodo: perA }, login('enf.can@ejemplo.com', true).data.session).data.rows.some(x => x.programacion_id === audJ));
let ga = call('aud.get', { programacion_id: audJ }, enfA).data;
r = call('aud.action', { programacion_id: audJ, accion: 'reprogramar', fecha: hoyA + 'T21:00', version: ga.version }, enfA, rid());
check('cambiar la fecha pide motivo', !r.ok && /motivo/.test(r.error.message));
const nextMonth = vm.runInContext(`addDays_('${perA}-28', 7)`, ctx);
r = call('aud.action', { programacion_id: audJ, accion: 'reprogramar', fecha: nextMonth + 'T10:00', texto: 'x', version: ga.version }, enfA, rid());
check('no se reprograma a otro mes', !r.ok && /mismo mes/.test(r.error.message));
r = call('aud.action', { programacion_id: audJ, accion: 'reprogramar', fecha: hoyA + 'T21:30', texto: 'Junta de seguridad', version: ga.version }, enfA, rid());
check('reprograma con motivo y queda en el historial', r.ok && call('aud.get', { programacion_id: audJ }, enfA).data.historial.some(h => h.accion === 'aud.reprogramada'), r);
r = call('aud.answer', { programacion_id: audJ, punto_id: 'PTO-001', resultado: 'Cumple' }, enfA, rid());
check('no se captura antes de iniciar', !r.ok);

console.log('Auditoría mensual: captura y calificación');
ga = call('aud.get', { programacion_id: audJ }, enfA).data;
r = call('aud.action', { programacion_id: audJ, accion: 'iniciar', contacto_proveedor: 'Chef Juan', version: ga.version }, enfA, rid());
check('la enfermera inicia la auditoría', r.ok && call('aud.get', { programacion_id: audJ }, enfA).data.estado === 'En curso', r);
const pts = call('catalog.get', {}, enfA).data.auditoriaPuntos;
const res = { 'PTO-005': ['No cumple', 'Pisos con grietas junto a la tarja'], 'PTO-007': ['No cumple', 'Cucaracha en almacén seco'], 'PTO-029': ['No aplica', 'No hay alérgenos en el menú del día'], 'PTO-030': ['No aplica', 'Sin dietas especiales este mes'] };
pts.forEach(p => { const x = res[p.punto_id] || ['Cumple', '']; call('aud.answer', { programacion_id: audJ, punto_id: p.punto_id, resultado: x[0], observacion: p.punto_id === 'PTO-007' ? '' : x[1] }, enfA, rid()); });
r = call('aud.answer', { programacion_id: audJ, punto_id: 'PTO-002', resultado: 'Regular' }, enfA, rid());
check('solo acepta Cumple, No cumple o No aplica', !r.ok);
ga = call('aud.get', { programacion_id: audJ }, enfA).data;
check('guarda el avance (30 de 30)', ga.avance.respondidos === 30 && ga.respuestas.length === 30);
r = call('aud.action', { programacion_id: audJ, accion: 'finalizar', version: ga.version }, enfA, rid());
check('no finaliza sin observación en No cumple ni sin las fotos requeridas', !r.ok && /punto 7: falta la observación/.test(r.error.message) && /punto 1: falta la foto/.test(r.error.message), r.error);
call('aud.answer', { programacion_id: audJ, punto_id: 'PTO-007', resultado: 'No cumple', observacion: 'Cucaracha en almacén seco' }, enfA, rid());
r = call('aud.evidence.add', { programacion_id: audJ, punto_id: 'PTO-007', nombre: 'plaga.jpg', data: jpg }, enfA, rid());
check('sube la foto de un punto', r.ok, r);
const fotoPlaga = r.data.evidencia_id;
r = call('aud.evidence.add', { programacion_id: audJ, punto_id: 'PTO-001', nombre: 'refri.jpg', data: Buffer.from('%PDF-1.4 hola').toString('base64') }, enfA, rid());
check('en la auditoría solo se aceptan fotos', !r.ok);
const fotoErr = call('aud.evidence.add', { programacion_id: audJ, punto_id: 'PTO-001', nombre: 'otra.jpg', data: jpg }, enfA, rid()).data.evidencia_id;
check('quita una foto tomada por error', call('aud.evidence.remove', { evidencia_id: fotoErr }, enfA, rid()).ok && !call('aud.get', { programacion_id: audJ }, enfA).data.fotos.some(f => f.evidencia_id === fotoErr));
['PTO-001', 'PTO-004', 'PTO-006', 'PTO-009', 'PTO-010', 'PTO-011', 'PTO-012', 'PTO-014', 'PTO-024', 'PTO-027'].forEach(pid => {
  const pp = pts.find(x => x.punto_id === pid);
  if (pp && pp.evidencia_requerida === 'Sí') call('aud.evidence.add', { programacion_id: audJ, punto_id: pid, nombre: pid + '.jpg', data: jpg }, enfA, rid());
});
ga = call('aud.get', { programacion_id: audJ }, enfA).data;
r = call('aud.action', { programacion_id: audJ, accion: 'finalizar', version: ga.version }, enfA, rid());
check('finaliza con todo completo', r.ok, r.error || r);
const fin = r.data;
check('calificación: 26 cumple, 2 no cumple → 92.9 %; "No aplica" no cuenta', fin.resultado.total.cumple === 26 && fin.resultado.total.no_cumple === 2 && fin.resultado.total.no_aplica === 2 && fin.resultado.total.pct === 92.9, fin.resultado.total);
check('una sección toda en No aplica queda sin dato, no en 0', fin.resultado.secciones.find(x => x.seccion_id === 'SEC-08').pct === null);
check('cada No cumple genera un hallazgo con folio AUD-JUV', fin.hallazgos.length === 2 && fin.hallazgos.every(f => /^AUD-JUV-\d{4}-\d{4}$/.test(f)), fin.hallazgos);
r = call('aud.answer', { programacion_id: audJ, punto_id: 'PTO-001', resultado: 'No cumple' }, enfA, rid());
check('finalizada ya no se edita', !r.ok);
const hz = call('inc.get', { folio: fin.hallazgos[1] }, enfA).data;
check('el hallazgo es un folio con sección, punto y la observación', hz.tipo_id === 'TIP-AUD' && hz.datos.punto && hz.descripcion === 'Cucaracha en almacén seco' && hz.auditoria === audJ, hz);
check('el hallazgo trae la foto del punto, visible para el concesionario', hz.evidencias.length === 1 && hz.evidencias[0].visible_proveedor);
check('no se reclasifica ni se le cambia la afectación', !hz.puede.reclasificar && !hz.puede.afectacion);
const sumA = call('inc.summary', {}, serA).data;
check('los hallazgos no cuentan como incidencias en Inicio', !sumA.recientes.some(x => /^AUD-/.test(x.folio)));
check('en Seguimiento se filtran por la categoría Hallazgos de auditoría', call('inc.list', { categoria_id: 'CAT-AUD', desde: '2000-01-01' }, serA).data.rows.length === 2);
r = call('inc.create', Object.assign({}, base, { tipo_id: 'TIP-AUD', descripcion: 'manual', datos: {} }), enfA, rid());
check('un hallazgo no se registra a mano', !r.ok);

console.log('Auditoría mensual: correo de hallazgos al comedor');
m0 = mails.length; runQueue();
const hm = mails.slice(m0).filter(m => /Hallazgos de la auditoría/.test(m.subject));
check('un solo correo al comedor de la planta con todos los hallazgos', hm.length === 1 && hm[0].to === 'comedor.juv@prov.com' && fin.hallazgos.every(f => hm[0].body.includes(f)), hm.map(m => m.subject));
check('el correo de hallazgos lleva copia al coordinador', hm.length === 1 && hm[0].cc === 'coord@prov.com', hm.map(m => [m.to, m.cc]));
const toks = (hm[0].body.match(/proveedor\.html#t=([A-Za-z0-9_-]+)/g) || []).map(x => x.split('=')[1]);
check('un enlace por folio', toks.length === 2);
r = pcall('prov.get', { token: toks[1] });
check('el comedor abre el hallazgo y ve la foto', r.ok && r.data.tipo === 'Hallazgo de auditoría' && r.data.evidencias.length === 1, r);
r = pcall('prov.action', { token: toks[1], accion: 'responder', causa: 'Falla de fumigación', accion_correctiva: 'Fumigación extra', responsable: 'Chef', fecha_compromiso: vm.runInContext(`addDays_(nowIso_().slice(0,10), 3)`, ctx) }, rid());
check('responde el hallazgo como cualquier folio', r.ok, r);
check('los hallazgos quedan como notificados', fin.hallazgos.every(f => !!call('inc.get', { folio: f }, enfA).data.notificada));

console.log('Auditoría mensual: corrección');
r = call('aud.action', { programacion_id: audJ, accion: 'corregir', punto_id: 'PTO-005', resultado: 'Cumple', texto: 'x' }, enfA, rid());
check('Enfermería no corrige una auditoría finalizada', !r.ok && r.error.code === 'FORBIDDEN');
r = call('aud.action', { programacion_id: audJ, accion: 'corregir', punto_id: 'PTO-005', resultado: 'Cumple' }, serA, rid());
check('la corrección pide motivo', !r.ok && /motivo/.test(r.error.message));
r = call('aud.action', { programacion_id: audJ, accion: 'corregir', punto_id: 'PTO-005', resultado: 'Cumple', texto: 'Ya estaba reparado; se marcó por error' }, serA, rid());
check('Servicios corrige con motivo y se recalcula (27 de 28 → 96.4 %)', r.ok && r.data.resultado.total.pct === 96.4, r);
check('el hallazgo del punto corregido se cancela', call('inc.get', { folio: fin.hallazgos[0] }, admB).data.estado === 'Cancelada');
ga = call('aud.get', { programacion_id: audJ }, serA).data;
check('la corrección queda en el historial', ga.historial.some(h => h.accion === 'aud.correccion') && ga.hallazgos === 1);
r = call('aud.action', { programacion_id: audJ, accion: 'cancelar', texto: 'x', version: ga.version }, enfA, rid());
check('una auditoría finalizada no se cancela', !r.ok);

console.log('Auditoría mensual: recordatorios, cancelación y sin dato');
const inOneHour = vm.runInContext('isoDate_(new Date(Date.now() + 3600e3))', ctx).slice(0, 16);
if (inOneHour.slice(0, 7) === perA) {
  r = call('aud.schedule', { planta_id: 'PLT-BAR', fecha: inOneHour, evaluador: 'enf2@ejemplo.com' }, enfA, rid());
  const audB = r.data.programacion_id;
  m0 = mails.length; runQueue();
  check('sin recordatorio si se programó hoy mismo', !mails.slice(m0).some(m => /Auditoría de Barrancas/.test(m.subject)));
  const sup = mails.slice(m0).filter(m => /Auditoría del comedor de Barrancas hoy/.test(m.subject));
  check('aviso al supervisor del comedor 2 h antes, aunque se programó hoy, sin enlace', sup.length === 1 && sup[0].to === 'comedor.bar@prov.com' && !/https?:/.test(sup[0].body) && /acompañe/.test(sup[0].body), mails.slice(m0).map(m => m.subject));
  m0 = mails.length; runQueue();
  check('el aviso al supervisor sale una sola vez', !mails.slice(m0).some(m => /Auditoría del comedor de Barrancas/.test(m.subject)));
  vm.runInContext(`updateQuiet_('AUD_Programacion', '${audB}', { programada_en: '2000-01-01T00:00:00-06:00', recordatorio_dia: '' })`, ctx);
  m0 = mails.length; runQueue(); runQueue();
  const rm = mails.slice(m0).filter(m => /Auditoría de Barrancas/.test(m.subject));
  check('recordatorio a la enfermera el día de la auditoría, una sola vez, con enlace', rm.length === 1 && rm[0].to === 'enf2@ejemplo.com' && rm[0].body.includes('#auditoria/' + audB), rm.map(m => m.to));
  ga = call('aud.get', { programacion_id: audB }, enfA).data;
  r = call('aud.action', { programacion_id: audB, accion: 'cancelar', texto: '', version: ga.version }, enfA, rid());
  check('cancelar pide motivo', !r.ok);
  r = call('aud.action', { programacion_id: audB, accion: 'cancelar', texto: 'Planta en paro técnico', version: ga.version }, enfA, rid());
  check('cancelada queda sin dato y permite programar otra ese mes', r.ok && call('aud.get', { programacion_id: audB }, enfA).data.sin_dato &&
    call('aud.schedule', { planta_id: 'PLT-BAR', fecha: inOneHour, evaluador: 'enf2@ejemplo.com' }, enfA, rid()).ok);
}
const inFiveHours = vm.runInContext('isoDate_(new Date(Date.now() + 5 * 3600e3))', ctx).slice(0, 16);
if (inFiveHours.slice(0, 10) === inOneHour.slice(0, 10) && inFiveHours.slice(11, 13) >= '10') {
  r = call('aud.schedule', { planta_id: 'PLT-CAN', fecha: inFiveHours, evaluador: 'enf.can@ejemplo.com' }, admB, rid());
  m0 = mails.length; runQueue();
  check('al programarla el supervisor todavía no recibe aviso', r.ok && !mails.slice(m0).some(m => /Auditoría del comedor de Cantera/.test(m.subject)), r);
}
r = call('aud.schedule', { planta_id: 'PLT-JUV', fecha: nextMonth + 'T10:00', evaluador: 'enf2@ejemplo.com' }, enfA, rid());
const audN = r.data.programacion_id;
advance(70 * 86400e3);
const enfZ = login('enf2@ejemplo.com', true).data.session;
ga = call('aud.get', { programacion_id: audN }, enfZ).data;
check('si termina el mes sin hacerla queda "Sin dato" y ya no se inicia', ga.estado === 'Sin dato' && ga.sin_dato && !ga.puede.iniciar);
check('la finalizada conserva su resultado', call('aud.get', { programacion_id: audJ }, enfZ).data.estado === 'Finalizada');

console.log('Auditoría mensual: borrar un hallazgo no borra la foto de la auditoría');
const admZ = login('admin@ejemplo.com', true).data.session;
g = call('inc.get', { folio: fin.hallazgos[1] }, admZ).data;
call('inc.action', { folio: fin.hallazgos[1], accion: 'cancelar', texto: 'Prueba', version: g.version }, admZ, rid());
r = call('inc.action', { folio: fin.hallazgos[1], accion: 'eliminar', texto: 'Prueba', confirmar: fin.hallazgos[1] }, admZ, rid());
check('se elimina el hallazgo pero la foto sigue en la auditoría', r.ok && call('aud.get', { programacion_id: audJ }, admZ).data.fotos.some(f => f.evidencia_id === fotoPlaga) &&
  Object.values(sim.drive).filter(f => f.trashed).length === 0, r);


console.log('Encuesta: lectura de la hoja original');
r = call('admin.enc.sync', {}, admZ);
check('sin configurar, la lectura falla con mensaje claro y avisa al administrador', r.ok && r.data.estado === 'error' && /Falta el ID/.test(r.data.error) &&
  mails.some(m => /No se pudo leer la encuesta/.test(m.subject) && m.to === 'admin@ejemplo.com'), r);
const encBook = ctx.SpreadsheetApp.create('Encuesta (otra cuenta)');
const encSh = encBook.insertSheet('Respuestas');
const dayA = Number(hoyA.slice(8, 10));
const encDate = (i, hh) => new ctx.Date(perA + '-' + String(1 + (i % dayA)).padStart(2, '0') + 'T' + (hh || '12:30') + ':00-06:00');
encSh.data.push(['Fecha', 'Planta', 'Calificación', 'Etiqueta', 'Motivos', 'Comentario', 'Servicio', 'TurnoServicio']);
const encRows = [
  [encDate(0), 'Juventud', 5, 'Excelente', 'Sabor', 'Muy rica la comida', 'Comida', 'Primer turno'],
  [encDate(1), 'Juventud', 4, 'Buena', '', '', '', ''],
  [encDate(2), 'Juventud', 2, 'Mala', 'Sabor, Porción', 'La porción fue muy chica', 'Comida', 'Primer turno'],
  [encDate(3), 'Juventud', 1, 'Muy mala', 'Tiempo de espera', 'Mucha fila', 'Fuera de horario', ''],
  [encDate(4), 'Juventud', 3, 'Regular', 'Temperatura', 'Llegó fría', '', ''],
  [encDate(5), 'Juventud', 5, 'Excelente', '', '', '', ''],
  [encDate(5), 'Juventud', 5, 'Excelente', '', '', '', ''],          // idéntica: segunda ocurrencia, no es duplicado
  [encDate(6), 'Américas', 4, 'Buena', 'Atención', '', '', ''],
  [encDate(7), 'Planta X', 4, 'Buena', '', '', '', ''],               // planta desconocida: no se importa
  ['', '', '', '', '', '', '', '']
];
encRows.forEach(x => encSh.data.push(x));
r = call('admin.enc.config', { hoja_id: 'https://docs.google.com/spreadsheets/d/' + encBook.getId() + 'xxxxxxxxxxxxxxxxxxxx/edit#gid=1', pestana: 'Respuestas' }, admZ, rid());
check('acepta la dirección completa y guarda solo el ID', r.ok && r.data.hoja_id === encBook.getId() + 'xxxxxxxxxxxxxxxxxxxx', r);
books[r.data.hoja_id] = encBook;   // en la simulación el ID largo apunta a la misma hoja
r = call('admin.enc.sync', {}, admZ);
check('primera carga: 8 respuestas válidas, la de planta desconocida se reporta', r.ok && r.data.estado === 'ok' && r.data.nuevas === 8 && /1 fila/.test(r.data.error), r.data);
const encT = () => main.getSheetByName('ENC_Respuestas');
check('nunca escribe en la hoja original', encSh.written.length === 0);
r = call('admin.enc.sync', {}, admZ);
check('segunda lectura no duplica', r.data.nuevas === 0 && encT().getLastRow() - 1 === 8, r.data);
encSh.data.push([encDate(8, '13:00'), 'Juventud', 4, 'Buena', 'Variedad', 'Bien', 'Comida', 'Primer turno']);
r = call('admin.enc.sync', {}, admZ);
check('lectura incremental: solo la nueva', r.data.nuevas === 1, r.data);
const removed = encSh.data.splice(2, 1)[0];
r = call('admin.enc.sync', {}, admZ);
check('si una fila desaparece del original se conserva y se marca', r.data.faltantes === 1 && encT().getLastRow() - 1 === 9, r.data);
encSh.data.splice(2, 0, removed);
r = call('admin.enc.sync', {}, admZ);
check('si vuelve a aparecer se reactiva sin duplicar', r.data.nuevas === 0 && r.data.actualizadas === 1, r.data);
const st0 = call('admin.enc.status', {}, admZ).data;
encSh.data[0][2] = 'Puntaje';
r = call('admin.enc.sync', {}, admZ);
check('si cambian las columnas no importa nada y conserva lo anterior', r.data.estado === 'error' && /calificacion/.test(r.data.error) && encT().getLastRow() - 1 === 9, r.data);
const st1 = call('admin.enc.status', {}, admZ).data;
check('la última lectura exitosa no cambia por el error', st1.ultima_ok === st0.ultima_ok && st1.sincronizaciones[0].estado === 'error' && st1.total === 9);
encSh.data[0][2] = 'Calificación';
check('el servicio vacío se asigna por la hora y "Fuera de horario" se respeta', (() => {
  const rows = encT().data.slice(1); const h = encT().data[0]; const ix = k => h.indexOf(k);
  const fuera = rows.find(x => x[ix('comentario')] === 'Mucha fila'); const fria = rows.find(x => x[ix('comentario')] === 'Llegó fría');
  return fuera[ix('servicio_id')] === 'FUERA' && fria[ix('origen_servicio')] === 'hora';
})());
check('Enfermería no puede configurar la encuesta', call('admin.enc.status', {}, login('enf2@ejemplo.com', true).data.session).error.code === 'FORBIDDEN');

console.log('Evaluación mensual');
const enfE = login('enf2@ejemplo.com', true).data.session;
r = call('eva.list', { periodo: perA }, enfE);
check('Enfermería ve solo sus plantas', r.ok && r.data.rows.map(x => x.planta_id).sort().join() === 'PLT-BAR,PLT-JUV', r);
let ev = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, enfE).data;
const sat = ev.grupos.find(g => g.id === 'SAT');
check('satisfacción = % de respuestas 4 y 5 del mes (5 de 8 en Juventud)', sat.pct === 62.5 && ev.encuesta.respuestas === 8, [sat, ev.encuesta.respuestas]);
check('calidad: quejas de sabor, porción o temperatura solo con calificación 1–3 (2 de 8)', ev.grupos.find(g => g.id === 'CAL').indicadores.find(i => i.id === 'E-02').valor === 75);
let wd = 0; for (let d = perA + '-01'; d.slice(0, 7) === perA; d = vm.runInContext(`addDays_('${d}', 1)`, ctx)) { const w = vm.runInContext(`dow_('${d}')`, ctx); if (w >= 1 && w <= 5) wd++; }
check('días de operación = lunes a viernes + fines de semana con servicio registrado', ev.dias_operacion === wd + ev.dias_fin_semana, [ev.dias_operacion, wd, ev.dias_fin_semana]);
const d1 = ev.grupos.find(g => g.id === 'SRV').indicadores.find(i => i.id === 'D-01');
check('indicador: (días − servicios afectados) ÷ días', d1.valor === Math.round(Math.max(0, ev.dias_operacion - d1.servicios_con) / ev.dias_operacion * 1000) / 10, d1);
{
  const srv = vm.runInContext(`all_('CAT_Servicios').filter(function (x) { return x.planta_id === 'PLT-JUV'; })`, ctx);
  const cenas = srv.filter(x => x.servicio === 'Cena' && x.dias_operacion === 'L-V'), com = srv.find(x => x.servicio === 'Comida');
  const antes = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, enfE).data.grupos.find(g => g.id === 'SRV').indicadores.find(i => i.id === 'D-03');
  const mk = (f, sv) => vm.runInContext(`insert_('TRX_Incidencias', { folio: '${f}', planta_id: 'PLT-JUV', servicio_id: '${sv}', tipo_id: 'TIP-04', categoria_id: 'CAT-SER', estado: 'Registrada', dia_operativo: '${perA}-02', detectada: '${perA}-02T08:00:00-06:00', registrada: '${perA}-02T08:00:00-06:00' }, 'prueba')`, ctx);
  mk('INC-JUV-MEAL-1', cenas[0].servicio_id); mk('INC-JUV-MEAL-2', cenas[0].servicio_id); mk('INC-JUV-MEAL-3', cenas[1].servicio_id); mk('INC-JUV-MEAL-4', com.servicio_id);
  const desp = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, enfE).data.grupos.find(g => g.id === 'SRV').indicadores.find(i => i.id === 'D-03');
  check('cada horario resta aparte (2 cenas + comida = 3); el mismo horario reportado dos veces cuenta 1', desp.servicios_con - antes.servicios_con === 3, [antes.servicios_con, desp.servicios_con, desp.detalle]);
  ['INC-JUV-MEAL-1', 'INC-JUV-MEAL-2', 'INC-JUV-MEAL-3', 'INC-JUV-MEAL-4'].forEach(f => vm.runInContext(`deleteWhere_('TRX_Incidencias', 'folio', '${f}')`, ctx));
}
vm.runInContext(`insert_('TRX_Incidencias', { folio: 'INC-JUV-PRUEBA-01', planta_id: 'PLT-JUV', tipo_id: 'TIP-01', categoria_id: 'CAT-SER', estado: 'Cerrada', dia_operativo: '${perA}-01', detectada: '${perA}-01T13:00:00-06:00' }, 'x')`, ctx);
ev = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, enfE).data;
check('con comensales sin comida (aunque ya esté cerrada) hay plan de acción y no puede ser Excelente', ev.plan_accion === true && ev.criticas.some(c => c.folio === 'INC-JUV-PRUEBA-01') &&
  (ev.global < 90 ? ev.clasificacion !== 'Excelente' : ev.clasificacion === 'Satisfactorio' && ev.tope_critico), [ev.plan_accion, ev.global, ev.clasificacion]);
const conDato = ev.grupos.filter(g => g.pct !== null);
const esperado = Math.round(conDato.reduce((a, g) => a + g.peso * g.pct, 0) / conDato.reduce((a, g) => a + g.peso, 0) * 10) / 10;
check('global ponderado con los pesos del Excel, sin grupos sin dato', ev.global === esperado, [ev.global, esperado]);
check('la auditoría finalizada del mes entra por sección', ev.auditoria.estado === 'Finalizada' && ev.grupos.find(g => g.id === 'INO').indicadores.some(i => i.fuente === 'auditoria' && i.valor !== null));
check('los hallazgos de auditoría no cuentan otra vez como incidencias', ev.grupos.every(g => g.indicadores.every(i => !(i.folios || []).some(f => f.tipo_id === 'TIP-AUD'))));
check('motivos y comentarios del mes, separados a mejorar / positivos', ev.encuesta.motivos[0].total >= 1 && ev.encuesta.comentarios_mejorar.length === 3 && ev.encuesta.comentarios_positivos.length === 2 &&
  ev.encuesta.comentarios_mejorar.every(c => c.calificacion <= 3), ev.encuesta);
const evB = call('eva.get', { planta_id: 'PLT-BAR', periodo: perA }, enfE).data;
check('sin auditoría: el dato de auditoría queda sin dato, no en 0', evB.grupos.every(g => g.indicadores.filter(i => i.fuente === 'auditoria').every(i => i.valor === null)));
r = call('eva.list', { periodo: perA }, admZ);
check('vista "Todas las plantas": promedio de las plantas con dato y encuesta combinada', r.data.todas && r.data.todas.encuesta.respuestas === 9 &&
  r.data.todas.global === Math.round(r.data.rows.filter(x => x.global !== null).reduce((a, x) => a + x.global, 0) / r.data.rows.filter(x => x.global !== null).length * 10) / 10, r.data.todas);
check('Enfermería no cierra ni reabre', call('eva.action', { planta_id: 'PLT-JUV', periodo: perA, accion: 'cerrar' }, enfE, rid()).error.code === 'FORBIDDEN');
r = call('eva.action', { planta_id: 'PLT-JUV', periodo: vm.runInContext('curPeriod_()', ctx), accion: 'cerrar' }, admZ, rid());
check('el mes en curso no se cierra', !r.ok && /no termina/.test(r.error.message));
r = call('eva.action', { planta_id: 'PLT-JUV', periodo: perA, accion: 'cerrar' }, admZ, rid());
check('el administrador cierra un mes pasado', r.ok && r.data.estado === 'Cerrada');
const frozen = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, admZ).data;
encSh.data.push([encDate(9), 'Juventud', 1, 'Muy mala', 'Sabor', 'Tarde', '', '']);
call('admin.enc.sync', {}, admZ);
const after = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, admZ).data;
check('cerrado queda congelado aunque llegue información tarde', after.estado === 'Cerrada' && after.global === frozen.global && after.encuesta.respuestas === 8 && after.puede.reabrir);
r = call('eva.action', { planta_id: 'PLT-JUV', periodo: perA, accion: 'reabrir', texto: '' }, admZ, rid());
check('reabrir pide motivo', !r.ok);
r = call('eva.action', { planta_id: 'PLT-JUV', periodo: perA, accion: 'reabrir', texto: 'Llegaron respuestas tarde' }, admZ, rid());
const reab = call('eva.get', { planta_id: 'PLT-JUV', periodo: perA }, admZ).data;
check('reabierta se recalcula con lo nuevo', r.ok && reab.estado === 'Reabierta' && reab.encuesta.respuestas === 9 && reab.puede.cerrar);
let today = vm.runInContext('nowIso_()', ctx).slice(0, 10);
if (Number(today.slice(8, 10)) < 5) advance((5 - Number(today.slice(8, 10))) * 86400e3 + 3600e3);
runQueue();
const prevPer = vm.runInContext('prevPeriod_(curPeriod_())', ctx);
const evaRows = main.getSheetByName('EVA_Mensual').data.slice(1);
check('el día 5 se congela solo el mes anterior de cada planta', evaRows.filter(x => x[2] === prevPer && x[3] === 'Cerrada').length === 4, evaRows.map(x => [x[2], x[3]]));
check('la reabierta a propósito no se vuelve a cerrar sola', evaRows.some(x => x[2] === perA && x[1] === 'PLT-JUV' && x[3] === 'Reabierta'));
r = call('eva.history', {}, admZ);
check('histórico: meses desde que hay datos, con promedios por semestre y año', r.ok && r.data.meses.includes(perA) && r.data.rows.length === 4 && r.data.rows.find(x => x.planta_id === 'PLT-JUV').meses.some(m => m.periodo === perA && m.estado === 'Reabierta') && r.data.rows[0].resumen.length >= 1, r.data.meses);

console.log('Reportes');
r = call('rep.month', { periodo: perA }, enfE);
check('reporte del mes con solo las plantas del usuario', r.ok && r.data.plantas.slice().sort().join() === 'PLT-BAR,PLT-JUV' && r.data.evaluaciones.length === 2 && !!r.data.todas, r.error || r.data.plantas);
check('trae incidencias, hallazgos, auditorías y encuesta del mes, sin canceladas', r.data.incidencias.length > 0 && Array.isArray(r.data.hallazgos) && r.data.auditorias.length > 0 &&
  r.data.encuesta.length > 0 && r.data.incidencias.every(x => x.estado !== 'Cancelada' && x.dia.slice(0, 7) === perA), [r.data.incidencias.length, r.data.hallazgos.length, r.data.auditorias.length, r.data.encuesta.length]);
r = call('rep.month', { periodo: perA, planta_id: 'PLT-CAN' }, enfE);
check('no da el reporte de una planta ajena', !r.ok && r.error.code === 'NOT_FOUND');
r = call('rep.month', { periodo: perA, planta_id: 'PLT-JUV' }, admZ);
check('reporte de una sola planta', r.ok && r.data.plantas.join() === 'PLT-JUV' && r.data.todas === null && r.data.encuesta.every(x => x.planta_id === 'PLT-JUV'));

console.log('Encuesta: solo desde una fecha y miles de filas');
const big = ctx.SpreadsheetApp.create('Encuesta grande');
const bigS = big.insertSheet('Respuestas');
bigS.data.push(['Fecha', 'Planta', 'Calificación', 'Etiqueta', 'Motivos', 'Comentario', 'Servicio', 'TurnoServicio']);
const curP = vm.runInContext('curPeriod_()', ctx);
const PL = ['Cantera', 'Barrancas', 'Juventud', 'Américas'];
for (let i = 0; i < 6000; i++) {
  const old = i < 5000;
  const day = old ? '2025-' + String(1 + (i % 12)).padStart(2, '0') + '-15' : curP + '-0' + (1 + (i % 4));
  bigS.data.push([new ctx.Date(day + 'T' + String(6 + (i % 14)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0') + ':00-06:00'), PL[i % 4], 1 + (i % 5), '', i % 3 ? 'Sabor' : '', 'c' + i, '', '']);
}
const bigId = big.getId() + 'zzzzzzzzzzzzzzzzzzzz';
books[bigId] = big;
r = call('admin.enc.config', { hoja_id: bigId, pestana: 'Respuestas', desde: curP + '-01' }, admZ, rid());
check('guarda la fecha de inicio', r.ok && r.data.desde === curP + '-01', r);
const before = encT().getLastRow() - 1;
const t0 = Date.now();
r = call('admin.enc.sync', {}, admZ);
const ms = Date.now() - t0;
check('solo importa las del mes (1,000 de 6,000) y no marca como faltantes las anteriores', r.ok && r.data.nuevas === 1000 && r.data.leidas === 1000 && r.data.faltantes === 0 &&
  encT().getLastRow() - 1 === before + 1000, [r.data, before]);
check('6,000 filas se procesan rápido (' + ms + ' ms)', ms < 15000);
r = call('admin.enc.config', { hoja_id: bigId, pestana: 'Respuestas', desde: 'mal' }, admZ, rid());
check('valida la fecha de inicio', !r.ok);

console.log('Auditoría mensual: eliminar una auditoría de prueba (solo admin)');
r = call('aud.action', { programacion_id: audJ, accion: 'eliminar', texto: 'Prueba', confirmar: 'ELIMINAR' }, enfZ, rid());
check('la enfermera no puede eliminar auditorías', !r.ok && !call('aud.get', { programacion_id: audJ }, enfZ).data.puede.eliminar, r);
check('el admin ve el botón', call('aud.get', { programacion_id: audJ }, admZ).data.puede.eliminar);
vm.runInContext(`updateQuiet_('TRX_Incidencias', '${fin.hallazgos[0]}', { estado: 'Registrada' })`, ctx);
r = call('aud.action', { programacion_id: audJ, accion: 'eliminar', texto: 'Prueba', confirmar: 'ELIMINAR' }, admZ, rid());
check('pide cancelar antes los hallazgos', !r.ok && r.error.message.includes(fin.hallazgos[0]), r);
g = call('inc.get', { folio: fin.hallazgos[0] }, admZ).data;
call('inc.action', { folio: fin.hallazgos[0], accion: 'cancelar', texto: 'Prueba', version: g.version }, admZ, rid());
r = call('aud.action', { programacion_id: audJ, accion: 'eliminar', texto: 'Prueba', confirmar: 'si' }, admZ, rid());
check('pide escribir ELIMINAR', !r.ok && /ELIMINAR/.test(r.error.message));
r = call('aud.action', { programacion_id: audJ, accion: 'eliminar', texto: '', confirmar: 'ELIMINAR' }, admZ, rid());
check('pide motivo', !r.ok);
r = call('aud.action', { programacion_id: audJ, accion: 'eliminar', texto: 'Auditoría de prueba', confirmar: 'eliminar' }, admZ, rid());
const left = (t, f, v) => vm.runInContext(`all_('${t}').filter(function (o) { return o.${f} === '${v}'; }).length`, ctx);
check('borra la auditoría, sus respuestas, historial y hallazgos; fotos a la papelera', r.ok && !call('aud.get', { programacion_id: audJ }, admZ).ok &&
  left('AUD_Respuestas', 'auditoria_id', audJ) === 0 && left('TRX_HistorialIncidencia', 'folio', audJ) === 0 && !call('inc.get', { folio: fin.hallazgos[0] }, admZ).ok &&
  Object.values(sim.drive).some(f => f.trashed), r);
check('ya no aparece en el calendario', !call('aud.list', { periodo: perA }, admZ).data.rows.some(a => a.programacion_id === audJ));
check('queda en la bitácora', books[props.LOG_ID].getSheetByName('SYS_Bitacora').data.some(x => x[3] === 'auditoria.eliminar'));

console.log('Editar registro: corregir datos y planta');
{
  const enfX = login('enf2@ejemplo.com', true).data.session;
  const enfC = login('enf.can@ejemplo.com', true).data.session;
  const bx = { planta_id: 'PLT-JUV', servicio_id: 'SRV-JUV-05', detectada: nowL(), tipo_id: 'TIP-16', descripcion: 'Registro con error' };
  const fx = call('inc.create', bx, enfX, rid()).data.folio;
  runQueue();
  let gx = call('inc.get', { folio: fx }, enfX).data;
  check('Enfermería puede editar mientras está Registrada', gx.puede.editar && gx.notificada);
  r = call('inc.action', Object.assign({}, bx, { folio: fx, accion: 'editar', version: gx.version, texto: '' }), enfX, rid());
  check('editar pide motivo', !r.ok);
  r = call('inc.action', Object.assign({}, bx, { folio: fx, accion: 'editar', version: gx.version, texto: 'x' }), enfX, rid());
  check('sin cambios no guarda', !r.ok && /No hay cambios/.test(r.error.message));
  r = call('inc.action', Object.assign({}, bx, { folio: fx, accion: 'editar', version: gx.version, descripcion: 'Registro corregido', texto: 'Faltaba detalle' }), enfX, rid());
  gx = call('inc.get', { folio: fx }, enfX).data;
  check('corrige la descripción en el mismo folio y queda en el historial', r.ok && r.data.folio === fx && gx.descripcion === 'Registro corregido' && gx.historial.some(h => h.accion === 'edicion' && h.campo === 'descripcion'), r);
  r = call('inc.action', Object.assign({}, bx, { folio: fx, accion: 'editar', version: gx.version, planta_id: 'PLT-CAN', servicio_id: 'SRV-CAN-02', texto: 'Planta' }), enfX, rid());
  check('no mueve a una planta que no tiene asignada', !r.ok && r.error.code === 'FORBIDDEN');
  const m1 = mails.length;
  r = call('inc.action', Object.assign({}, bx, { folio: fx, accion: 'editar', version: gx.version, planta_id: 'PLT-BAR', servicio_id: 'SRV-BAR-03', descripcion: 'Registro corregido', texto: 'Se registró en la planta equivocada' }), enfX, rid());
  const fy = r.data && r.data.folio;
  check('al cambiar la planta el folio toma la clave nueva', r.ok && /^INC-BAR-/.test(fy) && r.data.folio_anterior === fx, r);
  const gy = call('inc.get', { folio: fy }, enfX).data;
  check('el folio nuevo conserva la línea de tiempo y anota el anterior', gy.planta_id === 'PLT-BAR' && gy.estado === 'Registrada' && gy.historial.some(h => h.accion === 'registro') && gy.historial.some(h => h.campo === 'folio' && h.antes === fx));
  check('el folio anterior queda cancelado con la referencia', call('inc.get', { folio: fx }, admZ).data.estado === 'Cancelada');
  runQueue();
  const ms = mails.slice(m1);
  const an = ms.find(m => m.subject.includes(fx));
  const nv = ms.find(m => m.subject.includes(fy));
  check('el supervisor anterior recibe aviso de error, sin enlace, con copia al coordinador', an && an.to === 'comedor.juv@prov.com' && an.cc === 'coord@prov.com' && !/https?:/.test(an.body) && an.body.includes(fy), ms.map(m => [m.to, m.subject]));
  check('el supervisor correcto recibe el aviso de la incidencia', nv && nv.to === 'comedor.bar@prov.com' && !!tokenOf(nv), ms.map(m => [m.to, m.subject]));
  check('Cantera no puede editar folios de otra planta', !call('inc.get', { folio: fy }, enfC).ok);
}

console.log('Bitácora');
const logRows = books[props.LOG_ID].getSheetByName('SYS_Bitacora').data;
check('registra inicios de sesión y cambios de usuarios', logRows.some(x => x[3] === 'login') && logRows.some(x => x[3] === 'usuario.crear') && logRows.some(x => x[3] === 'login.codigo.rechazado') && logRows.some(x => x[3] === 'login.codigo.incorrecto'));

console.log('Correo: Resend con respaldo de Gmail');
{
  const admM = admZ;
  const rs = sim.resend;
  let st = call('admin.mail.status', {}, admM).data;
  check('sin RESEND_API_KEY usa Gmail y lo indica', st.resend === false && /notificaciones@foodtrack\.com\.mx/.test(st.remitente));
  let mg = mails.length;
  r = call('admin.mail.test', { correo: 'prueba@ejemplo.com' }, admM, rid());
  check('la prueba sale por Gmail con el diseño de FoodTrack', r.ok && r.data.proveedor === 'Gmail' && mails.length === mg + 1 && /img\/logo\.png/.test(mails[mails.length - 1].htmlBody) && mails[mails.length - 1].name === 'FoodTrack', r);
  check('Enfermería no puede enviar pruebas', !call('admin.mail.test', { correo: 'x@ejemplo.com' }, enfZ, rid()).ok);
  check('la prueba valida el correo', !call('admin.mail.test', { correo: 'no-es-correo' }, admM, rid()).ok);
  r = call('admin.params.save', { clave: 'correo_responder_a', valor: 'mal' }, admM, rid());
  check('responder a: valida el correo', !r.ok);
  r = call('admin.params.save', { clave: 'correo_responder_a', valor: 'Servicios@Cliente.com' }, admM, rid());
  check('responder a: se guarda en Configuración', r.ok && r.data.valor === 'servicios@cliente.com', r);

  props.RESEND_API_KEY = 're_prueba_secreta';
  const n0 = rs.sent.length; mg = mails.length;
  r = call('admin.mail.test', { correo: 'prueba@ejemplo.com' }, admM, rid());
  const t = rs.sent[rs.sent.length - 1];
  check('con la clave sale por Resend con el remitente del dominio y responder a Servicios', r.ok && r.data.proveedor === 'Resend' && rs.sent.length === n0 + 1 && mails.length === mg &&
    t.from === 'FoodTrack <notificaciones@foodtrack.com.mx>' && t.reply_to === 'servicios@cliente.com' && t.headers.Authorization === 'Bearer re_prueba_secreta' && /img\/logo\.png/.test(t.html), [r, t && t.from]);

  const bz = { planta_id: 'PLT-JUV', servicio_id: 'SRV-JUV-05', detectada: nowL(), tipo_id: 'TIP-16', descripcion: 'Aviso por Resend' };
  const fz = call('inc.create', bz, enfZ, rid()).data.folio;
  const n1 = rs.sent.length;
  runQueue();
  const av = rs.sent.slice(n1).find(x => x.subject.includes(fz));
  check('el aviso de incidencia sale por Resend al supervisor con copia al coordinador, con enlace y asunto FoodTrack', av && av.to[0] === 'comedor.juv@prov.com' && av.cc[0] === 'coord@prov.com' &&
    /^FoodTrack · Nueva incidencia/.test(av.subject) && /proveedor\.html#t=/.test(av.text) && !!av.headers['Idempotency-Key'], av && av.subject);
  const n2 = rs.sent.length;
  vm.runInContext(`sendMail_({ to: 'x@ejemplo.com', subject: 'a', text: 'b', clave: 'misma' }); sendMail_({ to: 'x@ejemplo.com', subject: 'a', text: 'b', clave: 'misma' })`, ctx);
  check('la misma clave no duplica el correo en Resend', rs.sent.length === n2 + 1);

  rs.status = 500; mg = mails.length;
  r = call('admin.mail.test', { correo: 'prueba@ejemplo.com' }, admM, rid());
  rs.status = 200;
  st = call('admin.mail.status', {}, admM).data;
  check('si Resend falla, sale por Gmail y queda el error en el registro', r.ok && r.data.proveedor === 'Gmail' && mails.length === mg + 1 &&
    st.rows.some(x => x.proveedor === 'Resend' && x.estado === 'Error' && /500/.test(x.error)) && st.rows.some(x => x.estado === 'Enviado (respaldo)'), st.rows.slice(0, 3));

  vm.runInContext(`setProp_('MAIL_RESEND_CNT', JSON.stringify({ d: nowIso_().slice(0, 10), nd: 100, m: nowIso_().slice(0, 7), nm: 100 }))`, ctx);
  mg = mails.length; const n3 = rs.sent.length;
  r = call('admin.mail.test', { correo: 'prueba@ejemplo.com' }, admM, rid());
  check('al llegar a 100 en el día, usa Gmail', r.ok && r.data.proveedor === 'Gmail' && rs.sent.length === n3 && mails.length === mg + 1);
  st = call('admin.mail.status', {}, admM).data;
  check('el estado muestra envíos del día y el registro, sin exponer la clave', st.resend === true && st.resend_hoy === 100 && st.rows.length > 3 && !JSON.stringify(st).includes('re_prueba_secreta'));
  check('la clave no queda en ninguna hoja', !sheetText().includes('re_prueba_secreta'));
  check('el registro de correos no guarda los códigos de acceso', !st.rows.some(x => /\d{6}/.test(x.asunto)) && st.rows.some(x => x.asunto === 'Código de acceso'));
  delete props.RESEND_API_KEY;
}

console.log(`\n${pass} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
