import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, TABLES, clean, insert, update, transaction, loadAll, replaceAll, clearAll, setSettings, getSettings, backupTo, ValidationError } from './db.js';
import { parseWorkbook } from './importer.js';
import { exportWorkbook, exportPratica, exportPraticaPdf } from './exporter.js';
import { createPolizze } from './polizze/index.js';
import { logEvento, diffTesto, praticaNome, oggiItalia } from './eventi.js';
import { ask, assistantConfigured, assistantModel } from './assistant.js';
import { CATEGORIE_BENE } from '../public/js/calc.js';
import { createUpdater, RESTART_CODE } from './updater.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// In sviluppo legge il file .env (in Docker le variabili arrivano da docker-compose).
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env assente */ }
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const ALLEGATI_DIR = path.join(DATA_DIR, 'allegati');
const MAX_ALLEGATO = 25 * 1024 * 1024;
const polizze = createPolizze(path.join(DATA_DIR, 'polizze'));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
// Protezione DNS-rebinding: accetta solo questi Host (impostare ALLOWED_HOSTS=* per disattivare).
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS || 'localhost,127.0.0.1,[::1]').split(',').map((h) => h.trim().toLowerCase());

const db = openDb(path.join(DATA_DIR, 'crm.sqlite'));
const updater = createUpdater({
  appDir: ROOT,
  dataDir: DATA_DIR,
  beforeApply: () => backupTo(db, path.join(BACKUP_DIR, `pre-update-${stamp()}.sqlite`)).then(() => pruneBackups('pre-update-', 5)),
});

const VENDOR = { '/vendor/preact.js': path.join(ROOT, 'node_modules/htm/preact/standalone.module.js') };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
};

class HttpError extends Error {
  constructor(status, msg) {
    super(msg);
    this.status = status;
  }
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': isBuf ? 'application/octet-stream' : typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(payload);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'File troppo grande'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, 2 * 1024 * 1024);
  try {
    return JSON.parse(buf.toString('utf8') || '{}');
  } catch {
    throw new ValidationError('JSON non valido');
  }
}

const fmtDate = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

function pruneBackups(prefix, keep) {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith(prefix)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - keep))) fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
}

async function autoBackup() {
  try {
    const hasData = db.prepare('SELECT (SELECT COUNT(*) FROM clienti) + (SELECT COUNT(*) FROM pratiche) AS n').get().n > 0;
    if (!hasData) return;
    await backupTo(db, path.join(BACKUP_DIR, `auto-${stamp()}.sqlite`));
    pruneBackups('auto-', 14);
  } catch (e) {
    console.error('Backup automatico fallito:', e.message);
  }
}

function savePratica(body, id) {
  const { extra, ...fields } = body;
  return transaction(db, () => {
    const row = clean('pratiche', fields, !!id);
    const before = id ? db.prepare('SELECT * FROM pratiche WHERE id = ?').get(id) : null;
    if (id) {
      if (!before) throw new HttpError(404, 'Pratica non trovata');
      update(db, 'pratiche', id, row);
    } else {
      id = insert(db, 'pratiche', row);
    }
    const after = db.prepare('SELECT * FROM pratiche WHERE id = ?').get(id);
    const diff = before ? diffTesto('pratiche', before, row) : '';
    if (!before) logEvento(db, { cliente_id: after.cliente_id, pratica_id: id, tipo: 'pratica', testo: `Pratica creata: ${praticaNome(after)}` });
    else if (diff) logEvento(db, { cliente_id: after.cliente_id, pratica_id: id, tipo: 'pratica', testo: `Pratica ${praticaNome(after)} · ${diff}` });
    if (Array.isArray(extra)) {
      db.prepare('DELETE FROM pratica_extra WHERE pratica_id = ?').run(id);
      for (const e of extra) insert(db, 'pratica_extra', clean('pratica_extra', { ...e, pratica_id: id }));
    }
    // I file dell'offerta seguono la pratica se cambia cliente; senza cliente tornano documenti del cliente precedente.
    if (before && before.cliente_id !== after.cliente_id) {
      if (after.cliente_id) db.prepare('UPDATE allegati SET cliente_id = ? WHERE pratica_id = ?').run(after.cliente_id, id);
      else db.prepare('UPDATE allegati SET pratica_id = NULL WHERE pratica_id = ?').run(id);
    }
    return {
      pratica: after,
      extra: db.prepare('SELECT * FROM pratica_extra WHERE pratica_id = ?').all(id),
      cliente: clienteRow(after.cliente_id),
    };
  });
}

