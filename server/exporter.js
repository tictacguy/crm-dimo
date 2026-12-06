import XLSX from 'xlsx';
import { calcPratica, STATI_PRATICA, STATI_CLIENTE } from '../public/js/calc.js';

const yn = (v) => (v === 1 ? 'SI' : v === 0 ? 'NO' : '');

/** Esporta tutti i dati in un file Excel leggibile (un foglio per area). */
export function exportWorkbook(all) {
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
      'Banca/Società': p.banca, 'Tipologia bene': p.tipologia_bene, Fornitore: p.fornitore, 'Valore bene': p.valore_bene,
      Anticipo: p.anticipo, 'Durata (mesi)': p.durata_mesi, 'Canone mensile': p.canone_mensile, Riscatto: p.riscatto_perc,
      'Tipo polizza': p.tipo_polizza, 'Canone polizza': p.canone_polizza, 'Tipo tasso': p.tasso_tipo, Tasso: p.tasso,
      Sabatini: yn(p.sabatini), 'Sabatini (piano)': yn(p.sabatini_piano), '4.0': yn(p.industria40), 'Costo interno': p.costo_interno,
      Incarico: p.data_incarico, Istruttoria: p.data_istruttoria, Esito: p.data_esito, Firma: p.data_firma, 'Note esito': p.esito_note,
      '% provvigione': p.perc_provvigione, 'Livello %': p.livello_provvigione, 'Provv. lorda NLT': p.provvigione_lorda, 'Quota segnalatore': p.quota_segnalatore,
      Polizza: p.polizza, 'Premio polizza': p.premio_polizza, 'Quota Mercurio': p.quota_mercurio, 'Quota agente': p.quota_agente,
      Extra: ex.map((e) => `${e.tipo}: ${e.importo} (${e.livello})`).join('; '),
      'Provv. Uninet': round(c.uninet), 'Provv. Mercurio': round(c.mercurio), 'Totale Mercurio netto': round(c.nettoMercurio), 'TOTALE AGENTE': round(c.totaleAgente),
      'Provv. pagata': yn(p.provv_pagata), 'Polizza pagata': yn(p.polizza_pagata), Referente: p.referente_nome, Telefono: p.referente_telefono, Note: p.note,
    };
  }));
  add('Clienti', all.clienti.map((c) => ({
    Azienda: c.ragione_sociale, Settore: c.settore, Provincia: c.provincia, Stato: STATI_CLIENTE[c.stato] ?? '', Referente: c.referente,
    Email: c.email, Telefono: c.telefono, 'Mail inviata': yn(c.mail_inviata), 'Primo contatto': c.data_primo_contatto, 'Follow up': c.follow_up,
    'Quando vuole acquistare': c.quando_acquistare, 'Cosa mi ha detto': c.note, 'Altre note': c.note_extra, 'Ultimo aggiornamento': c.ultimo_aggiornamento,
  })));
  add('Incassi', all.incassi.map((i) => ({ Data: i.data, Importo: i.importo, Cliente: clienti.get(i.cliente_id)?.ragione_sociale ?? '', Note: i.note })));
  add('Attività', all.attivita.map((a) => ({ Data: a.data, Ora: a.ora, Attività: a.titolo, Cliente: clienti.get(a.cliente_id)?.ragione_sociale ?? '', Completata: yn(a.completata), Note: a.note })));
  add('Obiettivi', all.obiettivi.map((o) => ({ Anno: o.anno, Mese: o.mese === 0 ? 'ANNUALE' : o.mese, Obiettivo: o.importo })));
  add('Banche', all.banche.map((b) => ({ Banca: b.nome, 'Importo minimo': b.importo_minimo, 'Anni usato': b.anni_usato, Anticipo: b.anticipo, MCC: b.mcc, Delibera: b.delibera, Note: b.note })));
  add('Tassi', all.tassi.map((t) => ({ Categoria: t.categoria, Descrizione: t.descrizione, Provvigione: t.provvigione, Tasso: t.tasso, Durata: t.durata, Anticipo: t.anticipo, Note: t.note })));
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

const round = (v) => Math.round(v * 100) / 100;
