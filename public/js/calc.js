// Logica di calcolo condivisa tra browser e server (stesse formule dell'Excel).

export const n = (v, d = 0) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

/** Esito della pratica. "Conclusa" = firmata; bocciata e persa escono dalla pipeline. */
export const STATI_PRATICA = {
  in_attesa: 'In attesa',
  in_elaborazione: 'In elaborazione',
  approvata: 'Approvata',
  conclusa: 'Conclusa (firmata)',
  bocciata: 'Bocciata',
  persa: 'Persa',
};
export const isKO = (p) => p.stato === 'persa' || p.stato === 'bocciata';
export const isAttiva = (p) => ['in_attesa', 'in_elaborazione', 'approvata'].includes(p.stato);

/** Banche dove la % provvigione è già al livello Mercurio (es. 1000 → 700). */
export const livelloPerBanca = (banca) => (/ifis/i.test(banca || '') ? 'mercurio' : 'uninet');

export const STATI_CLIENTE = {
  cold_call: 'Cold call',
  gatekeeping: 'Gatekeeping',
  interessato: 'Interessato',
  in_trattativa: 'In trattativa',
  cliente: 'Già cliente',
  al_momento_no: 'Al momento no',
  non_interessato: 'Non interessato',
  chiuso_perso: 'Chiuso perso',
};

export const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

/**
 * Catena provvigionale di una pratica, come nei blocchi del RIEPILOGO:
 *  - leasing, livello "uninet":   Uninet = % × valore; Mercurio = Uninet × quota_mercurio
 *  - leasing, livello "mercurio": Mercurio = % × valore (la % è già al livello Mercurio)
 *  - nlt: Mercurio = provvigioni totali − quota segnalatore; le provvigioni totali sono un importo
 *    oppure, se c'è la %, % × valore del veicolo
 *  Agente = Mercurio × quota_agente. Polizza e premio sono importi a livello Mercurio.
 *  Gli extra (mandato, sabatini, iperammortamento, mediazione…) seguono la stessa catena.
 */
export function calcPratica(p, extras = []) {
  const qm = n(p.quota_mercurio, 0.7);
  const qa = n(p.quota_agente, 0.7);
  let uninet = 0;
  let mercurio = 0;
  if (p.tipo === 'nlt') {
    uninet = p.perc_provvigione !== null && p.perc_provvigione !== undefined && p.perc_provvigione !== ''
      ? n(p.valore_bene) * n(p.perc_provvigione) : n(p.provvigione_lorda);
    mercurio = uninet - n(p.quota_segnalatore);
  } else if (p.livello_provvigione === 'mercurio') {
    mercurio = n(p.valore_bene) * n(p.perc_provvigione);
  } else {
    uninet = n(p.valore_bene) * n(p.perc_provvigione);
    mercurio = uninet * qm;
  }
  const provvAgente = mercurio * qa;
  const polizzaAgente = n(p.polizza) * qa;
  const premioAgente = n(p.premio_polizza) * qa;
  const extra = extras.map((e) => {
    const m = e.livello === 'mercurio' ? n(e.importo) : n(e.importo) * qm;
    return { ...e, mercurio: m, agente: m * qa };
  });
  const extraAgente = extra.reduce((s, e) => s + e.agente, 0);
  // Quanto resta a Uninet (solo per gli importi a livello Uninet) e al segnalatore (NLT).
  const uninetLasciato = (p.tipo !== 'nlt' && p.livello_provvigione !== 'mercurio' ? uninet - mercurio : 0)
    + extra.filter((e) => e.livello !== 'mercurio').reduce((s, e) => s + n(e.importo) - e.mercurio, 0);
  const extraMercurio = extra.reduce((s, e) => s + e.mercurio, 0);
  const totaleAgente = provvAgente + polizzaAgente + premioAgente + extraAgente;
  const totaleMercurio = mercurio + n(p.polizza) + n(p.premio_polizza) + extraMercurio;
  return {
    uninet,
    mercurio,
    provvAgente,
    polizzaAgente,
    premioAgente,
    extra,
    extraAgente,
    totaleAgente,
    totaleMercurio,
    nettoMercurio: totaleMercurio - totaleAgente,
    uninetLasciato,
    segnalatore: p.tipo === 'nlt' ? n(p.quota_segnalatore) : 0,
  };
}

