// Import del file Excel "situazione pratiche" nel modello dati del CRM.
// I fogli vengono riconosciuti per nome; le pratiche sono blocchi multi-riga
// riconosciuti tramite le etichette ("Numero pratica", "incarico", "TOTALE", ...)
// e non tramite posizioni fisse, così piccole variazioni di layout sono tollerate.
import XLSX from 'xlsx';
import { MESI } from '../public/js/calc.js';

const MESI_UP = MESI.map((m) => m.toUpperCase());
const COL = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8, J: 9, K: 10, N: 13, O: 14, P: 15, Q: 16, R: 17, S: 18, T: 19, U: 20, V: 21 };

const norm = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
const low = (v) => norm(v).toLowerCase();
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pos = (v) => (num(v) !== null && v > 0 ? v : null);
const text = (v) => {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s === '' ? null : s;
};
const yesNo = (v) => {
  const s = low(v);
  if (s === 'si' || s === 'sì' || s === 'yes') return 1;
  if (s === 'no') return 0;
  return null;
};

function serialToISO(v) {
  if (num(v) === null || v < 20000 || v > 80000) return null;
  const d = XLSX.SSF.parse_date_code(v);
  return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null;
}

/** Converte un valore di cella in data ISO; restituisce anche il testo residuo non-data. */
function toDate(v) {
  if (num(v) !== null) return { date: serialToISO(v), rest: serialToISO(v) ? null : String(v) };
  const s = text(v);
  if (!s) return { date: null, rest: null };
  const m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (y >= 1990 && y <= 2100 && !Number.isNaN(Date.parse(iso))) {
      return { date: iso, rest: text(s.replace(m[0], '')) };
    }
  }
  return { date: null, rest: s };
}

function grid(ws) {
  const ref = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : { e: { r: -1, c: -1 } };
  const get = (r, c) => ws[XLSX.utils.encode_cell({ r, c })]?.v ?? null;
  return { get, rows: ref.e.r + 1, cols: ref.e.c + 1 };
}

const isPhone = (v) => {
  const s = String(v ?? '');
  const digits = s.replace(/\D/g, '');
  return digits.length >= 6 && digits.length / s.replace(/\s/g, '').length > 0.7;
};

function formatAnticipo(v) {
  if (num(v) !== null) {
    if (v > 0 && v <= 1) return `${Math.round(v * 10000) / 100}%`;
    return `${v.toLocaleString('it-IT', { maximumFractionDigits: 2 })} €`;
  }
  return text(v);
}

function parseDurata(v) {
  if (num(v) !== null) return Math.round(v);
  const m = String(v ?? '').match(/\d+/);
  return m ? Number(m[0]) : null;
}

const STATI = { persa: 'persa', conclusa: 'conclusa', 'in attesa': 'in_attesa', 'in elaborazione': 'in_elaborazione', sospesa: 'in_attesa' };

const titleCase = (s) => norm(s).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const ratio = (a, b, d) => (pos(a) && pos(b) ? Math.round((a / b) * 100) / 100 : d);

