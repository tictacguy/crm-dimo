import XLSX from 'xlsx';
import { calcPratica, categoriaBene, contratto, STATI_PRATICA, STATI_CLIENTE, STATI_OFFERTA, FORME_GIURIDICHE } from '../public/js/calc.js';
import { createPdf, wrap } from './pdf.js';

const yn = (v) => (v === 1 ? 'SI' : v === 0 ? 'NO' : '');

/** Esporta tutti i dati in un file Excel leggibile (un foglio per area). */
export function exportWorkbook(all, oggi = new Date().toISOString().slice(0, 10)) {
  const clienti = new Map(all.clienti.map((c) => [c.id, c]));
  const extraBy = new Map();
  for (const e of all.extra) extraBy.set(e.pratica_id, [...(extraBy.get(e.pratica_id) || []), e]);

  const wb = XLSX.utils.book_new();
  const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{}]), name);

  add('Pratiche', all.pratiche.map((p) => {
    const ex = extraBy.get(p.id) || [];
    const c = calcPratica(p, ex);
    return {
      Anno: p.anno, Mese: p.mese, Numero: p.numero, Tipo: p.tipo === 'nlt' ? 'NLT' : 'Leasing',
      Cliente: clienti.get(p.cliente_id)?.ragione_sociale ?? '', Stato: STATI_PRATICA[p.stato] ?? p.stato,
      'Banca/Società': p.banca, 'Tipologia bene': p.tipologia_bene, 'Settore bene': categoriaBene(p), Fornitore: p.fornitore, 'Valore bene': p.valore_bene,
      Anticipo: p.anticipo, 'Durata (mesi)': p.durata_mesi, 'Canone mensile': p.canone_mensile, Riscatto: p.riscatto_perc,
      'Tipo polizza': p.tipo_polizza, 'Canone polizza': p.canone_polizza, 'Tipo tasso': p.tasso_tipo, Tasso: p.tasso,
      Sabatini: yn(p.sabatini), 'Sabatini (piano)': yn(p.sabatini_piano), '4.0': yn(p.industria40), 'Costo interno': p.costo_interno,
      Incarico: p.data_incarico, Istruttoria: p.data_istruttoria, Esito: p.data_esito, Firma: p.data_firma, 'Fine contratto': contratto(p, oggi)?.fine ?? null, 'Note esito': p.esito_note,
      '% provvigione': p.perc_provvigione, 'Livello %': p.livello_provvigione, 'Provv. lorda NLT': p.tipo === 'nlt' ? round(c.uninet) : null, 'Quota segnalatore': p.quota_segnalatore,
      Polizza: p.polizza, 'Premio polizza': p.premio_polizza, 'Quota Mercurio': p.quota_mercurio, 'Quota agente': p.quota_agente,
      Extra: ex.map((e) => `${e.tipo}: ${e.importo} (${e.livello})`).join('; '),
      'Provv. Uninet': round(c.uninet), 'Provv. Mercurio': round(c.mercurio), 'Totale Mercurio netto': round(c.nettoMercurio), 'TOTALE AGENTE': round(c.totaleAgente),
      'Provv. pagata': yn(p.provv_pagata), 'Polizza pagata': yn(p.polizza_pagata), Referente: p.referente_nome, Telefono: p.referente_telefono, Note: p.note,
    };
  }));
  add('Clienti', all.clienti.map((c) => ({
    Azienda: c.ragione_sociale, 'Tipologia società': FORME_GIURIDICHE[c.forma_giuridica] ?? '', Settore: c.settore, 'Partita IVA': c.partita_iva, 'Codice fiscale': c.codice_fiscale, Indirizzo: c.indirizzo, CAP: c.cap, Comune: c.comune, Provincia: c.provincia,
    Stato: STATI_CLIENTE[c.stato] ?? '', Referente: [c.referente, c.referente_cognome].filter(Boolean).join(' '),
    Email: c.email, Telefono: c.telefono, 'Mail inviata': yn(c.mail_inviata), 'Primo contatto': c.data_primo_contatto, 'Follow up': c.follow_up,
    'Quando vuole acquistare': c.quando_acquistare, 'Cosa mi ha detto': c.note, 'Altre note': c.note_extra, 'Ultimo aggiornamento': c.ultimo_aggiornamento,
  })));
  const fornitori = new Map((all.fornitori ?? []).map((f) => [f.id, f]));
  add('Fornitori', (all.fornitori ?? []).map((f) => ({ Fornitore: f.ragione_sociale, Categoria: f.categoria, Referente: f.referente, Telefono: f.telefono, Email: f.email, Provincia: f.provincia, Note: f.note })));
  add('Offerte', (all.offerte ?? []).map((o) => ({ Data: o.data, Fornitore: fornitori.get(o.fornitore_id)?.ragione_sociale ?? '', Cliente: clienti.get(o.cliente_id)?.ragione_sociale ?? '', Bene: o.bene, Importo: o.importo, Stato: STATI_OFFERTA[o.stato] ?? o.stato, Note: o.note })));
  add('Incassi', all.incassi.map((i) => ({ Data: i.data, Importo: i.importo, Cliente: clienti.get(i.cliente_id)?.ragione_sociale ?? '', Note: i.note })));
  add('Attività', all.attivita.map((a) => ({ Data: a.data, Ora: a.ora, Attività: a.titolo, Cliente: clienti.get(a.cliente_id)?.ragione_sociale ?? '', Completata: yn(a.completata), Note: a.note })));
  add('Obiettivi', all.obiettivi.map((o) => ({ Anno: o.anno, Mese: o.mese === 0 ? 'ANNUALE' : o.mese, Obiettivo: o.importo })));
  add('Banche', all.banche.map((b) => ({ Banca: b.nome, 'Importo minimo': b.importo_minimo, 'Anni usato': b.anni_usato, Anticipo: b.anticipo, MCC: b.mcc, Delibera: b.delibera, Note: b.note, 'Documenti società di capitali': b.documenti_capitali, 'Documenti società di persone': b.documenti_persone })));
  add('Tassi', all.tassi.map((t) => ({ Categoria: t.categoria, Descrizione: t.descrizione, Provvigione: t.provvigione, Tasso: t.tasso, Durata: t.durata, Anticipo: t.anticipo, Note: t.note })));
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