const clienteRow = (id) => (id ? db.prepare('SELECT * FROM clienti WHERE id = ?').get(id) ?? null : null);

/** Nome file sicuro da mostrare/scaricare (niente percorsi o caratteri di controllo). */
const safeName = (s) => (String(s || '').replace(/[\u0000-\u001f\u007f/\\]+/g, '_').trim().slice(0, 200) || 'file');

const FIRME = [['application/pdf', '%PDF-'], ['image/png', '\x89PNG'], ['image/jpeg', '\xff\xd8\xff'], ['image/gif', 'GIF8'], ['image/webp', 'RIFF']];
/** Tipo del file letto dai primi byte; null se non è un PDF o un'immagine. */
function tipoAnteprima(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(12);
  fs.readSync(fd, head, 0, 12, 0);
  fs.closeSync(fd);
  const s = head.toString('latin1');
  const t = FIRME.find(([, sig]) => s.startsWith(sig))?.[0] ?? null;
  return t === 'image/webp' && s.slice(8, 12) !== 'WEBP' ? null : t;
}

async function allegati(req, res, url, id) {
  const m = req.method;
  if (m === 'POST' && id === undefined) {
    const clienteId = Number(url.searchParams.get('cliente_id'));
    if (!clienteRow(clienteId)) throw new HttpError(404, 'Cliente non trovato');
    // Con pratica_id il file è l'offerta di quella pratica (che deve essere dello stesso cliente).
    const praticaId = url.searchParams.get('pratica_id') ? Number(url.searchParams.get('pratica_id')) : null;
    if (praticaId !== null && !db.prepare('SELECT 1 FROM pratiche WHERE id = ? AND cliente_id = ?').get(praticaId, clienteId)) {
      throw new HttpError(404, 'Pratica non trovata per questo cliente');
    }
    const nome = safeName(decodeURIComponent(req.headers['x-filename'] || ''));
    const buf = await readBody(req, MAX_ALLEGATO);
    if (!buf.length) throw new ValidationError('File vuoto');
    fs.mkdirSync(ALLEGATI_DIR, { recursive: true });
    const file = crypto.randomUUID();
    fs.writeFileSync(path.join(ALLEGATI_DIR, file), buf);
    const mime = String(req.headers['content-type'] || 'application/octet-stream').slice(0, 100);
    const newId = Number(db.prepare('INSERT INTO allegati (cliente_id, pratica_id, nome, mime, dimensione, file, creato) VALUES (?, ?, ?, ?, ?, ?, ?)').run(clienteId, praticaId, nome, mime, buf.length, file, new Date().toISOString()).lastInsertRowid);
    logEvento(db, { cliente_id: clienteId, pratica_id: praticaId, tipo: 'allegato', testo: `${praticaId ? 'Offerta allegata alla pratica' : 'Allegato aggiunto'}: ${nome}` });
    const row = db.prepare('SELECT id, cliente_id, pratica_id, nome, mime, dimensione, creato FROM allegati WHERE id = ?').get(newId);
    return send(res, 201, { allegato: row, cliente: clienteRow(clienteId) });
  }
  const row = id !== undefined ? db.prepare('SELECT * FROM allegati WHERE id = ?').get(id) : null;
  if (!row) throw new HttpError(404, 'Allegato non trovato');
  if (m === 'GET') {
    const full = path.join(ALLEGATI_DIR, row.file);
    if (!fs.existsSync(full)) throw new HttpError(404, 'File non trovato sul disco');
    const ascii = row.nome.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    // Anteprima nel CRM solo per PDF e immagini riconosciuti dal contenuto (non dal nome): mai HTML o script.
    const tipo = url.searchParams.get('inline') ? tipoAnteprima(full) : null;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      ...(tipo ? { 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'" } : {}),
      'Content-Type': tipo || 'application/octet-stream',
      'Content-Length': fs.statSync(full).size,
      'Content-Disposition': `${tipo ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(row.nome)}`,
      'Cache-Control': 'no-store',
    });
    return fs.createReadStream(full).pipe(res);
  }
  if (m === 'DELETE') {
    db.prepare('DELETE FROM allegati WHERE id = ?').run(id);
    fs.rmSync(path.join(ALLEGATI_DIR, row.file), { force: true });
    logEvento(db, { cliente_id: row.cliente_id, tipo: 'allegato', testo: `Allegato rimosso: ${row.nome}` });
    return send(res, 200, { ok: true, cliente: clienteRow(row.cliente_id) });
  }
  throw new HttpError(405, 'Metodo non consentito');
}