/** Blocco pratica leasing (colonne A–K) che inizia alla riga r0 ("Numero pratica"). */
function parseLeasingBlock(g, r0, rEnd, ctx) {
  const { get } = g;
  const r1 = r0 + 1;
  const byA = {}, byE = {}, byI = {}, byK = {};
  for (let r = r0; r <= rEnd; r++) {
    const a = low(get(r, COL.A)), e = low(get(r, COL.E)), i = low(get(r, COL.I)), k = low(get(r, COL.K));
    if (a && !(a in byA)) byA[a] = r;
    if (e && !(e in byE)) byE[e] = r;
    if (i && !(i in byI)) byI[i] = r;
    if (k && !(k in byK)) byK[k] = r;
  }
  const rowA = (pfx) => Object.entries(byA).find(([k]) => k.startsWith(pfx))?.[1];
  const rowI = (pfx) => Object.entries(byI).find(([k]) => k.startsWith(pfx))?.[1];
  const J = (label) => (rowI(label) !== undefined ? get(rowI(label), COL.J) : null);

  const rInc = rowA('incarico'), rIstr = rowA('istruttoria'), rEsito = rowA('esito pratica'), rFirma = rowA('firma del contratto');
  const rPerc = byE['% provvigioni'], rProvv = byE['totale provvigone'] ?? byE['totale provvigione'];
  const rPol = byE['polizza'], rPremio = byE['premio polizza'], rTot = byE['totale'];
  const B = (r) => (r !== undefined ? get(r, COL.B) : null);

  const warnings = [];
  const dateOf = (r, label) => {
    const { date, rest } = toDate(B(r));
    if (rest) warnings.push(`${label}: "${rest}" non è una data`);
    return date;
  };

  const azienda = text(get(r1, COL.B));
  // Percentuale provvigione: colonna F = livello Uninet, colonna G = già livello Mercurio.
  let perc = null, livello = 'uninet';
  if (rPerc !== undefined) {
    if (pos(get(rPerc, COL.F))) perc = get(rPerc, COL.F);
    else if (pos(get(rPerc, COL.G))) { perc = get(rPerc, COL.G); livello = 'mercurio'; }
  }
  const qm = rProvv !== undefined ? ratio(get(rProvv, COL.G), get(rProvv, COL.F), ctx.qm) : ctx.qm;
  const ratioAt = (r) => (r !== undefined ? ratio(get(r, COL.H), get(r, COL.G), null) : null);
  const qa = ratioAt(rProvv) ?? ratioAt(rPol) ?? ctx.qa;

  // Stato: testo noto in colonna A o B nel blocco.
  let stato = null;
  for (let r = r1; r <= rEnd && !stato; r++) {
    for (const c of [COL.B, COL.A]) {
      const s = STATI[low(get(r, c))];
      if (s) { stato = s; break; }
    }
  }

  // "pratica pagata?": etichette "leasing"/"polizza" in K (RIEPILOGO 25) oppure riga esito/firma (26).
  const kVal = (label, fallbackRow) => yesNo(byK[label] !== undefined ? get(byK[label] + 1, COL.K) : fallbackRow !== undefined ? get(fallbackRow, COL.K) : null);

  // Extra (mandato, sabatini, iperammortamento, mediazione…): righe dopo TOTALE con importo in F o G e quota agente in H.
  const extra = [];
  let excelTotale = rTot !== undefined ? num(get(rTot, COL.H)) ?? 0 : 0;
  if (rTot !== undefined) {
    for (let r = rTot + 1; r <= rEnd; r++) {
      const h = num(get(r, COL.H));
      if (h === null) continue;
      const f = pos(get(r, COL.F)), gg = pos(get(r, COL.G));
      if (!f && !gg) continue;
      excelTotale += h;
      const label = norm(get(r, COL.E));
      extra.push({ tipo: label ? titleCase(label) : 'Altro', importo: f ?? gg, livello: f ? 'uninet' : 'mercurio' });
    }
  }

  // Referente: righe sotto "contatto telefonico cliente" (nome, telefono, email).
  const nomi = [], tel = [], email = [];
  const rCont = rowA('contatto');
  if (rCont !== undefined) {
    for (let r = rCont + 1; r <= rEnd; r++) {
      for (const c of [COL.A, COL.B]) {
        const v = get(r, c);
        if (v === null || v === '') continue;
        if (String(v).includes('@')) email.push(norm(v));
        else if (isPhone(v)) tel.push(norm(v));
        else if (typeof v === 'string') nomi.push(norm(v));
      }
    }
  }

  // Note: esito + eventuale "cosa è successo?".
  const note = [];
  const rCosa = byE['cosa è successo?'];
  if (rCosa !== undefined) {
    const t = text(get(rCosa + 1, COL.E));
    if (t) note.push(t);
  }
  if (email.length) note.push(`Email: ${email.join(', ')}`);

  let tasso = num(J('tasso leasing') ?? J('tasso finanziamento'));
  if (tasso !== null && tasso > 1) tasso /= 100;
  const tassoTipo = low(J('tasso'));
  const dataIncarico = dateOf(rInc, 'Data incarico');
  const p = {
    tipo: 'leasing',
    numero: text(get(r1, COL.A)) !== null ? String(get(r1, COL.A)) : null,
    anno: ctx.anno,
    mese: ctx.mese ?? (dataIncarico ? Number(dataIncarico.slice(5, 7)) : null),
    _cliente: azienda,
    banca: text(get(r1, COL.C)),
    tipologia_bene: text(get(r1, COL.D)),
    fornitore: text(get(r1, COL.E)),
    valore_bene: num(get(r1, COL.F)),
    anticipo: formatAnticipo(J('anticipo') ?? get(r1, COL.J)),
    durata_mesi: parseDurata(J('durata contratto')),
    canone_mensile: num(J('canone mensile')),
    riscatto_perc: num(J('riscatto')),
    tipo_polizza: text(J('tipo di polizza')),
    canone_polizza: num(J('canone m. polizza')),
    tasso_tipo: ['fisso', 'variabile'].includes(tassoTipo) ? tassoTipo : null,
    tasso,
    sabatini: rInc !== undefined ? yesNo(get(rInc, COL.D)) : null,
    sabatini_piano: yesNo(J('sabatini')),
    industria40: yesNo(J('4.0')),
    costo_interno: num(J('costo')),
    data_incarico: dataIncarico,
    data_istruttoria: dateOf(rIstr, 'Data istruttoria'),
    data_esito: dateOf(rEsito, 'Data esito'),
    data_firma: dateOf(rFirma, 'Data firma'),
    stato: stato || 'in_attesa',
    esito_note: rEsito !== undefined ? text(get(rEsito, COL.C)) : null,
    perc_provvigione: perc,
    livello_provvigione: livello,
    polizza: rPol !== undefined ? num(get(rPol, COL.G)) : null,
    premio_polizza: rPremio !== undefined ? num(get(rPremio, COL.G)) : null,
    quota_mercurio: qm,
    quota_agente: qa,
    provv_pagata: kVal('leasing', rEsito),
    polizza_pagata: kVal('polizza', rFirma),
    referente_nome: nomi.join(', ') || null,
    referente_telefono: tel.join(', ') || null,
    note: note.join('\n') || null,
    extra,
    _excelTotale: excelTotale,
    _warnings: warnings.map((w) => `${ctx.sheet} riga ${r1 + 1} (${azienda || '?'}): ${w}`),
  };
  return p;
}