const round = (v) => Math.round(v * 100) / 100;

const EUR = '#,##0.00 "€"';
const PCT = '0.00%';

/**
 * Scheda di una pratica (dati principali ed economics, catena Uninet → Mercurio → agente):
 * la stessa struttura alimenta l'export Excel e quello PDF.
 * Riga: { label, v, f } con f = 'eur' | 'pct' | 'date' | undefined (testo/numero).
 */
export function schedaPratica(p, cliente, extras) {
  const c = calcPratica(p, extras);
  const nlt = p.tipo === 'nlt';
  const sezioni = [];
  let righe;
  const sez = (titolo) => { righe = []; sezioni.push({ titolo, righe }); };
  const r = (label, v, f) => { if (v !== null && v !== undefined && v !== '') righe.push({ label, v: f === 'eur' && typeof v === 'number' ? round(v) : v, f }); };

  sez('Dati principali');
  r('Cliente', cliente?.ragione_sociale);
  r('Tipo', nlt ? 'Noleggio lungo termine' : 'Leasing / finanziamento');
  r('Esito', STATI_PRATICA[p.stato] ?? p.stato);
  r('Note esito', p.esito_note);
  r('Competenza', p.mese && p.anno ? `${String(p.mese).padStart(2, '0')}/${p.anno}` : p.anno);
  r('Banca / società', p.banca);
  r('Tipologia bene', p.tipologia_bene);
  r('Fornitore', p.fornitore);
  r('Referente', p.referente_nome);
  r('Telefono referente', p.referente_telefono);
  sez('Iter');
  r('Incarico', p.data_incarico, 'date'); r('Istruttoria', p.data_istruttoria, 'date'); r('Esito', p.data_esito, 'date'); r('Firma contratto', p.data_firma, 'date');
  sez('Finanziamento');
  r('Valore bene', p.valore_bene, 'eur');
  r('Anticipo', p.anticipo, 'eur');
  r('Durata (mesi)', p.durata_mesi);
  r('Canone mensile', p.canone_mensile, 'eur');
  r('Riscatto', p.riscatto_perc, 'pct');
  r('Tipo tasso', p.tasso_tipo);
  r('Tasso', p.tasso, 'pct');
  r('Tipo polizza', p.tipo_polizza);
  r('Canone polizza', p.canone_polizza, 'eur');
  r('Sabatini', yn(p.sabatini)); r('Sabatini (piano)', yn(p.sabatini_piano)); r('Industria 4.0', yn(p.industria40));
  r('Costo interno', p.costo_interno, 'eur');
  sez('Economics');
  if (nlt) {
    if (p.perc_provvigione != null) r('% sul valore del veicolo', p.perc_provvigione, 'pct');
    r('Provvigioni totali', c.uninet, 'eur');
    r('Quota segnalatore', p.quota_segnalatore, 'eur');
  } else {
    r('% provvigione', p.perc_provvigione, 'pct');
    r('Livello %', p.livello_provvigione === 'mercurio' ? 'Mercurio' : 'Uninet');
    if (p.livello_provvigione !== 'mercurio') r('Provvigione Uninet', c.uninet, 'eur');
  }
  r('Provvigione Mercurio', c.mercurio, 'eur');
  r('Quota Mercurio', p.quota_mercurio ?? 0.7, 'pct');
  r('Quota agente', p.quota_agente ?? 0.7, 'pct');
  r('Provvigione agente', c.provvAgente, 'eur');
  if (p.polizza) { r('Polizza (Mercurio)', p.polizza, 'eur'); r('Polizza (agente)', c.polizzaAgente, 'eur'); }
  if (p.premio_polizza) { r('Premio polizza (Mercurio)', p.premio_polizza, 'eur'); r('Premio polizza (agente)', c.premioAgente, 'eur'); }
  for (const e of c.extra) r(`Extra · ${e.tipo} (${e.livello === 'mercurio' ? 'Mercurio' : 'Uninet'} ${round(Number(e.importo) || 0)} €) → agente`, e.agente, 'eur');
  sez('Totali');
  r('Totale Mercurio', c.totaleMercurio, 'eur');
  r('Lasciato a Uninet', c.uninetLasciato, 'eur');
  r('Mercurio netto (dopo agente)', c.nettoMercurio, 'eur');
  r('TOTALE AGENTE', c.totaleAgente, 'eur');
  r('Provvigione pagata', yn(p.provv_pagata)); r('Polizza pagata', yn(p.polizza_pagata));

  return {
    titolo: `Pratica${p.numero ? ` n. ${p.numero}` : ''}`,
    cliente: cliente?.ragione_sociale ?? '',
    esito: STATI_PRATICA[p.stato] ?? p.stato,
    sottotitolo: [nlt ? 'Noleggio lungo termine' : 'Leasing / finanziamento', p.banca, p.tipologia_bene].filter(Boolean).join(' · '),
    kpi: [
      { label: 'Valore bene', v: Number(p.valore_bene) || 0 },
      { label: 'Totale Mercurio', v: round(c.totaleMercurio) },
      { label: 'Totale agente', v: round(c.totaleAgente), forte: true },
    ],
    sezioni: sezioni.filter((x) => x.righe.length),
    note: p.note || '',
  };
}