/** Una pratica conta come "firmata" se segnata come tale, se ha la data di firma o se è conclusa. */
export const isFirmata = (p) => !!p.firmata || !!p.data_firma || p.stato === 'conclusa';

/** Mese di competenza (1-12) e anno di una pratica. */
export function competenza(p) {
  if (p.anno && p.mese) return { anno: p.anno, mese: p.mese };
  const d = p.data_firma || p.data_incarico || p.data_istruttoria || p.data_esito;
  if (d) return { anno: Number(d.slice(0, 4)), mese: Number(d.slice(5, 7)) };
  return { anno: p.anno || null, mese: null };
}

/** Preventivatore "con anticipo" (foglio Excel omonimo): riscatto attualizzato. */
export function rataConAnticipo({ prezzo, anticipo, tan, durata, riscattoPerc }) {
  const P = n(prezzo), A = n(anticipo), N = Math.max(1, Math.round(n(durata, 1))), i = n(tan) / 12;
  const finanziato = P - A;
  const riscatto = n(riscattoPerc) * P;
  const riscattoAttualizzato = riscatto / Math.pow(1 + i, N);
  const capitale = finanziato - riscattoAttualizzato;
  const rata = i === 0 ? capitale / N : capitale * (i / (1 - Math.pow(1 + i, -N)));
  const totale = rata * N + A + riscatto;
  return { finanziato, riscatto, tassoMensile: i, riscattoAttualizzato, capitale, rata, totale, interessi: totale - P };
}

/** Preventivatore "rata costante" (foglio Excel omonimo). */
export function rataCostante({ prezzo, tan, durata, riscattoPerc }) {
  const P = n(prezzo), N = Math.max(1, Math.round(n(durata, 1))), i = n(tan) / 12;
  const riscatto = P * n(riscattoPerc);
  const capitale = P - riscatto;
  const rata = i === 0 ? capitale / N : capitale * (i / (1 - Math.pow(1 + i, -N)));
  const totale = rata * N + riscatto;
  return { riscatto, tassoMensile: i, capitale, rata, totale, interessi: totale - P };
}

/** Aggregati mensili per un anno: firmato, pipeline (non perse), incassato, obiettivo. */
/**
 * Riepilogo di tutti gli anni ("Tutto"): stessa forma di riepilogoAnno, ma con una riga per anno al posto dei mesi.
 * L'obiettivo di ogni anno è il suo obiettivo annuale.
 */
export function riepilogoTutto(pratiche, extraByPratica, incassi, obiettivi, obiettivoMensileDefault = 0) {
  const anni = new Set([...pratiche.map((p) => competenza(p).anno), ...incassi.map((i) => Number(i.data?.slice(0, 4))), ...obiettivi.map((o) => o.anno)].filter(Boolean));
  const righe = [...anni].sort((a, b) => a - b).map((anno) => {
    const r = riepilogoAnno(anno, pratiche, extraByPratica, incassi, obiettivi, obiettivoMensileDefault);
    const sum = (k) => r.mesi.reduce((s, m) => s + m[k], r.senzaMese[k] ?? 0);
    return { anno, nome: String(anno), breve: String(anno), firmato: r.firmato, lavorazione: sum('lavorazione'), aperto: r.aperto, incassato: r.incassato, obiettivo: r.obiettivoAnnuale, pratiche: sum('pratiche') };
  });
  const sum = (k) => righe.reduce((s, m) => s + m[k], 0);
  return { mesi: righe, perAnno: true, obiettivoAnnuale: sum('obiettivo'), firmato: sum('firmato'), aperto: sum('aperto'), incassato: sum('incassato'), trimestri: [] };
}

