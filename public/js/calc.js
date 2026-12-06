// Logica di calcolo condivisa tra browser e server (stesse formule dell'Excel).

export const n = (v, d = 0) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export const STATI_PRATICA = {
  in_attesa: 'In attesa',
  in_elaborazione: 'In elaborazione',
  conclusa: 'Conclusa',
  persa: 'Persa',
};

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
 *  - nlt: Mercurio = provvigione lorda − quota segnalatore
 *  Agente = Mercurio × quota_agente. Polizza e premio sono importi a livello Mercurio.
 *  Gli extra (mandato, sabatini, iperammortamento, mediazione…) seguono la stessa catena.
 */
export function calcPratica(p, extras = []) {
  const qm = n(p.quota_mercurio, 0.7);
  const qa = n(p.quota_agente, 0.7);
  let uninet = 0;
  let mercurio = 0;
  if (p.tipo === 'nlt') {
    uninet = n(p.provvigione_lorda);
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
export function riepilogoAnno(anno, pratiche, extraByPratica, incassi, obiettivi, obiettivoMensileDefault = 0) {
  const mesi = MESI.map((nome, i) => ({ mese: i + 1, nome, firmato: 0, lavorazione: 0, aperto: 0, incassato: 0, obiettivo: 0, pratiche: 0 }));
  for (const p of pratiche) {
    const c = competenza(p);
    if (c.anno !== anno || !c.mese) continue;
    const m = mesi[c.mese - 1];
    m.pratiche++;
    if (p.stato === 'persa') continue;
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
    obiettivoAnnuale: ob.get(0) ?? sum('obiettivo'),
    firmato: sum('firmato'),
    aperto: sum('aperto'),
    incassato: sum('incassato'),
    trimestri: [0, 1, 2, 3].map((q) => {
      const s = mesi.slice(q * 3, q * 3 + 3);
      const obiettivo = s.reduce((a, m) => a + m.obiettivo, 0);
      const firmato = s.reduce((a, m) => a + m.firmato, 0);
      return { nome: `Trimestre ${q + 1}`, mesi: s, obiettivo, firmato, delta: firmato - obiettivo };
    }),
  };
}