const serialeData = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);

/** Export Excel della pratica. */
export function exportPratica(p, cliente, extras) {
  const s = schedaPratica(p, cliente, extras);
  const rows = [[`${s.titolo} · ${s.cliente}`]];
  for (const sez of s.sezioni) {
    rows.push([], [sez.titolo.toUpperCase()]);
    for (const { label, v, f } of sez.righe) {
      if (f === 'date') rows.push([label, { t: 'n', v: serialeData(v), z: 'dd/mm/yyyy' }]);
      else if ((f === 'eur' || f === 'pct') && typeof v === 'number') rows.push([label, { t: 'n', v, z: f === 'eur' ? EUR : PCT }]);
      else rows.push([label, v]);
    }
  }
  if (s.note) rows.push([], ['NOTE'], [s.note]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 44 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pratica');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

const eurFmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const pctFmt = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 3 });
const testo = ({ v, f }) => {
  if (f === 'date') return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  if (f === 'eur' && typeof v === 'number') return eurFmt.format(v);
  if (f === 'pct' && typeof v === 'number') return pctFmt.format(v);
  return String(v);
};

/** Export PDF della pratica: A4 con intestazione, riquadri dei totali, sezioni e note. */
export function exportPraticaPdf(p, cliente, extras, { oggi = new Date() } = {}) {
  const s = schedaPratica(p, cliente, extras);
  const pdf = createPdf().addPage();
  const M = 48, R = pdf.width - M, BOTTOM = pdf.height - 60;
  const grigio = '#6b6b6b', linea = '#e2e2e2';
  let y = 56;

  // Intestazione
  pdf.text(M, y, s.titolo, { size: 20, bold: true });
  pdf.text(R, y - 4, s.esito, { size: 10, bold: true, align: 'right', color: '#257de0' });
  y += 20;
  pdf.text(M, y, s.cliente, { size: 13 });
  y += 16;
  if (s.sottotitolo) pdf.text(M, y, s.sottotitolo, { size: 9, color: grigio });
  y += 14;
  pdf.line(M, y, R, y, { color: '#111111', width: 1 });
  y += 16;

  // Riquadri con i numeri principali
  const gap = 10, bw = (R - M - gap * (s.kpi.length - 1)) / s.kpi.length;
  s.kpi.forEach((k, i) => {
    const x = M + i * (bw + gap);
    pdf.rect(x, y, bw, 52, k.forte ? { fill: '#111111' } : { fill: '#f4f4f4' });
    pdf.text(x + 12, y + 18, k.label.toUpperCase(), { size: 7.5, bold: true, color: k.forte ? '#bbbbbb' : grigio });
    pdf.text(x + 12, y + 40, eurFmt.format(k.v), { size: 15, bold: true, color: k.forte ? '#ffffff' : '#111111' });
  });
  y += 52 + 22;

  const nuovaPagina = () => { pdf.addPage(); y = 56; };
  for (const sez of s.sezioni) {
    if (y + 40 > BOTTOM) nuovaPagina();
    pdf.text(M, y, sez.titolo.toUpperCase(), { size: 8.5, bold: true, color: grigio });
    y += 6;
    pdf.line(M, y, R, y, { color: '#111111', width: 0.75 });
    y += 4;
    for (const riga of sez.righe) {
      const valore = testo(riga);
      const forte = /^TOTALE/.test(riga.label);
      const righe = wrap(valore, 9.5, (R - M) * 0.55, forte);
      const h = 8 + righe.length * 12;
      if (y + h > BOTTOM) nuovaPagina();
      if (forte) pdf.rect(M, y, R - M, h, { fill: '#f4f4f4' });
      pdf.text(M + 4, y + 13, riga.label, { size: 9.5, bold: forte, color: forte ? '#111111' : '#333333' });
      righe.forEach((t, i) => pdf.text(R - 4, y + 13 + i * 12, t, { size: 9.5, bold: forte, align: 'right' }));
      y += h;
      pdf.line(M, y, R, y, { color: linea });
    }
    y += 20;
  }
  if (s.note) {
    if (y + 40 > BOTTOM) nuovaPagina();
    pdf.text(M, y, 'NOTE', { size: 8.5, bold: true, color: grigio });
    y += 6;
    pdf.line(M, y, R, y, { color: '#111111', width: 0.75 });
    y += 16;
    for (const t of wrap(s.note, 9.5, R - M - 8)) {
      if (y > BOTTOM) nuovaPagina();
      pdf.text(M + 4, y, t, { size: 9.5, color: '#333333' });
      y += 13;
    }
  }

  const data = oggi.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' });
  pdf.eachPage((n, tot) => {
    pdf.line(M, pdf.height - 40, R, pdf.height - 40, { color: linea });
    pdf.text(M, pdf.height - 26, `DIMO CRM · ${s.titolo} · ${s.cliente} · esportata il ${data}`, { size: 7.5, color: grigio });
    pdf.text(R, pdf.height - 26, `${n} / ${tot}`, { size: 7.5, color: grigio, align: 'right' });
  });
  return pdf.toBuffer(`${s.titolo} - ${s.cliente}`);
}
