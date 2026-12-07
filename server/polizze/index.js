// Preventivatore polizze: esegue i file Excel originali (caricati dall'utente, mai nel repository)
// con il motore di formule e ne disegna i documenti con la grafica del foglio.
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { compile, isErr } from './formula.js';
import { openPackage, sheetLayout } from './layout.js';
import { TIPI } from './spec.js';

const EPOCH = Date.UTC(1899, 11, 30);
const serial = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - EPOCH) / 86400000);
const lc = (v) => String(v ?? '').trim().toLowerCase();
const pulito = (v) => (isErr(v) || v === undefined ? null : v);

/**
 * Spese di incasso (FIN*!J6 = IF(B8<=1000, tariffa bassa, tariffa alta)): il file conserva solo il ramo
 * usato all'ultimo calcolo di ciascun foglio. Ricostruisco la regola dai valori salvati in FIN, FIN1 e FIN2.
 */
function ripristinaSpeseIncasso(wb) {
  const fogli = ['FIN', 'FIN1', 'FIN2'].map((n) => wb.Sheets[n]).filter((s) => s?.J6 && /B8<=1000/.test(s.J6.f || ''));
  let basso, alto;
  for (const s of fogli) {
    if (typeof s.J6.v !== 'number') continue;
    if ((Number(s.B8?.v) || 0) <= 1000) basso ??= s.J6.v;
    else alto ??= s.J6.v;
  }
  if (basso === undefined || alto === undefined) return;
  for (const s of fogli) s.J6 = { t: 'n', v: s.J6.v, f: `IF(B8<=1000,${basso},${alto})` };
}

