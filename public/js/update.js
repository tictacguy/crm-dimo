// Aggiornamento automatico: banner in dashboard e scheda nelle impostazioni.
import { html, useState, useEffect } from '/vendor/preact.js';
import { Icon, toast, fdate } from './ui.js';
import { api } from './store.js';

const REPO_URL = 'https://github.com/tictacguy/crm-dimo';
let status = null;
let phase = null; // null | 'download' | 'riavvio'
const subs = new Set();
const publish = () => subs.forEach((f) => f({}));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function refresh(force) {
  try {
    status = await (force ? api('POST', 'update/check') : api('GET', 'update'));
  } catch (e) {
    status = { ...(status || {}), error: e.message };
  }
  publish();
}

function useUpdate() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    if (!status) refresh(false);
    return () => subs.delete(f);
  }, []);
  return { status, phase };
}

async function apply() {
  if (!confirm('Scaricare e installare la nuova versione del CRM?\n\nPrima viene fatto un backup del database; il CRM si riavvia da solo in pochi secondi.')) return;
  phase = 'download';
  publish();
  let target;
  try {
    target = (await api('POST', 'update')).sha;
  } catch (e) {
    toast(e.message, 'err');
    phase = null;
    return publish();
  }
  phase = 'riavvio';
  publish();
  // Il server si riavvia: si aspetta che risponda con la nuova versione, poi si ricarica la pagina.
  const start = Date.now();
  while (Date.now() - start < 120000) {
    await sleep(1500);
    try {
      const h = await (await fetch('/api/health', { cache: 'no-store' })).json();
      if (h.sha === target || Date.now() - start > 45000) return location.reload();
    } catch { /* ancora in riavvio */ }
  }
  location.reload();
}

const PHASE_TEXT = { download: 'Download e installazione in corso…', riavvio: 'Riavvio del CRM…' };

/** Banner in dashboard quando su GitHub c'è una versione più recente. */
export function UpdateBanner() {
  const { status: st, phase: ph } = useUpdate();
  if (!st?.available && !ph) return null;
  return html`<div class="banner" role="status">
    <span class="banner-icon"><${Icon} name="refresh" /></span>
    <div class="grow"><strong>${ph ? PHASE_TEXT[ph] : 'È disponibile una nuova versione del CRM'}</strong>
      <small class="muted block">${ph ? 'Non chiudere la pagina: si ricarica da sola.' : [st.latest?.message, st.latest?.date && `pubblicata il ${fdate(st.latest.date.slice(0, 10))}`].filter(Boolean).join(' · ')}</small></div>
    <button class="btn primary" disabled=${!!ph} onClick=${apply}><${Icon} name="refresh" />${ph ? 'Aggiornamento…' : 'Aggiorna'}</button>
  </div>`;
}

/** Scheda "Versione e aggiornamenti" nelle impostazioni. */
export function UpdateCard() {
  const { status: st, phase: ph } = useUpdate();
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    await refresh(true);
    setChecking(false);
    if (!status?.error) toast(status?.available ? 'Nuova versione disponibile' : 'Il CRM è aggiornato');
  };
  const run = st?.running;
  return html`<div class="card pad">
    <div class="card-head"><h2>Versione e aggiornamenti</h2>
      ${st && !st.error && html`<span class=${`badge ${st.available ? 'warn' : 'good'}`}><i></i>${st.available ? 'Aggiornamento disponibile' : 'Aggiornato'}</span>`}</div>
    <dl class="kv">
      <dt>In uso</dt><dd>${!run ? '…' : run.source === 'aggiornamento' ? html`Aggiornamento <code>${run.sha.slice(0, 7)}</code>${run.date && ` del ${fdate(run.date.slice(0, 10))}`}` : 'Versione installata con Docker'}</dd>
      <dt>Ultima su GitHub</dt><dd>${st?.latest ? html`<code>${st.latest.sha.slice(0, 7)}</code> ${st.latest.message}${st.latest.date && html` <span class="muted">· ${fdate(st.latest.date.slice(0, 10))}</span>`}` : '—'}</dd>
      <dt>Ultimo controllo</dt><dd>${st?.checkedAt ? new Date(st.checkedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</dd>
    </dl>
    ${st?.error && html`<p class="err small">${st.error}</p>`}
    <p class="muted small">Il CRM controlla ogni 6 ore il repository <a class="link" href=${REPO_URL} target="_blank" rel="noopener">${REPO_URL.replace('https://', '')}</a>. Prima di aggiornare fa un backup del database; i dati e gli allegati non vengono toccati.</p>
    <div class="actions left">
      <button class="btn" onClick=${check} disabled=${checking || !!ph}><${Icon} name="refresh" />${checking ? 'Controllo…' : 'Controlla ora'}</button>
      ${(st?.available || ph) && html`<button class="btn primary" onClick=${apply} disabled=${!!ph}><${Icon} name="download" />${ph ? PHASE_TEXT[ph] : 'Aggiorna ora'}</button>`}
    </div>
  </div>`;
}
