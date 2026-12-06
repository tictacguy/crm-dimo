import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, TABLES, clean, insert, update, transaction, loadAll, replaceAll, setSettings, getSettings, backupTo, ValidationError } from './db.js';
import { parseWorkbook } from './importer.js';
import { exportWorkbook } from './exporter.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
// Protezione DNS-rebinding: accetta solo questi Host (impostare ALLOWED_HOSTS=* per disattivare).
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS || 'localhost,127.0.0.1,[::1]').split(',').map((h) => h.trim().toLowerCase());

const db = openDb(path.join(DATA_DIR, 'crm.sqlite'));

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
    if (id) {
      if (!db.prepare('SELECT 1 FROM pratiche WHERE id = ?').get(id)) throw new HttpError(404, 'Pratica non trovata');
      update(db, 'pratiche', id, row);
    } else {
      id = insert(db, 'pratiche', row);
    }
    if (Array.isArray(extra)) {
      db.prepare('DELETE FROM pratica_extra WHERE pratica_id = ?').run(id);
      for (const e of extra) insert(db, 'pratica_extra', clean('pratica_extra', { ...e, pratica_id: id }));
    }
    return {
      pratica: db.prepare('SELECT * FROM pratiche WHERE id = ?').get(id),
      extra: db.prepare('SELECT * FROM pratica_extra WHERE pratica_id = ?').all(id),
    };
  });
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // dopo "api"
  const [resource, idRaw] = parts;
  const id = idRaw !== undefined ? Number(idRaw) : undefined;
  if (idRaw !== undefined && !Number.isInteger(id)) throw new HttpError(400, 'ID non valido');
  const m = req.method;

  // Le richieste che modificano dati devono avere l'header custom: un sito esterno non può inviarlo senza CORS (anti-CSRF).
  if (m !== 'GET' && req.headers['x-crm'] !== '1') throw new HttpError(403, 'Richiesta non autorizzata');

  if (resource === 'health' && m === 'GET') return send(res, 200, { ok: true });
  if (resource === 'data' && m === 'GET') return send(res, 200, loadAll(db));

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
    if (m === 'POST' && id === undefined) {
      const newId = insert(db, resource, clean(resource, await readJson(req)));
      return send(res, 201, db.prepare(`SELECT * FROM ${resource} WHERE id = ?`).get(newId));
    }
    if (id !== undefined && !db.prepare(`SELECT 1 FROM ${resource} WHERE id = ?`).get(id)) throw new HttpError(404, 'Elemento non trovato');
    if (m === 'PUT' && id !== undefined) {
      update(db, resource, id, clean(resource, await readJson(req), true));
      return send(res, 200, db.prepare(`SELECT * FROM ${resource} WHERE id = ?`).get(id));
    }
    if (m === 'DELETE' && id !== undefined) {
      try {
        db.prepare(`DELETE FROM ${resource} WHERE id = ?`).run(id);
      } catch (e) {
        if (/FOREIGN KEY/i.test(e.message)) throw new HttpError(409, 'Impossibile eliminare: ci sono pratiche collegate a questo cliente');
        throw e;
      }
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
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