export function createPolizze(dir) {
  const cache = new Map(); // id → { mtime, wb, pkg, calc, validazioni }

  const fileOf = (id) => path.join(dir, `${id}.xlsx`);

  function carica(id) {
    const file = fileOf(id);
    if (!fs.existsSync(file)) return null;
    const mtime = fs.statSync(file).mtimeMs;
    const hit = cache.get(id);
    if (hit && hit.mtime === mtime) return hit;
    const buf = fs.readFileSync(file);
    const wb = XLSX.read(buf, { cellFormula: true, cellNF: true });
    const pkg = openPackage(buf);
    // Convalide "elenco" del foglio DATI: le opzioni dei menu a tendina, con l'origine (testo fisso o intervallo).
    const validazioni = {};
    const xml = pkg.text(pkg.sheets.DATI);
    for (const m of xml.matchAll(/<dataValidation [^>]*type="list"[^>]*sqref="([^"]+)"[^>]*>\s*<formula1>(.*?)<\/formula1>/gs)) {
      const f = m[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      for (const cell of m[1].split(/\s+/)) validazioni[cell] = f;
    }
    ripristinaSpeseIncasso(wb);
    for (const [ref, f] of Object.entries(TIPI[id].correzioni ?? {})) {
      const [foglio, cella] = ref.split('!');
      if (wb.Sheets[foglio]) wb.Sheets[foglio][cella] = { ...wb.Sheets[foglio][cella], t: 's', f };
    }
    const entry = { mtime, wb, pkg, calc: compile(wb), validazioni };
    cache.set(id, entry);
    return entry;
  }

  /** Riconosce il tipo di polizza dal nome del file (B1_…, C4_…) o dal titolo del foglio DATI. */
  function riconosci(nome, buf) {
    const pre = nome.match(/^\s*([BC]\d)[_\s-]/i)?.[1]?.toUpperCase();
    if (pre && TIPI[pre]) return pre;
    let wb;
    try { wb = XLSX.read(buf, { sheets: ['DATI'], bookSheets: false }); } catch { return null; }
    const titolo = lc(Object.values(wb.Sheets.DATI || {}).map((c) => c?.v).filter((v) => typeof v === 'string').join(' '));
    return Object.entries(TIPI).find(([, t]) => t.riconosci.test(titolo))?.[0] ?? null;
  }

  function stato() {
    return Object.entries(TIPI).map(([id, t]) => {
      const file = fileOf(id);
      const st = fs.existsSync(file) ? fs.statSync(file) : null;
      return { id, titolo: t.titolo, gruppo: t.gruppo, icona: t.icona, caricato: !!st, aggiornato: st ? st.mtime.toISOString() : null };
    });
  }

  function salva(nome, buf) {
    if (buf.subarray(0, 2).toString() !== 'PK') throw Object.assign(new Error('Il file non è un .xlsx valido'), { status: 400 });
    const id = riconosci(nome, buf);
    if (!id) throw Object.assign(new Error(`Non riconosco "${nome}": il nome deve iniziare con B1, B2, B3, C4 o C5 come i file originali`), { status: 400 });
    // Controllo che il file si apra e abbia i fogli attesi prima di sostituire quello attuale.
    let fogli;
    try { fogli = XLSX.read(buf, { bookSheets: true }).SheetNames; } catch { throw Object.assign(new Error('Il file non è un .xlsx valido'), { status: 400 }); }
    const mancanti = ['DATI', ...TIPI[id].documenti.map((d) => d.foglio)].filter((s) => !fogli.includes(s));
    if (mancanti.length) throw Object.assign(new Error(`Il file non contiene i fogli ${mancanti.join(', ')}`), { status: 400 });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${fileOf(id)}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, fileOf(id));
    cache.delete(id);
    return id;
  }

  function elimina(id) {
    fs.rmSync(fileOf(id), { force: true });
    cache.delete(id);
  }

  /** Valori iniziali del modulo: date = oggi, testi e importi vuoti, scelte come nel file. */
  function iniziali(id, e) {
    const out = {};
    for (const f of TIPI[id].campi) {
      if (f.def !== undefined) out[f.cella] = f.def;
      else if (f.tipo === 'date') out[f.cella] = new Date().toISOString().slice(0, 10);
      else if (['text', 'money'].includes(f.tipo)) out[f.cella] = '';
      else {
        const v = pulito(e.wb.Sheets.DATI[f.cella]?.v);
        out[f.cella] = v ?? '';
      }
    }
    return out;
  }

  function opzioni(e, c, cella) {
    const f = e.validazioni[cella];
    if (!f) return null;
    const lista = f.startsWith('"') ? f.slice(1, -1).split(',') : c.list(f);
    const visti = new Set();
    const out = lista.map(pulito).filter((v) => {
      if (v === null || v === '' || visti.has(lc(v))) return false;
      visti.add(lc(v));
      return true;
    });
    // Intestazioni di colonna finite nell'intervallo (es. "POLIZZA" sopra le durate in mesi).
    return out.length > 1 && typeof out[0] === 'string' && out.slice(1).every((x) => typeof x === 'number') ? out.slice(1) : out;
  }

  /** Ricalcola il preventivo con i valori del modulo. */
  function calcola(id, valori = {}, documento) {
    const t = TIPI[id];
    const e = carica(id);
    if (!t || !e) return null;
    const v = { ...iniziali(id, e), ...valori };
    const over = {};
    for (const f of t.campi) {
      let x = f.fisso ?? v[f.cella];
      if (x === '' || x === undefined) x = null;
      else if (f.tipo === 'date') x = /^\d{4}-\d{2}-\d{2}$/.test(x) ? serial(x) : null;
      else if (['money', 'number', 'int'].includes(f.tipo) || (f.tipo === 'select' && typeof x === 'number')) x = Number.isFinite(Number(x)) ? Number(x) : null;
      else x = String(x).slice(0, 300);
      over[`DATI!${f.cella}`] = x;
    }
    Object.assign(over, t.costanti ?? {});
    const c = e.calc(over);
    const get = (ref) => pulito(c.get(ref.includes('!') ? ref : `DATI!${ref}`));
    const lv = (cella) => lc(v[cella]);

    const campi = {};
    for (const f of t.campi) {
      const info = {};
      if (f.se && !f.se(lv)) info.nascosto = true;
      if (f.tipo === 'select' && !f.fisso) info.opzioni = f.opzioni ?? opzioni(e, c, f.cella) ?? [];
      if (f.max) { const m = get(f.max); if (typeof m === 'number') info.max = Math.floor(m * (f.maxScala ?? 1) + 1e-9); }
      if (Object.keys(info).length) campi[f.cella] = info;
    }
    const risultati = t.risultati.map((r) => ({ ...r, valore: get(r.cella) }));
    // Celle che mostrano un avviso al posto dell'etichetta normale (es. E29 "Anticipo" → "VALORE ANTICIPO NON SUFFICIENTE").
    const avvisi = t.avvisi.map(([cella, normale = '']) => [get(cella), normale])
      .filter(([x, normale]) => typeof x === 'string' && x.trim() && lc(x) !== lc(normale)).map(([x]) => x.trim());
    // Sconti oltre il massimo: alcuni fogli (es. B3) lo impediscono solo col menu a tendina, quindi lo controllo qui per tutti.
    const oltre = t.campi.filter((f) => campi[f.cella]?.max !== undefined && !campi[f.cella].nascosto && Number(v[f.cella]) > campi[f.cella].max);
    if (oltre.length) {
      for (let i = avvisi.length - 1; i >= 0; i--) if (/sconto non consentito/i.test(avvisi[i])) avvisi.splice(i, 1);
      for (const f of oltre) avvisi.unshift(`${t.sezioni.find((x) => x.id === f.sezione)?.titolo ?? ''}: ${f.etichetta.toLowerCase()} ${v[f.cella]} oltre il massimo consentito (${campi[f.cella].max}%)`);
    }
    const mancanti = t.campi.filter((f) => f.obbligatorio && !(f.se && !f.se(lv)) && (v[f.cella] === '' || v[f.cella] === null || v[f.cella] === undefined)).map((f) => f.etichetta);
    const totale = risultati.find((r) => r.principale);
    if (totale && totale.valore === null && !mancanti.length) avvisi.push('Il calcolo non ha prodotto un risultato con questi dati: controlla provincia, durata e pacchetto.');

    let doc = null;
    const d = t.documenti.find((x) => x.foglio === documento);
    if (d) {
      doc = sheetLayout(e.pkg, e.wb, d.foglio, (a) => c.get(`${d.foglio}!${a}`), { range: typeof d.range === 'function' ? d.range(lv) : d.range });
      if (d.interruzioni) doc.breaks = [...new Set([...doc.breaks, ...d.interruzioni.filter((b) => b < doc.rows.length)])].sort((a, b) => a - b);
    }
    return { valori: v, campi, risultati, avvisi, mancanti, documento: doc };
  }

  /** Schema del modulo per l'interfaccia (senza funzioni). */
  function schema(id) {
    const t = TIPI[id];
    const e = carica(id);
    if (!t || !e) return null;
    return {
      id, titolo: t.titolo,
      sezioni: t.sezioni,
      campi: t.campi.filter((f) => !f.fisso).map(({ se, max, maxScala, ...f }) => f),
      fissi: t.campi.filter((f) => f.fisso).map((f) => ({ etichetta: f.etichetta, sezione: f.sezione, valore: f.fisso, nota: f.nota })),
      documenti: t.documenti.map(({ foglio, titolo, interno }) => ({ foglio, titolo, interno: !!interno })),
      iniziali: iniziali(id, e),
    };
  }

  return { stato, salva, elimina, schema, calcola };
}
