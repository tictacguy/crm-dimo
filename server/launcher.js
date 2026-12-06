// Avvia il server scegliendo la versione: quella installata con l'immagine Docker oppure l'ultimo
// aggiornamento scaricato (DATA_DIR/app/current.json). Se il server chiede un riavvio (dopo un
// aggiornamento) lo rilancia; se una versione aggiornata non parte, torna a quella dell'immagine.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localHashes, RESTART_CODE } from './updater.js';

const BAKED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(BAKED, 'data'));
const APP_DIR = path.join(DATA_DIR, 'app');
const CURRENT = path.join(APP_DIR, 'current.json');
const BAKED_FILE = path.join(APP_DIR, 'baked.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// Se l'immagine è stata ricostruita con codice diverso (nuova installazione manuale), vince quella.
fs.mkdirSync(APP_DIR, { recursive: true });
const bakedHash = JSON.stringify(localHashes(BAKED));
if (readJson(BAKED_FILE)?.hash !== bakedHash) {
  if (fs.existsSync(CURRENT)) console.log('[launcher] Nuova installazione rilevata: uso la versione dell\'immagine');
  fs.rmSync(CURRENT, { force: true });
  fs.writeFileSync(BAKED_FILE, JSON.stringify({ hash: bakedHash }));
}

function pick() {
  const cur = readJson(CURRENT);
  if (cur?.dir && fs.existsSync(path.join(cur.dir, 'server', 'index.js'))) return cur.dir;
  return BAKED;
}

let child = null;
let stopping = false; // arresto richiesto (docker stop/restart): l'uscita del server non è un errore
function start() {
  const dir = pick();
  const startedAt = Date.now();
  console.log(`[launcher] Avvio ${dir === BAKED ? 'versione installata' : `aggiornamento ${path.basename(dir).slice(0, 7)}`}`);
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(dir, 'server', 'index.js')], { stdio: 'inherit', env: process.env });
  child.on('exit', (code, signal) => {
    child = null;
    if (stopping || signal === 'SIGTERM' || signal === 'SIGINT') return process.exit(0);
    if (code === RESTART_CODE) return start();
    if (dir !== BAKED && Date.now() - startedAt < 30000) {
      // L'aggiornamento non parte: si torna alla versione precedente (o a quella dell'immagine).
      const cur = readJson(CURRENT);
      console.error(`[launcher] L'aggiornamento non si avvia (codice ${code}): ritorno alla versione precedente`);
      fs.renameSync(CURRENT, path.join(APP_DIR, 'failed.json'));
      if (cur?.previous && fs.existsSync(path.join(cur.previous, 'server', 'index.js'))) fs.writeFileSync(CURRENT, JSON.stringify({ ...cur, dir: cur.previous, sha: path.basename(cur.previous), previous: null }));
      return start();
    }
    process.exit(code ?? 1);
  });
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    stopping = true;
    if (child) child.kill(sig);
    else process.exit(0);
  });
}
start();