/** Blocco noleggio lungo termine (colonne N–V) del RIEPILOGO 25. */
function parseNltBlock(g, r0, rEnd, ctx) {
  const { get } = g;
  const r1 = r0 + 1;
  const rows = {};
  for (let r = r1; r <= rEnd; r++) {
    const l = low(get(r, COL.N));
    if (l && !(l in rows)) rows[l] = r;
  }
  let valore = null;
  const dateAt = (label) => {
    if (rows[label] === undefined) return null;
    const v = get(rows[label], COL.O);
    // Nel foglio la cella "firma del contratto" a volte contiene il valore del veicolo.
    if (num(v) !== null && v < 40000) { valore = v; return null; }
    return toDate(v).date;
  };
  const pagato = yesNo(get(r1, COL.V));
  const p = {
    tipo: 'nlt',
    numero: text(get(r1, COL.N)) !== null ? String(get(r1, COL.N)) : null,
    anno: ctx.anno,
    _cliente: text(get(r1, COL.O)),
    banca: text(get(r1, COL.P)),
    tipologia_bene: text(get(r1, COL.Q)),
    provvigione_lorda: num(get(r1, COL.R)),
    quota_segnalatore: num(get(r1, COL.S)),
    quota_agente: ratio(get(r1, COL.U), get(r1, COL.T), ctx.qa),
    quota_mercurio: ctx.qm,
    data_incarico: dateAt('incarico'),
    data_istruttoria: dateAt('istruttoria'),
    data_esito: dateAt('esito pratica'),
    data_firma: dateAt('firma del contratto'),
    provv_pagata: pagato,
    stato: pagato ? 'conclusa' : 'in_elaborazione',
    extra: [],
    _excelTotale: num(get(r1, COL.U)) ?? 0,
    _warnings: [],
  };
  p.valore_bene = valore;
  const d = p.data_firma || p.data_incarico || p.data_istruttoria;
  p.mese = d && Number(d.slice(0, 4)) === ctx.anno ? Number(d.slice(5, 7)) : null;
  return p;
}