export function riepilogoAnno(anno, pratiche, extraByPratica, incassi, obiettivi, obiettivoMensileDefault = 0) {
  const mesi = MESI.map((nome, i) => ({ mese: i + 1, nome, firmato: 0, lavorazione: 0, aperto: 0, incassato: 0, obiettivo: 0, pratiche: 0 }));
  // Pratiche dell'anno senza mese di competenza: contano nei totali annuali, non in un mese.
  const senzaMese = { nome: 'Senza mese', firmato: 0, lavorazione: 0, aperto: 0, pratiche: 0 };
  for (const p of pratiche) {
    const c = competenza(p);
    if (c.anno !== anno) continue;
    const m = c.mese ? mesi[c.mese - 1] : senzaMese;
    m.pratiche++;
    if (isKO(p)) continue;
    const tot = calcPratica(p, extraByPratica.get(p.id) || []).totaleAgente;
    m.aperto += tot;
    if (isFirmata(p)) m.firmato += tot;
    else m.lavorazione += tot;
  }
  for (const i of incassi) {
    if (!i.data || Number(i.data.slice(0, 4)) !== anno) continue;
    mesi[Number(i.data.slice(5, 7)) - 1].incassato += n(i.importo);
  }
  const ob = new Map(obiettivi.filter((o) => o.anno === anno).map((o) => [o.mese, n(o.importo)]));
  for (const m of mesi) m.obiettivo = ob.has(m.mese) ? ob.get(m.mese) : n(obiettivoMensileDefault);
  const sum = (k) => mesi.reduce((s, m) => s + m[k], 0);
  return {
    mesi,
    senzaMese,
    obiettivoAnnuale: ob.get(0) ?? sum('obiettivo'),
    firmato: sum('firmato') + senzaMese.firmato,
    aperto: sum('aperto') + senzaMese.aperto,
    incassato: sum('incassato'),
    trimestri: [0, 1, 2, 3].map((q) => {
      const s = mesi.slice(q * 3, q * 3 + 3);
      const obiettivo = s.reduce((a, m) => a + m.obiettivo, 0);
      const firmato = s.reduce((a, m) => a + m.firmato, 0);
      return { nome: `Trimestre ${q + 1}`, mesi: s, obiettivo, firmato, delta: firmato - obiettivo };
    }),
  };
}

// ---------- Analisi: da dove arrivano le provvigioni ----------
export const FONTI = [
  ['leasing', 'Provvigioni leasing'],
  ['nlt', 'Provvigioni NLT'],
  ['polizze', 'Polizze'],
  ['sabatini', 'Sabatini'],
  ['iperammortamento', 'Iperammortamento'],
  ['mandati', 'Mandati'],
  ['altro', 'Altri compensi'],
];
export const fonteExtra = (tipo) => (/sabatini/i.test(tipo) ? 'sabatini' : /iper/i.test(tipo) ? 'iperammortamento' : /mandato/i.test(tipo) ? 'mandati' : 'altro');

/**
 * Scompone le provvigioni dell'agente per fonte e calcola quanto resta a Mercurio, Uninet e segnalatore.
 * base: "firmato" (pratiche firmate) | "pipeline" (tutte tranne perse/bocciate).
 */
export function analisiProvvigioni(pratiche, extraBy, { anno, base = 'firmato' } = {}) {
  const vuoto = () => Object.fromEntries([...FONTI.map(([k]) => [k, 0]), ['mercurio', 0], ['uninet', 0], ['segnalatore', 0]]);
  const tot = vuoto();
  const mesi = MESI.map((nome, i) => ({ mese: i + 1, nome, ...vuoto() }));
  let count = 0;
  for (const p of pratiche) {
    const c = competenza(p);
    if (anno && c.anno !== anno) continue;
    if (isKO(p) || (base === 'firmato' && !isFirmata(p))) continue;
    count++;
    const r = calcPratica(p, extraBy.get(p.id) || []);
    const add = (k, v) => {
      tot[k] += v;
      if (c.mese) mesi[c.mese - 1][k] += v;
    };
    add(p.tipo === 'nlt' ? 'nlt' : 'leasing', r.provvAgente);
    add('polizze', r.polizzaAgente + r.premioAgente);
    for (const e of r.extra) add(fonteExtra(e.tipo), e.agente);
    add('mercurio', r.nettoMercurio);
    add('uninet', r.uninetLasciato);
    add('segnalatore', r.segnalatore);
  }
  const tu = FONTI.reduce((s, [k]) => s + tot[k], 0);
  return { tot, tu, mesi, pratiche: count, lordo: tu + tot.mercurio + tot.uninet + tot.segnalatore };
}

