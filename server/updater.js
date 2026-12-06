// Aggiornamento automatico dal repository GitHub pubblico.
// La versione in esecuzione si identifica con gli hash git (blob/tree) dei file dell'app: così il confronto
// con il branch main funziona sia se il CRM è stato installato da clone, sia da zip.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const REPO = 'tictacguy/crm-dimo';
export const BRANCH = 'main';
/** Percorsi (alla radice del repo) che compongono l'app eseguita nel container. */
export const TRACKED = ['server', 'public', 'package.json', 'package-lock.json'];
export const RESTART_CODE = 75;

const run = promisify(execFile);
const UA = { 'User-Agent': 'dimo-crm-updater', Accept: 'application/vnd.github+json' };

const sha1 = (type, buf) => crypto.createHash('sha1').update(`${type} ${buf.length}\0`).update(buf).digest();

/** Hash git di un file o di una cartella (stesso algoritmo di `git hash-object` / `git write-tree`). */
export function gitHash(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return sha1('blob', fs.readFileSync(p));
  const entries = fs.readdirSync(p, { withFileTypes: true })
    .filter((e) => (e.isFile() || e.isDirectory()) && e.name !== '.DS_Store')
    .map((e) => ({ name: e.name, dir: e.isDirectory(), hash: gitHash(path.join(p, e.name)) }))
    .filter((e) => !e.dir || e.hash) // git non registra cartelle vuote
    .sort((a, b) => Buffer.compare(Buffer.from(a.name + (a.dir ? '/' : '')), Buffer.from(b.name + (b.dir ? '/' : ''))));
  if (!entries.length) return null;
  const body = Buffer.concat(entries.map((e) => Buffer.concat([Buffer.from(`${e.dir ? '40000' : '100644'} ${e.name}\0`), e.hash])));
  return sha1('tree', body);
}

export function localHashes(appDir) {
  return Object.fromEntries(TRACKED.map((t) => [t, fs.existsSync(path.join(appDir, t)) ? gitHash(path.join(appDir, t))?.toString('hex') : null]));
}

async function gh(url) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${url}`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GitHub non raggiungibile (${res.status})`);
  return res.json();
}

/** Ultimo commit di main e hash dei percorsi tracciati. */
export async function remoteVersion() {
  const commit = await gh(`/commits/${BRANCH}`);
  const tree = await gh(`/git/trees/${commit.commit.tree.sha}`);
  const hashes = Object.fromEntries(TRACKED.map((t) => [t, tree.tree.find((e) => e.path === t)?.sha ?? null]));
  return { sha: commit.sha, message: commit.commit.message.split('\n')[0], date: commit.commit.committer?.date, hashes };
}

const sameHashes = (a, b) => TRACKED.every((t) => a[t] === b[t]);

export function createUpdater({ appDir, dataDir, beforeApply, log = console }) {
  const updatesDir = path.join(dataDir, 'app');
  const currentFile = path.join(updatesDir, 'current.json');
  const local = localHashes(appDir);
  let state = { checkedAt: null, latest: null, available: false, error: null, applying: false };

  const running = () => {
    try {
      const cur = JSON.parse(fs.readFileSync(currentFile, 'utf8'));
      if (path.resolve(cur.dir) === path.resolve(appDir)) return { source: 'aggiornamento', sha: cur.sha, message: cur.message, date: cur.date };
    } catch { /* nessun aggiornamento applicato */ }
    return { source: 'installazione', sha: null };
  };

  async function check() {
    try {
      const latest = await remoteVersion();
      state = { ...state, checkedAt: new Date().toISOString(), latest, available: !sameHashes(local, latest.hashes), error: null };
    } catch (e) {
      state = { ...state, checkedAt: new Date().toISOString(), error: e.message };
    }
    return status();
  }

  const status = () => ({
    running: running(),
    available: state.available,
    latest: state.latest && { sha: state.latest.sha, message: state.latest.message, date: state.latest.date },
    checkedAt: state.checkedAt,
    error: state.error,
    applying: state.applying,
  });

  /** Scarica il commit, installa le dipendenze e lo attiva. Il riavvio lo esegue il launcher. */
  async function apply() {
    if (state.applying) throw Object.assign(new Error('Aggiornamento già in corso'), { status: 409 });
    if (!state.latest || !state.available) await check();
    if (!state.available) throw Object.assign(new Error('Nessun aggiornamento disponibile'), { status: 409 });
    const { sha, message, date, hashes } = state.latest;
    state.applying = true;
    const dir = path.join(updatesDir, sha);
    const tmp = `${dir}.tmp`;
    const tgz = path.join(updatesDir, `${sha}.tar.gz`);
    try {
      fs.mkdirSync(updatesDir, { recursive: true });
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp, { recursive: true });
      const res = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${sha}`, { headers: UA, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`Download fallito (${res.status})`);
      fs.writeFileSync(tgz, Buffer.from(await res.arrayBuffer()));
      await run('tar', ['-xzf', tgz, '-C', tmp, '--strip-components=1']);
      if (!sameHashes(localHashes(tmp), hashes)) throw new Error('Il pacchetto scaricato non corrisponde al commit atteso');
      await run('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: tmp, timeout: 300000 });
      await run(process.execPath, ['--check', path.join(tmp, 'server', 'index.js')]);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      await beforeApply?.();
      const prev = running();
      fs.writeFileSync(currentFile, JSON.stringify({ sha, message, date, dir, appliedAt: new Date().toISOString(), previous: prev.sha ? path.join(updatesDir, prev.sha) : null }, null, 2));
      // Pulizia: tiene solo la versione nuova e quella in esecuzione (per un eventuale ritorno indietro).
      for (const f of fs.readdirSync(updatesDir)) {
        const full = path.join(updatesDir, f);
        if (full !== dir && path.resolve(full) !== path.resolve(appDir) && !f.endsWith('.json')) fs.rmSync(full, { recursive: true, force: true });
      }
      log.log(`Aggiornamento ${sha.slice(0, 7)} installato: riavvio`);
      return { sha, message };
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw Object.assign(new Error(`Aggiornamento non riuscito: ${e.message}`), { status: 502 });
    } finally {
      fs.rmSync(tgz, { force: true });
      state.applying = false;
    }
  }

  return { check, status, apply, local };
}