function parseRiepilogo(ws, anno, sheet, ctx) {
  const g = grid(ws);
  const anchorsL = [], anchorsN = [], mesi = [];
  for (let r = 0; r < g.rows; r++) {
    if (low(g.get(r, COL.A)) === 'numero pratica') anchorsL.push(r);
    if (low(g.get(r, COL.N)) === 'numero pratica') anchorsN.push(r);
    if (low(g.get(r, COL.A)) === 'mese:') mesi.push({ r, mese: MESI_UP.indexOf(norm(g.get(r, COL.B)).toUpperCase()) + 1 || null });
  }
  const pratiche = [];
  anchorsL.forEach((r0, i) => {
    const nextMese = mesi.find((m) => m.r > r0)?.r ?? Infinity;
    const rEnd = Math.min((anchorsL[i + 1] ?? g.rows) - 1, nextMese - 1);
    if (!text(g.get(r0 + 1, COL.B)) && num(g.get(r0 + 1, COL.F)) === null) return; // blocco vuoto
    const mese = [...mesi].reverse().find((m) => m.r < r0)?.mese ?? null;
    pratiche.push({ ...parseLeasingBlock(g, r0, rEnd, { ...ctx, anno, mese, sheet }), _pos: { sheet, r0, rEnd } });
  });
  anchorsN.forEach((r0, i) => {
    const rEnd = (anchorsN[i + 1] ?? g.rows) - 1;
    if (!text(g.get(r0 + 1, COL.O))) return;
    pratiche.push({ ...parseNltBlock(g, r0, rEnd, { ...ctx, anno, sheet }), _pos: { sheet, r0, rEnd } });
  });
  return pratiche;
}

const STATI_CRM = {
  'cold call': 'cold_call',
  gatekeeping: 'gatekeeping',
  interessato: 'interessato',
  si: 'interessato',
  'in trattativa': 'in_trattativa',
  'gia cliente': 'cliente',
  'già cliente': 'cliente',
  'al momento no': 'al_momento_no',
  'non interessato': 'non_interessato',
  no: 'non_interessato',
  'chiuso perso': 'chiuso_perso',
};

function parseCrm(ws, warnings) {
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const header = (rows[0] || []).map((h) => low(h).replace(/[?]/g, ''));
  const col = (...names) => header.findIndex((h) => names.some((n) => h.startsWith(n)));
  const C = {
    azienda: col('azienda'), settore: col('settore'), provincia: col('provincia'), primo: col('data primo'),
    follow: col('follow'), quando: col('quando'), stato: col('interessato'), nome: col('nome'),
    mail: col('mail') === col('mail mandata') ? -1 : header.findIndex((h) => h === 'mail'),
    mandata: col('mail mandata'), tel: col('contatto'), detto: col('cosa'), modif: col('da modificare'), extra: col('colonna'),
  };
  const out = [];
  rows.slice(1).forEach((r, i) => {
    const at = (k) => (C[k] >= 0 ? r[C[k]] : null);
    const nome = text(at('azienda'));
    if (!nome) return;
    const extraNote = [];
    const dateField = (k, label) => {
      const { date, rest } = toDate(at(k));
      if (rest) extraNote.push(`${label}: ${rest}`);
      return date;
    };
    const statoRaw = low(at('stato'));
    if (statoRaw && !STATI_CRM[statoRaw]) warnings.push(`CRM riga ${i + 2}: stato "${at('stato')}" non riconosciuto`);
    out.push({
      _key: `crm:${i}`,
      ragione_sociale: nome,
      settore: text(at('settore')),
      provincia: text(at('provincia')),
      referente: text(at('nome')),
      email: text(at('mail')),
      telefono: text(at('tel')),
      stato: STATI_CRM[statoRaw] ?? null,
      mail_inviata: yesNo(at('mandata')),
      data_primo_contatto: dateField('primo', 'Primo approccio'),
      follow_up: dateField('follow', 'Follow up'),
      quando_acquistare: text(at('quando')),
      ultimo_aggiornamento: dateField('modif', 'Da modificare'),
      note: text(at('detto')),
      note_extra: [text(at('extra')), ...extraNote].filter(Boolean).join('\n') || null,
    });
  });
  return out;
}