// ---------- Promemoria: clienti da richiamare ----------
export const GIORNI_RICHIAMO = 21;
const CHIUSI = ['non_interessato', 'chiuso_perso'];
const plusDays = (iso, d) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);

/**
 * Un cliente va richiamato se da 3 settimane non c'è stato nessun contatto/modifica
 * (primo contatto, follow-up passato o ultima modifica) e non ha un follow-up futuro.
 * Restituisce la data da cui è "da richiamare" oppure null.
 */
export function daRichiamare(c, oggi) {
  if (CHIUSI.includes(c.stato)) return null;
  if (c.follow_up && c.follow_up >= oggi) return null;
  const ref = [c.data_primo_contatto, c.follow_up, c.ultimo_aggiornamento].filter(Boolean).sort().pop();
  if (!ref) return null;
  const scadenza = plusDays(ref, GIORNI_RICHIAMO);
  return scadenza <= oggi ? scadenza : null;
}

// ---------- Beni: settore e fornitore ----------
export const CATEGORIE_BENE = [
  'Piattaforme aeree', 'Gru', 'Escavatori e movimento terra', 'Camion e rimorchi', 'Furgoni e veicoli commerciali',
  'Auto', 'Macchinari', 'Immobili', 'Finanziamenti', 'Noleggio (NLT)', 'Altro',
];
// La prima regola che corrisponde vince: "camion gru" è una gru, "piattaforma su camion" una piattaforma.
const REGOLE_BENE = [
  [/\bgru\b|autogru/, 'Gru'],
  [/piatt?aform|ragno|cestell|sollevat/, 'Piattaforme aeree'],
  [/escavat|\bpala\b|terna|finitric|ruspa|dumper|bulldozer|\brullo\b|movimento terra/, 'Escavatori e movimento terra'],
  [/camion|motrice|rimor|semirim|bilico|autocarr|scarrabil|spurg|trattore|\btir\b/, 'Camion e rimorchi'],
  [/furgon|veicolo commerciale|commerciale|transit|ducato|daily|\bvan\b/, 'Furgoni e veicoli commerciali'],
  [/immobil|capannon|ufficio|negozio|terreno|appartament/, 'Immobili'],
  [/finanziament|liquidit|prestito|mutuo/, 'Finanziamenti'],
  [/^macchina$|\bauto\b|autovettur|vettura|suv\b|panda|audi|bmw|mercedes|peugeot|fiat|byd|tesla|volkswagen|toyota|renault clio|jeep/, 'Auto'],
  [/macchin|muletto|carrell|tornio|pressa|taglia|impiant|attrezzatur|utensil|compressor|generator/, 'Macchinari'],
];

/** Settore del bene: quello scelto a mano, altrimenti ricavato dalla tipologia (le pratiche NLT sono "Noleggio"). */
export function categoriaBene(p) {
  if (p.categoria_bene) return p.categoria_bene;
  if (p.tipo === 'nlt') return 'Noleggio (NLT)';
  const t = String(p.tipologia_bene ?? '').toLowerCase().trim();
  return REGOLE_BENE.find(([re]) => re.test(t))?.[1] ?? 'Altro';
}

/** Chiave per riconoscere lo stesso fornitore scritto in modi diversi ("CTE", "cte ", "Cte"). */
export const chiaveFornitore = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const SENZA_FORNITORE = new Set(['', 'nd', 'n d', 'non indicato']);

/**
 * Valore dei beni per settore e per fornitore, con il confronto sull'anno precedente.
 * Stesse pratiche di analisiProvvigioni: firmate oppure (base "pipeline") tutte tranne perse/bocciate.
 */
