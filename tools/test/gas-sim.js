/* Simulación en memoria de los servicios de Google Apps Script para probar el backend en Node. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

let clockOffset = 0;
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + clockOffset); }
  static now() { return RealDate.now() + clockOffset; }
}

function makeSheet(name) {
  const s = { name, data: [], frozen: 0 };
  const width = () => Math.max(0, ...s.data.map(r => r.length));
  s.getLastRow = () => s.data.length;
  s.getLastColumn = () => width();
  s.getMaxRows = () => Math.max(1000, s.data.length);
  s.setFrozenRows = n => { s.frozen = n; };
  // Como Sheets: un apóstrofo inicial fuerza texto y no se guarda; 'aaaa-mm-dd' sin apóstrofo se vuelve fecha.
  s.written = [];   // todo lo que el backend mandó escribir, tal cual (para revisar el apóstrofo de texto)
  const cell = val => { if (val instanceof RealDate) return val; const t = String(val); s.written.push(t); if (t[0] === "'") return t.slice(1); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return new FakeDate(t + 'T00:00:00-06:00'); if (/^\d{4}-\d{2}$/.test(t)) return new FakeDate(t + '-01T00:00:00-06:00'); return t; };
  s.appendRow = row => { s.data.push(row.map(cell)); };
  s.deleteRow = r => { s.data.splice(r - 1, 1); };
  s.getRange = (r, c, nr = 1, nc = 1) => { const rg = {
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (s.data[r - 1 + i] || [])[c - 1 + j] ?? '')),
    setValues: v => {
      v.forEach((row, i) => {
        while (s.data.length < r + i) s.data.push([]);
        row.forEach((val, j) => { s.data[r - 1 + i][c - 1 + j] = cell(val); });
      });
      return rg;
    },
    setFontWeight() { return rg; },
    setNumberFormat() { return rg; }
  }; return rg; };
  return s;
}
const books = {};
function makeBook(name) {
  const id = 'ss_' + Object.keys(books).length;
  const b = { id, name, sheets: [makeSheet('Hoja 1')] };
  b.getId = () => id;
  b.getUrl = () => 'https://docs.google.com/spreadsheets/d/' + id;
  b.setSpreadsheetTimeZone = () => {};
  b.getSheetByName = n => b.sheets.find(s => s.name === n) || null;
  b.insertSheet = n => { const s = makeSheet(n); b.sheets.push(s); return s; };
  b.getSheets = () => b.sheets;
  b.deleteSheet = s => { b.sheets = b.sheets.filter(x => x !== s); };
  books[id] = b;
  return b;
}

const drive = {};   // archivos guardados en la "carpeta" simulada
const folders = {};
const props = {};
const cache = {};
const mails = [];   // correos enviados
const mailQuota = { n: 100 };
const triggers = [];
const mailFail = { on: false };
const resend = { sent: [], status: 200, keys: {} };   // llamadas simuladas a la API de Resend
const ctx = {
  Date: FakeDate, JSON, Math, console: { log() {}, error() {} }, String, Number, Object, Array, RegExp, Error,
  SpreadsheetApp: { create: makeBook, openById: id => books[id] },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); } }) },
  CacheService: { getScriptCache: () => ({
    get: k => (cache[k] && cache[k].exp > FakeDate.now() ? cache[k].v : null),
    put: (k, v, ttl) => { cache[k] = { v, exp: FakeDate.now() + ttl * 1000 }; },
    remove: k => { delete cache[k]; },
    removeAll: ks => ks.forEach(k => delete cache[k])
  }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, s) => [...crypto.createHash(alg).update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)),
    base64EncodeWebSafe: bytes => Buffer.from(bytes.map(b => b & 0xff)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    formatDate: d => new RealDate(d.getTime() - 6 * 3600e3).toISOString().slice(0, 19) + '-06:00',
    parseDate: s => new RealDate(s + ':00-06:00'),
    base64Decode: s => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('bad'); return [...Buffer.from(s, 'base64')].map(b => (b > 127 ? b - 256 : b)); },
    base64Encode: bytes => Buffer.from(bytes.map(b => b & 0xff)).toString('base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name, getBytes: () => bytes })
  },
  DriveApp: {
    createFolder: name => { const id = 'fld_' + Object.keys(folders).length; const f = { id, name, getId: () => id, getUrl: () => 'https://drive.google.com/drive/folders/' + id, setDescription() { return f; },
      createFile: blob => { const fid = 'file_' + Object.keys(drive).length; drive[fid] = { ...blob, folder: id, shared: false }; return { getId: () => fid }; } };
      folders[id] = f; return f; },
    getFolderById: id => { if (!folders[id]) throw new Error('no folder'); return folders[id]; },
    getFileById: id => { if (!drive[id]) throw new Error('no file'); return { getBlob: () => ({ getBytes: () => drive[id].bytes }), setTrashed: v => { drive[id].trashed = !!v; } }; }
  },
  MailApp: {
    getRemainingDailyQuota: () => mailQuota.n,
    sendEmail: o => { if (mailFail.on) throw new Error('Servicio de correo no disponible'); mailQuota.n -= o.to.split(',').length + (o.cc ? o.cc.split(',').length : 0); mails.push(o); }
  },
  UrlFetchApp: {
    fetch: (url, o) => {
      const body = JSON.parse(o.payload), key = o.headers['Idempotency-Key'];
      const reply = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
      if (url !== 'https://api.resend.com/emails') return reply(404, { message: 'not found' });
      if (resend.status !== 200) return reply(resend.status, { name: 'application_error', message: 'Falla simulada' });
      if (key && resend.keys[key]) return reply(200, { id: resend.keys[key] });   // misma clave: no se duplica
      const id = 'rs_' + resend.sent.length;
      if (key) resend.keys[key] = id;
      resend.sent.push({ ...body, headers: o.headers, id });
      return reply(200, { id });
    }
  },
  ScriptApp: { getProjectTriggers: () => triggers.map(h => ({ getHandlerFunction: () => h })),
    newTrigger: h => { const b = { timeBased: () => b, everyMinutes: () => b, everyHours: () => b, atHour: () => b, everyDays: () => b, inTimezone: () => b, create: () => { triggers.push(h); } }; return b; } },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ content: s, setMimeType() { return this; } }) }
};
vm.createContext(ctx);
const dir = path.join(__dirname, '..', '..', 'backend');
for (const f of ['Config.gs', 'Schema.gs', 'Db.gs', 'Auth.gs', 'Bitacora.gs', 'Incidencias.gs', 'Evidencias.gs', 'Proveedor.gs', 'Notificaciones.gs', 'Correo.gs', 'Auditoria.gs', 'Encuesta.gs', 'Evaluacion.gs', 'Reportes.gs', 'Api.gs', 'Setup.gs', 'Seed.gs']) {
  vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
}


/** Último código enviado a un correo (lo que la persona leería en su bandeja). */
const codeFor = email => {
  const m = mails.filter(x => x.to === email.toLowerCase()).pop();
  return m ? /es (\d{6})/.exec(m.subject)[1] : null;
};
function post(body) {
  vm.runInContext('DB_CACHE_ = {main: DB_CACHE_.main, log: DB_CACHE_.log}', ctx);
  return ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).content;
}
module.exports = { resend, triggers, mailFail, ctx, vm, books, props, drive, folders, cache, mails, mailQuota, codeFor, post, advance: ms => { clockOffset += ms; } };