function parseObiettivi(ws, anno) {
  const g = grid(ws);
  const res = { obiettivi: [], incassi: [], firmatoFormule: [] };
  let hdr = null;
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < Math.min(g.cols, 12); c++) {
      const v = low(g.get(r, c));
      if (v === 'obiettivo annuale') {
        for (let cc = c + 1; cc < c + 6; cc++) if (pos(g.get(r, cc))) { res.obiettivi.push({ anno, mese: 0, importo: g.get(r, cc) }); break; }
      }
      if (v === 'incassato' && !hdr) {
        const find = (pred) => [...Array(12).keys()].find((cc) => pred(low(g.get(r, cc))));
        hdr = { r, inc: c, ob: find((h) => h.startsWith('obiettivo mensile')), firm: find((h) => h === 'firmato') };
      }
    }
  }
  if (!hdr) return res;
  for (let r = hdr.r + 1; r < g.rows; r++) {
    const m = MESI_UP.indexOf(norm(g.get(r, 0)).toUpperCase()) + 1;
    if (!m) { if (low(g.get(r, 0)) === 'tot') break; continue; }
    const inc = pos(g.get(r, hdr.inc));
    if (inc) res.incassi.push({ data: `${anno}-${String(m).padStart(2, '0')}-01`, importo: Math.round(inc * 100) / 100, note: `Incassato ${MESI[m - 1].toLowerCase()} (import Excel)` });
    const ob = hdr.ob !== undefined ? pos(g.get(r, hdr.ob)) : null;
    if (ob) res.obiettivi.push({ anno, mese: m, importo: ob });
    const f = hdr.firm !== undefined ? ws[XLSX.utils.encode_cell({ r, c: hdr.firm })]?.f : null;
    if (f) res.firmatoFormule.push(f);
  }
  return res;
}

const GIORNI = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];