export function analisiBeni(pratiche, { anno, base = 'firmato' } = {}) {
  const gruppi = () => new Map();
  const cat = gruppi(), forn = gruppi();
  let valore = 0, count = 0;
  const add = (m, key, nome, v, prec) => {
    const g = m.get(key) || { nome, n: 0, valore: 0, prec: 0 };
    if (prec) g.prec += v;
    else { g.n++; g.valore += v; }
    m.set(key, g);
  };
  for (const p of pratiche) {
    if (isKO(p) || (base === 'firmato' && !isFirmata(p))) continue;
    const a = competenza(p).anno;
    const prec = anno ? a === anno - 1 : false;
    if (anno && a !== anno && !prec) continue;
    const v = n(p.valore_bene);
    if (!prec) { valore += v; count++; }
    const c = categoriaBene(p);
    add(cat, c, c, v, prec);
    const k = chiaveFornitore(p.fornitore);
    add(forn, SENZA_FORNITORE.has(k) ? '' : k, SENZA_FORNITORE.has(k) ? 'Non indicato' : String(p.fornitore).trim().toUpperCase(), v, prec);
  }
  const lista = (m) => [...m.values()].filter((g) => g.n > 0).sort((x, y) => y.valore - x.valore || y.n - x.n);
  return { valore, pratiche: count, categorie: lista(cat), fornitori: lista(forn), confronto: !!anno };
}