// Preventivatore polizze: i file Excel originali vengono caricati dall'utente e restano nella cartella dati.
async function polizzeApi(req, res, m, tipo, azione) {
  if (!tipo) {
    if (m === 'GET') return send(res, 200, polizze.stato());
    if (m === 'POST') {
      const nome = safeName(decodeURIComponent(req.headers['x-filename'] || ''));
      const buf = await readBody(req, 20 * 1024 * 1024);
      try {
        const id = polizze.salva(nome, buf);
        return send(res, 200, { id, stato: polizze.stato() });
      } catch (e) {
        throw new HttpError(e.status || 500, e.message);
      }
    }
  }
  if (!/^[BC]\d$/.test(tipo || '')) throw new HttpError(404, 'Preventivatore non trovato');
  if (m === 'DELETE' && !azione) {
    polizze.elimina(tipo);
    return send(res, 200, polizze.stato());
  }
  if (m === 'GET' && !azione) {
    const s = polizze.schema(tipo);
    if (!s) throw new HttpError(404, 'File del preventivatore non caricato');
    return send(res, 200, s);
  }
  if (m === 'POST' && azione === 'calcola') {
    const { valori, documento } = await readJson(req);
    const r = polizze.calcola(tipo, valori && typeof valori === 'object' ? valori : {}, typeof documento === 'string' ? documento : null);
    if (!r) throw new HttpError(404, 'File del preventivatore non caricato');
    return send(res, 200, r);
  }
  throw new HttpError(405, 'Metodo non consentito');
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // dopo "api"
  const [resource, idRaw] = parts;
  const id = /^\d+$/.test(idRaw ?? '') ? Number(idRaw) : undefined;
  if (idRaw !== undefined && id === undefined && resource !== 'update' && resource !== 'polizze') throw new HttpError(400, 'ID non valido');
  const m = req.method;

  // Le richieste che modificano dati devono avere l'header custom: un sito esterno non può inviarlo senza CORS (anti-CSRF).
  if (m !== 'GET' && req.headers['x-crm'] !== '1') throw new HttpError(403, 'Richiesta non autorizzata');

  if (resource === 'health' && m === 'GET') return send(res, 200, { ok: true, sha: updater.status().running.sha });
  if (resource === 'data' && m === 'GET') return send(res, 200, loadAll(db));

  if (resource === 'allegati') return allegati(req, res, url, id);

  if (resource === 'eventi') {
    if (m === 'GET') {
      const cid = Number(url.searchParams.get('cliente_id'));
      return send(res, 200, db.prepare('SELECT * FROM eventi WHERE cliente_id = ? ORDER BY ts DESC, id DESC LIMIT 300').all(cid));
    }
    if (m === 'POST') {
      const { cliente_id, tipo, testo } = await readJson(req);
      if (!clienteRow(cliente_id)) throw new HttpError(404, 'Cliente non trovato');
      if (!['chiamata', 'nota'].includes(tipo)) throw new ValidationError('Tipo evento non valido');
      const t = String(testo ?? '').trim().slice(0, 2000);
      logEvento(db, { cliente_id, tipo, testo: tipo === 'chiamata' ? `Chiamata effettuata${t ? `: ${t}` : ''}` : t || 'Nota' });
      return send(res, 201, { cliente: clienteRow(cliente_id) });
    }
  }

  if (resource === 'assistente') {
    if (m === 'GET') return send(res, 200, { configured: assistantConfigured(), model: assistantModel });
    if (m === 'POST') {
      const { messages } = await readJson(req);
      try {
        return send(res, 200, await ask(db, messages));
      } catch (e) {
        if (e.status) throw e;
        console.error('Assistente:', e.message);
        throw new HttpError(502, e.name === 'TimeoutError' ? 'Il servizio AI non ha risposto in tempo' : e.message);
      }
    }
  }

  if (resource === 'update') {
    if (m === 'GET') {
      const st = updater.status();
      const stale = !st.checkedAt || Date.now() - Date.parse(st.checkedAt) > 30 * 60 * 1000;
      return send(res, 200, stale ? await updater.check() : st);
    }
    if (m === 'POST' && idRaw === 'check') return send(res, 200, await updater.check());
    if (m === 'POST' && idRaw === undefined) {
      const r = await updater.apply();
      send(res, 200, { ok: true, ...r });
      // Il launcher rilancia il server sulla nuova versione.
      setTimeout(() => server.close(() => { db.close(); process.exit(RESTART_CODE); }), 300);
      return;
    }
  }

  if (resource === 'settings' && m === 'PUT') {
    setSettings(db, await readJson(req));
    return send(res, 200, getSettings(db));
  }

  if (resource === 'obiettivi' && m === 'PUT') {
    const { anno, mese, importo } = await readJson(req);
    if (!Number.isInteger(anno) || !Number.isInteger(mese) || mese < 0 || mese > 12) throw new ValidationError('Anno/mese non validi');
    if (importo === null || importo === '') db.prepare('DELETE FROM obiettivi WHERE anno = ? AND mese = ?').run(anno, mese);
    else {
      if (!Number.isFinite(Number(importo))) throw new ValidationError('Importo non valido');
      db.prepare('INSERT INTO obiettivi (anno, mese, importo) VALUES (?, ?, ?) ON CONFLICT(anno, mese) DO UPDATE SET importo = excluded.importo').run(anno, mese, Number(importo));
    }
    return send(res, 200, db.prepare('SELECT * FROM obiettivi ORDER BY anno, mese').all());
  }

  if (resource === 'obiettivi_beni' && m === 'PUT') {
    const { anno, categoria = '', importo } = await readJson(req);
    if (!Number.isInteger(anno) || anno < 2000 || anno > 2100) throw new ValidationError('Anno non valido');
    if (categoria !== '' && !CATEGORIE_BENE.includes(categoria)) throw new ValidationError('Settore non valido');
    if (importo === null || importo === '') db.prepare('DELETE FROM obiettivi_beni WHERE anno = ? AND categoria = ?').run(anno, categoria);
    else {
      if (!Number.isFinite(Number(importo)) || Number(importo) < 0) throw new ValidationError('Importo non valido');
      db.prepare('INSERT INTO obiettivi_beni (anno, categoria, importo) VALUES (?, ?, ?) ON CONFLICT(anno, categoria) DO UPDATE SET importo = excluded.importo').run(anno, categoria, Number(importo));
    }
    return send(res, 200, db.prepare('SELECT * FROM obiettivi_beni ORDER BY anno, categoria').all());
  }

  if (resource === 'import' && m === 'POST') {
    const buf = await readBody(req, 40 * 1024 * 1024);
    if (!buf.length) throw new ValidationError('Nessun file ricevuto');
    const settings = getSettings(db);
    let parsed;
    try {
      parsed = parseWorkbook(buf, { quotaMercurio: settings.quota_mercurio, quotaAgente: settings.quota_agente });
    } catch (e) {
      throw new ValidationError(`File Excel non leggibile: ${e.message}`);
    }
    if (url.searchParams.get('mode') !== 'replace') return send(res, 200, { preview: true, summary: parsed.summary });
    const backup = await backupTo(db, path.join(BACKUP_DIR, `pre-import-${stamp()}.sqlite`));
    pruneBackups('pre-import-', 10);
    replaceAll(db, parsed.data);
    return send(res, 200, { imported: true, summary: parsed.summary, backup: path.basename(backup) });
  }

  // Eliminazione di tutti i dati: richiede la parola di conferma; prima salva database e allegati nei backup.
  if (resource === 'reset' && m === 'POST') {
    const { conferma } = await readJson(req);
    if (conferma !== 'ELIMINA') throw new ValidationError('Conferma mancante');
    const t = stamp();
    const backup = await backupTo(db, path.join(BACKUP_DIR, `pre-reset-${t}.sqlite`));
    if (fs.existsSync(ALLEGATI_DIR)) fs.renameSync(ALLEGATI_DIR, path.join(BACKUP_DIR, `allegati-pre-reset-${t}`));
    clearAll(db);
    console.log(`Dati del CRM eliminati (backup: ${path.basename(backup)})`);
    return send(res, 200, { ok: true, backup: path.basename(backup) });
  }

  if (resource === 'polizze') return polizzeApi(req, res, m, idRaw, parts[2]);

  // Export di una pratica: /export = Excel, /export?formato=pdf = PDF.
  if (resource === 'pratiche' && id !== undefined && parts[2] === 'export' && m === 'GET') {
    const p = db.prepare('SELECT * FROM pratiche WHERE id = ?').get(id);
    if (!p) throw new HttpError(404, 'Pratica non trovata');
    const cliente = clienteRow(p.cliente_id);
    const extras = db.prepare('SELECT * FROM pratica_extra WHERE pratica_id = ?').all(id);
    const nome = `pratica-${p.numero || id}-${cliente?.ragione_sociale ?? ''}`.replace(/[^\w.-]+/g, '-').replace(/-+$/, '').slice(0, 80);
    if (url.searchParams.get('formato') === 'pdf') {
      return send(res, 200, exportPraticaPdf(p, cliente, extras), { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${nome}.pdf"` });
    }
    return send(res, 200, exportPratica(p, cliente, extras), {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nome}.xlsx"`,
    });
  }

  if (resource === 'export' && m === 'GET') {
    return send(res, 200, exportWorkbook(loadAll(db)), {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="crm-export-${stamp().slice(0, 10)}.xlsx"`,
    });
  }

  if (resource === 'backup' && m === 'GET') {
    const file = await backupTo(db, path.join(BACKUP_DIR, `download-${stamp()}.sqlite`));
    const buf = fs.readFileSync(file);
    fs.rmSync(file, { force: true });
    return send(res, 200, buf, { 'Content-Disposition': `attachment; filename="crm-backup-${stamp().slice(0, 10)}.sqlite"` });
  }

  if (resource === 'pratiche' && (m === 'POST' || m === 'PUT')) {
    return send(res, m === 'POST' ? 201 : 200, savePratica(await readJson(req), id));
  }

  if (TABLES[resource] && resource !== 'pratica_extra') {
    const get = (rid) => db.prepare(`SELECT * FROM ${resource} WHERE id = ?`).get(rid);
    if (m === 'POST' && id === undefined) {
      const row = clean(resource, await readJson(req));
      if (resource === 'clienti') row.ultimo_aggiornamento = oggiItalia();
      const created = get(insert(db, resource, row));
      if (resource === 'clienti') logEvento(db, { cliente_id: created.id, tipo: 'modifica', testo: 'Cliente creato' });
      if (resource === 'attivita') logEvento(db, { cliente_id: created.cliente_id, tipo: 'attivita', testo: `Attività pianificata per il ${fmtDate(created.data)}: ${created.titolo}` });
      return send(res, 201, resource === 'clienti' ? clienteRow(created.id) : created);
    }
    const before = id !== undefined ? get(id) : null;
    if (id !== undefined && !before) throw new HttpError(404, 'Elemento non trovato');
    if (m === 'GET' && id !== undefined) return send(res, 200, before);
    if (m === 'PUT' && id !== undefined) {
      const row = clean(resource, await readJson(req), true);
      delete row.ultimo_aggiornamento; // gestita dal server
      update(db, resource, id, row);
      const after = get(id);
      if (resource === 'clienti') {
        const diff = diffTesto('clienti', before, row);
        if (diff) logEvento(db, { cliente_id: id, tipo: 'modifica', testo: diff });
      }
      if (resource === 'attivita' && after.cliente_id) {
        const testo = before.completata !== after.completata ? `Attività ${after.completata ? 'completata' : 'riaperta'}: ${after.titolo}` : `Attività modificata: ${after.titolo}`;
        logEvento(db, { cliente_id: after.cliente_id, tipo: 'attivita', testo });
      }
      return send(res, 200, resource === 'clienti' ? clienteRow(id) : after);
    }
    if (m === 'DELETE' && id !== undefined) {
      const files = resource === 'clienti' ? db.prepare('SELECT file FROM allegati WHERE cliente_id = ?').all(id) : [];
      try {
        db.prepare(`DELETE FROM ${resource} WHERE id = ?`).run(id);
      } catch (e) {
        if (/FOREIGN KEY/i.test(e.message)) throw new HttpError(409, 'Impossibile eliminare: ci sono pratiche collegate a questo cliente');
        throw e;
      }
      for (const f of files) fs.rmSync(path.join(ALLEGATI_DIR, f.file), { force: true });
      if (resource === 'pratiche') logEvento(db, { cliente_id: before.cliente_id, tipo: 'pratica', testo: `Pratica eliminata: ${praticaNome(before)}` });
      if (resource === 'attivita' && before.cliente_id) logEvento(db, { cliente_id: before.cliente_id, tipo: 'attivita', testo: `Attività eliminata: ${before.titolo}` });
      return send(res, 200, { ok: true });
    }
  }
  throw new HttpError(404, 'Risorsa non trovata');
}

function serveStatic(req, res, url) {
  let file = VENDOR[url.pathname];
  if (!file) {
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    file = path.resolve(PUBLIC, `.${rel}`);
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Vietato');
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      // SPA: le rotte sconosciute senza estensione tornano alla pagina principale.
      if (!path.extname(url.pathname)) return serveStatic(req, res, new URL('/', url));
      return send(res, 404, 'Non trovato');
    }
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const host = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  if (!ALLOWED_HOSTS.includes('*') && !ALLOWED_HOSTS.includes(host)) return send(res, 403, 'Host non consentito');
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET') serveStatic(req, res, url);
    else send(res, 405, 'Metodo non consentito');
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Errore interno del server' : e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`CRM avviato su http://localhost:${PORT} (dati in ${DATA_DIR})`);
  autoBackup();
  setInterval(autoBackup, 24 * 60 * 60 * 1000).unref();
  setTimeout(() => updater.check(), 10000).unref();
  setInterval(() => updater.check(), 6 * 60 * 60 * 1000).unref();
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