function parseCalendario(ws, annoBase) {
  const g = grid(ws);
  const out = [];
  let mese = null, anno = null, dayRow = null;
  for (let r = 0; r < g.rows; r++) {
    const a = norm(g.get(r, 0)).toUpperCase();
    const mIdx = MESI_UP.indexOf(a);
    if (mIdx >= 0 && [1, 2, 3, 4, 5, 6].every((c) => !text(g.get(r, c)))) { mese = mIdx + 1; anno = null; dayRow = null; continue; }
    if (!mese || GIORNI.includes(low(g.get(r, 0)).replace('ì', 'i'))) continue;
    const cells = [...Array(7).keys()].map((c) => g.get(r, c));
    const isDayRow = cells.some((v) => num(v) !== null) && cells.every((v) => v === null || (num(v) !== null && v >= 1 && v <= 31));
    if (isDayRow) {
      dayRow = cells;
      if (anno === null) {
        const c1 = cells.findIndex((v) => v === 1);
        if (c1 >= 0) {
          // Anno dedotto dal giorno della settimana dell'1 del mese.
          anno = [annoBase, annoBase - 1, annoBase + 1].find((y) => (new Date(Date.UTC(y, mese - 1, 1)).getUTCDay() + 6) % 7 === c1) ?? annoBase;
        }
      }
      continue;
    }
    if (!dayRow) continue;
    cells.forEach((v, c) => {
      const t = text(v);
      const day = dayRow[c];
      if (!t || num(day) === null) return;
      const y = anno ?? annoBase;
      const data = `${y}-${String(mese).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const dashed = lines.some((l) => l.startsWith('-'));
      const items = [];
      for (const l of lines) {
        if (dashed && !l.startsWith('-') && items.length) items[items.length - 1] += ` ${l}`;
        else items.push(l.replace(/^-\s*/, ''));
      }
      for (const titolo of items) out.push({ data, titolo, completata: 0 });
    });
  }
  return out;
}

const BANCA_LABELS = { 'importo minimo': 'importo_minimo', 'anni usato': 'anni_usato', anticipo: 'anticipo', mcc: 'mcc', delibera: 'delibera', note: 'note' };

function parseBanche(ws) {
  const g = grid(ws);
  let hr = 0;
  while (hr < g.rows && [...Array(g.cols).keys()].filter((c) => c > 0 && text(g.get(hr, c))).length < 2) hr++;
  const banks = [];
  for (let c = 1; c < g.cols; c++) if (text(g.get(hr, c))) banks.push({ c, b: { nome: norm(g.get(hr, c)) } });
  // Note generali (fuori dalla griglia per banca) raccolte per colonna, per non mescolare testi affiancati.
  const general = new Map();
  const addGeneral = (c, v) => general.set(c, [...(general.get(c) || []), v]);
  let field = null, generalMode = false;
  for (let r = hr + 1; r < g.rows; r++) {
    const a = text(g.get(r, 0));
    if (a) {
      const key = BANCA_LABELS[low(a).replace(/:$/, '')];
      if (key && !generalMode) field = key;
      else { generalMode = true; addGeneral(0, a); }
    }
    for (let c = 1; c < g.cols; c++) {
      const v = text(g.get(r, c));
      if (!v) continue;
      const bank = banks.find((b) => b.c === c);
      if (generalMode || !field || !bank) addGeneral(c, v);
      else bank.b[field] = bank.b[field] ? `${bank.b[field]}\n${v}` : v;
    }
  }
  const note = [...general.keys()].sort((x, y) => x - y).map((c) => general.get(c).join('\n')).join('\n\n');
  return { banche: banks.map((b) => b.b), note };
}

function parsePreventivatore(ws) {
  const g = grid(ws);
  const tassi = [];
  const settings = {};
  for (let r = 0; r < g.rows; r++) {
    const a = low(g.get(r, 0));
    if (a === 'euribor' && num(g.get(r, 1)) !== null) settings.euribor = g.get(r, 1);
    if (a === 'irs' && num(g.get(r, 1)) !== null) settings.irs = g.get(r, 1);
    for (let c = 1; c < g.cols; c++) {
      // Blocchi "PROVVIGIONE | TASSO" sotto una categoria (VEICOLI COMMERCIALI, ESCAVATORI, BENI INDUSTRIALI).
      if (low(g.get(r, c)) === 'provvigione' && low(g.get(r, c + 2)) === 'tasso') {
        const categoria = titleCase(g.get(r - 1, c));
        for (let rr = r + 1; rr < r + 8 && rr < g.rows; rr++) {
          const pv = g.get(rr, c), tv = g.get(rr, c + 2);
          if (!text(pv) && !text(tv)) continue;
          const pText = norm(pv);
          const pNum = num(pv) ?? (pText.match(/^([\d.,]+)\s*%/) ? Number(pText.match(/^([\d.,]+)/)[1].replace(',', '.')) / 100 : null);
          if (pNum === null && num(tv) === null) continue; // righe di intestazione/testo
          const durata = text(g.get(rr, c + 4));
          tassi.push({
            categoria: `Nuovo – ${categoria}`,
            provvigione: pNum,
            tasso: num(tv),
            durata: durata && /mesi/i.test(durata) ? durata : null,
            note: pNum !== null && typeof pv === 'string' ? text(pText.replace(/^[\d.,]+\s*%/, '')) : null,
          });
        }
      }
      // Blocco "USATO | TASSO | ANTICIPO | DURATA".
      if (low(g.get(r, c)) === 'usato' && low(g.get(r, c + 1)) === 'tasso') {
        for (let rr = r + 1; rr < r + 8 && rr < g.rows; rr++) {
          if (!text(g.get(rr, c))) continue;
          tassi.push({ categoria: 'Usato', descrizione: titleCase(g.get(rr, c)), tasso: num(g.get(rr, c + 1)), anticipo: text(g.get(rr, c + 2)), durata: text(g.get(rr, c + 3)) });
        }
      }
    }
  }
  return { tassi, settings };
}

const normName = (s) => norm(s).toUpperCase()
  .replace(/[.,'&]/g, ' ')
  .replace(/\b(S\s?R\s?L\s?S?|S\s?N\s?C|S\s?A\s?S|S\s?P\s?A|SOC\s+COOP|SOC\s+COP|SCARL|SRLS)\b/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** Analizza il workbook e produce i dati pronti per il database + un riepilogo. */
export function parseWorkbook(buffer, { quotaMercurio = 0.7, quotaAgente = 0.7, annoCorrente = new Date().getFullYear() } = {}) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false, cellFormula: true, cellHTML: false, cellStyles: false });
  const warnings = [];
  const found = [];
  const data = { clienti: [], pratiche: [], incassi: [], attivita: [], banche: [], tassi: [], obiettivi: [], settings: {} };
  const ctx = { qm: quotaMercurio, qa: quotaAgente };
  let annoObiettivi = null;
  const firmato = [];

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const up = name.toUpperCase().trim();
    let m;
    if ((m = up.match(/^RIEPILOGO\s*(\d{2,4})/))) {
      const anno = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
      const p = parseRiepilogo(ws, anno, name, ctx);
      data.pratiche.push(...p);
      found.push(`${name}: ${p.length} pratiche`);
    } else if (up === 'CRM' || up.startsWith('CRM')) {
      data.clienti.push(...parseCrm(ws, warnings));
      found.push(`${name}: ${data.clienti.length} contatti`);
    } else if ((m = up.match(/^OBIETTIVI\s*(\d{4})?/))) {
      annoObiettivi = m[1] ? Number(m[1]) : annoCorrente;
      const o = parseObiettivi(ws, annoObiettivi);
      data.obiettivi.push(...o.obiettivi);
      data.incassi.push(...o.incassi);
      firmato.push(...o.firmatoFormule.map((f) => ({ f, sheet: name })));
      found.push(`${name}: ${o.obiettivi.length} obiettivi, ${o.incassi.length} incassi mensili`);
    } else if (up.startsWith('LEGENDA')) {
      const b = parseBanche(ws);
      data.banche.push(...b.banche);
      if (b.note) data.settings.note_banche = b.note;
      found.push(`${name}: ${b.banche.length} banche`);
    } else if (up.startsWith('PREVENTIVATORE')) {
      const t = parsePreventivatore(ws);
      data.tassi.push(...t.tassi);
      Object.assign(data.settings, t.settings);
      found.push(`${name}: ${t.tassi.length} tassi di riferimento`);
    }
  }
  // Nel foglio OBIETTIVI la colonna FIRMATO somma a mano le pratiche considerate firmate:
  // si seguono i riferimenti delle formule fino ai blocchi pratica e le si marca come firmate.
  const REF = /(?:'([^']+)'|([A-Za-z][\w.]*))?(!)?\$?([A-Z]{1,3})\$?(\d+)/g;
  const resolve = (formula, sheet, depth) => {
    if (depth > 4) return;
    for (const m of formula.matchAll(REF)) {
      const target = m[3] ? (m[1] ?? m[2]) : sheet;
      const col = XLSX.utils.decode_col(m[4]);
      const row = Number(m[5]) - 1;
      const p = data.pratiche.find((x) => x._pos.sheet === target && row >= x._pos.r0 && row <= x._pos.rEnd && (col >= COL.N) === (x.tipo === 'nlt'));
      if (p) p.firmata = 1;
      else {
        const f = wb.Sheets[target]?.[XLSX.utils.encode_cell({ r: row, c: col })]?.f;
        if (f) resolve(f, target, depth + 1);
      }
    }
  };
  for (const { f, sheet } of firmato) resolve(f, sheet, 0);

  // Il calendario va letto per ultimo: l'anno si deduce da OBIETTIVI o dall'anno corrente.
  for (const name of wb.SheetNames) {
    if (name.toUpperCase().trim().startsWith('CALENDARIO')) {
      const a = parseCalendario(wb.Sheets[name], annoObiettivi ?? annoCorrente);
      data.attivita.push(...a);
      found.push(`${name}: ${a.length} attività`);
    }
  }

  // Collega le pratiche ai clienti del CRM (nome normalizzato; poi prefisso univoco), altrimenti crea il cliente.
  const byNorm = new Map();
  for (const c of data.clienti) if (!byNorm.has(normName(c.ragione_sociale))) byNorm.set(normName(c.ragione_sociale), c);
  const matchCliente = (nome) => {
    const k = normName(nome);
    if (!k) return null;
    if (byNorm.has(k)) return byNorm.get(k);
    const cands = [...byNorm.entries()].filter(([n]) => n.startsWith(`${k} `) || k.startsWith(`${n} `));
    return cands.length === 1 ? cands[0][1] : null;
  };
  let creati = 0;
  for (const p of data.pratiche) {
    const nome = p._cliente || 'Senza nome';
    let c = matchCliente(nome);
    if (!c) {
      c = { _key: `pr:${normName(nome)}`, ragione_sociale: nome.toUpperCase(), stato: 'in_trattativa' };
      data.clienti.push(c);
      byNorm.set(normName(nome), c);
      creati++;
    }
    p._cliente = c._key;
    p._key = `${p.anno}:${p.tipo}:${data.pratiche.indexOf(p)}`;
    if (p.stato === 'conclusa') c.stato = 'cliente';
    if (!c.referente && p.referente_nome) c.referente = p.referente_nome;
    if (!c.telefono && p.referente_telefono) c.telefono = p.referente_telefono;
    warnings.push(...p._warnings);
  }

  return {
    data,
    summary: {
      fogli: found,
      clienti: data.clienti.length,
      clientiCreatiDaPratiche: creati,
      pratiche: data.pratiche.length,
      attivita: data.attivita.length,
      incassi: data.incassi.length,
      banche: data.banche.length,
      tassi: data.tassi.length,
      warnings,
    },
  };
}