// ---------- Contratti: avanzamento e promemoria di scadenza ----------
const addMonths = (iso, m) => {
  const [y, mo, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1 + m, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
};
const giorni = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const MESI_PREAVVISO = 6;

/**
 * Avanzamento del contratto di una pratica conclusa con data di firma e durata.
 * Tappe: metà contratto, 75%, in scadenza (6 mesi prima della fine), scaduto.
 * "tappa" è l'ultima raggiunta; "daGestire" è vera se non è ancora stata segnata come gestita (scadenza_vista).
 */
export function contratto(p, oggi) {
  if (p.stato !== 'conclusa' || !p.data_firma || !(p.durata_mesi > 0)) return null;
  const inizio = p.data_firma;
  const fine = addMonths(inizio, p.durata_mesi);
  const tot = giorni(inizio, fine);
  const al = (f) => new Date(Date.parse(inizio) + Math.round(tot * f) * 86400000).toISOString().slice(0, 10);
  const tappe = [
    { key: 'meta', data: al(0.5), titolo: 'Metà contratto', testo: 'ha superato il 50% del contratto' },
    { key: '75', data: al(0.75), titolo: '75% del contratto', testo: 'ha superato il 75% del contratto' },
    { key: 'scadenza', data: addMonths(fine, -MESI_PREAVVISO), titolo: 'Contratto in scadenza', testo: `scade il ${fine.slice(8, 10)}/${fine.slice(5, 7)}/${fine.slice(0, 4)}` },
    { key: 'scaduto', data: fine, titolo: 'Contratto scaduto', testo: `è scaduto il ${fine.slice(8, 10)}/${fine.slice(5, 7)}/${fine.slice(0, 4)}` },
  ].filter((t) => t.data > inizio).sort((a, b) => a.data.localeCompare(b.data));
  const raggiunte = tappe.filter((t) => t.data <= oggi);
  const tappa = raggiunte[raggiunte.length - 1] ?? null;
  const vista = tappe.findIndex((t) => t.key === p.scadenza_vista);
  const prossima = tappe.find((t) => t.data > oggi) ?? null;
  return {
    inizio, fine, tappe, tappa, prossima,
    perc: Math.min(1, Math.max(0, giorni(inizio, oggi) / tot)),
    daGestire: !!tappa && tappe.indexOf(tappa) > vista,
  };
}

// ---------- Offerte dei fornitori ----------
export const STATI_OFFERTA = { ricevuta: 'Ricevuta', inviata: 'Inviata al cliente', accettata: 'Accettata', scartata: 'Scartata' };
export const OFFERTA_KIND = { ricevuta: 'warn', inviata: 'info', accettata: 'good', scartata: 'bad' };
export const offertaAperta = (o) => o.stato === 'ricevuta' || o.stato === 'inviata';

// ---------- Tipologia di società ----------
export const FORME_GIURIDICHE = {
  semplice: 'Società semplice', individuale: 'Ditta individuale', snc: 'Snc', sas: 'Sas', spa: 'Spa', sapa: 'Sapa', srl: 'Srl', cooperativa: 'Società cooperativa',
};
/** Tipologia di società letta dalla ragione sociale ("ROSSI S.R.L." → srl); null se il nome non la indica. */
export function formaDaNome(nome) {
  const t = ` ${String(nome ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ')} `
    .replace(/\b([a-z]) (?=[a-z]\b)/g, '$1'); // "s r l" → "srl"
  if (/coop|cooperativ/.test(t)) return 'cooperativa';
  if (/ sapa /.test(t)) return 'sapa';
  if (/ srls? /.test(t)) return 'srl';
  if (/ spa /.test(t)) return 'spa';
  if (/ sas /.test(t)) return 'sas';
  if (/ snc /.test(t)) return 'snc';
  if (/ ss |societa semplice|soc semplice/.test(t)) return 'semplice';
  if (/ditta individuale/.test(t)) return 'individuale';
  return null;
}

// Società di capitali e di persone: decide quali documenti chiedere (la ditta individuale segue le società di persone).
export const GRUPPI_SOCIETA = {
  capitali: { titolo: 'Società di capitali', forme: ['srl', 'spa', 'sapa', 'cooperativa'] },
  persone: { titolo: 'Società di persone e ditte individuali', forme: ['snc', 'sas', 'semplice', 'individuale'] },
};
export const gruppoSocieta = (forma) => Object.entries(GRUPPI_SOCIETA).find(([, g]) => g.forme.includes(forma))?.[0] ?? null;
export const righeDocumenti = (testo) => String(testo ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
/** Testo pronto da incollare in un'email o in WhatsApp. */
export const testoDocumenti = (gruppo, testo) => `Documenti da preparare (${GRUPPI_SOCIETA[gruppo].titolo.toLowerCase()}):\n${righeDocumenti(testo).map((r) => `- ${r}`).join('\n')}`;

// ---------- Obiettivi sul valore dei beni ----------
/**
 * Valore dei beni dell'anno, mese per mese e per settore: firmato e in lavorazione (escluse perse e bocciate),
 * più il firmato dell'anno prima per settore. Le pratiche senza mese contano nei totali ma non nel grafico.
 */
export function riepilogoBeni(pratiche, anno) {
  const mesi = MESI.map((nome, i) => ({ mese: i + 1, nome, firmato: 0, lavorazione: 0 }));
  const senzaMese = { firmato: 0, lavorazione: 0 };
  const settori = new Map();
  const settore = (k) => settori.get(k) ?? settori.set(k, { nome: k, firmato: 0, lavorazione: 0, prec: 0 }).get(k);
  let prec = 0;
  for (const p of pratiche) {
    if (isKO(p)) continue;
    const c = competenza(p);
    const v = n(p.valore_bene);
    if (c.anno === anno - 1 && isFirmata(p)) { prec += v; settore(categoriaBene(p)).prec += v; continue; }
    if (c.anno !== anno) continue;
    const k = isFirmata(p) ? 'firmato' : 'lavorazione';
    (c.mese ? mesi[c.mese - 1] : senzaMese)[k] += v;
    settore(categoriaBene(p))[k] += v;
  }
  const tot = (k) => mesi.reduce((s, m) => s + m[k], 0) + senzaMese[k];
  return { mesi, senzaMese, firmato: tot('firmato'), lavorazione: tot('lavorazione'), prec, settori };
}

/** Firmato e obiettivo sul valore dei beni per ogni anno (vista "Tutto"). */
export function beniPerAnno(pratiche, obiettiviBeni) {
  const anni = new Map();
  const riga = (a) => anni.get(a) ?? anni.set(a, { anno: a, firmato: 0, lavorazione: 0, obiettivo: 0 }).get(a);
  for (const p of pratiche) {
    const a = competenza(p).anno;
    if (!a || isKO(p)) continue;
    riga(a)[isFirmata(p) ? 'firmato' : 'lavorazione'] += n(p.valore_bene);
  }
  for (const o of obiettiviBeni) if (o.categoria === '') riga(o.anno).obiettivo = n(o.importo);
  return [...anni.values()].sort((a, b) => b.anno - a.anno);
}
