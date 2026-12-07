// Timeline del cliente: ogni modifica a cliente, pratiche, attività e allegati lascia un evento
// e aggiorna la data di "ultima modifica" del cliente.
import { STATI_CLIENTE, STATI_PRATICA, FORME_GIURIDICHE } from '../public/js/calc.js';

/** Data odierna nel fuso italiano (il container gira in UTC). */
export const oggiItalia = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());

const LABELS = {
  clienti: {
    ragione_sociale: 'Ragione sociale', forma_giuridica: 'Tipologia società', settore: 'Settore', provincia: 'Provincia', referente: 'Referente', email: 'Email', telefono: 'Telefono',
    stato: 'Stato', mail_inviata: 'Mail mandata', data_primo_contatto: 'Primo contatto', follow_up: 'Follow-up', quando_acquistare: 'Quando vuole acquistare',
    note: 'Cosa mi ha detto', note_extra: 'Altre note',
  },
  pratiche: {
    stato: 'Esito', esito_note: 'Commento', banca: 'Banca', tipologia_bene: 'Bene', valore_bene: 'Valore bene', data_incarico: 'Incarico',
    data_istruttoria: 'Istruttoria', data_esito: 'Data esito', data_firma: 'Firma', firmata: 'Conta nel firmato', perc_provvigione: '% provvigione',
    provv_pagata: 'Provvigione pagata', polizza_pagata: 'Polizza pagata', numero: 'Numero',
  },
};
const LONG = new Set(['note', 'note_extra', 'esito_note', 'telefono', 'email']);

function fmt(col, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (col === 'stato') return STATI_PRATICA[v] || STATI_CLIENTE[v] || v;
  if (col === 'forma_giuridica') return FORME_GIURIDICHE[v] || v;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  if (['mail_inviata', 'firmata', 'provv_pagata', 'polizza_pagata'].includes(col)) return v ? 'Sì' : 'No';
  if (col === 'perc_provvigione') return `${Math.round(v * 10000) / 100}%`;
  return String(v);
}

/** Descrive in testo i campi cambiati tra due versioni di un record (solo i campi rilevanti). */
export function diffTesto(table, before, after) {
  const parts = [];
  for (const [col, label] of Object.entries(LABELS[table] || {})) {
    if (!(col in after)) continue;
    const a = before?.[col] ?? null, b = after[col] ?? null;
    if (a === b || (a === null && b === '')) continue;
    parts.push(LONG.has(col) ? `${label} modificato` : `${label}: ${fmt(col, a)} → ${fmt(col, b)}`);
  }
  return parts.join(' · ');
}

export function logEvento(db, { cliente_id, pratica_id = null, tipo, testo }) {
  if (!cliente_id) return;
  db.prepare('INSERT INTO eventi (cliente_id, pratica_id, ts, tipo, testo) VALUES (?, ?, ?, ?, ?)').run(cliente_id, pratica_id, new Date().toISOString(), tipo, testo);
  db.prepare('UPDATE clienti SET ultimo_aggiornamento = ? WHERE id = ?').run(oggiItalia(), cliente_id);
}

export const praticaNome = (p) => [p.numero ? `n. ${p.numero}` : null, p.tipologia_bene, p.banca].filter(Boolean).join(' · ') || 'senza numero';
