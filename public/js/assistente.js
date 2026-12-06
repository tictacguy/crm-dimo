// Pannello "Assistente": chat con il modello AI che legge i dati del CRM tramite le API del server.
import { html, useState, useEffect, useRef } from '/vendor/preact.js';
import { Icon, Drawer, markdown } from './ui.js';
import { api } from './store.js';

/** Assistente temporaneamente disattivato: rimettere true per mostrare di nuovo il pulsante. */
export const ASSISTENTE_ATTIVO = false;

const KEY = 'crm-assistente';
const ESEMPI = [
  'Quanto ho firmato quest\'anno e quanto manca all\'obiettivo?',
  'Quali clienti devo richiamare?',
  'Quante pratiche ho in attesa e con quali banche?',
  'Quanto ho lasciato a Uninet e a Mercurio quest\'anno?',
];
const STRUMENTI = {
  panoramica: 'panoramica', cerca_clienti: 'clienti', dettaglio_cliente: 'scheda cliente', cerca_pratiche: 'pratiche', dettaglio_pratica: 'dettaglio pratica',
  riepilogo_anno: 'riepilogo anno', analisi_provvigioni: 'analisi provvigioni', attivita: 'calendario', incassi: 'incassi', banche: 'banche', calcola_rata: 'preventivatore',
};
const loadHistory = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; }
};

export function Assistente({ onClose }) {
  const [msgs, setMsgs] = useState(loadHistory);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState(null);
  const list = useRef();
  const input = useRef();
  useEffect(() => {
    input.current?.focus();
    api('GET', 'assistente').then(setCfg).catch(() => setCfg({ configured: false }));
  }, []);
  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-40)));
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);

  const send = async (text = q) => {
    text = text.trim();
    if (!text || busy) return;
    const next = [...msgs, { role: 'user', content: text }];
    setMsgs(next);
    setQ('');
    setBusy(true);
    try {
      const r = await api('POST', 'assistente', { messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) });
      setMsgs([...next, { role: 'assistant', content: r.reply, strumenti: r.strumenti }]);
    } catch (e) {
      setMsgs([...next, { role: 'assistant', content: e.message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const off = cfg && !cfg.configured;
  return html`<${Drawer} title="Assistente" subtitle=${off ? 'Non configurato' : `Risponde sui dati del CRM${cfg?.model ? ` · ${cfg.model}` : ''}`} onClose=${onClose}
    footer=${html`<div class="composer">
      <textarea ref=${input} class="input" rows="2" placeholder=${off ? 'Assistente non configurato' : 'Chiedi qualcosa sui tuoi clienti, pratiche, provvigioni…'} value=${q} disabled=${off}
        onInput=${(e) => setQ(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Domanda per l'assistente"></textarea>
      <div class="composer-actions">
        ${msgs.length > 0 && html`<button class="btn ghost sm" onClick=${() => setMsgs([])} disabled=${busy}>Nuova chat</button>`}
        <button class="btn primary" onClick=${() => send()} disabled=${busy || off || !q.trim()} aria-label="Invia"><${Icon} name="send" />Invia</button>
      </div>
    </div>`}>
    <div class="chat" ref=${list} aria-live="polite">
      ${off && html`<div class="notice warn"><${Icon} name="alert" /><span>Per attivarlo aggiungi la chiave nel file <code>.env</code> accanto ad <code>avvia-crm.bat</code> (riga <code>AI=la-tua-chiave</code>) e riavvia il CRM.</span></div>`}
      ${!msgs.length && !off && html`<div class="chat-empty">
        <span class="chat-logo"><${Icon} name="sparkles" size=${22} /></span>
        <strong>Chiedimi qualcosa sui dati del CRM</strong>
        <p class="muted">Leggo clienti, pratiche, provvigioni, obiettivi e calendario. Non modifico nulla.</p>
        <div class="chat-examples">${ESEMPI.map((e) => html`<button class="chip" onClick=${() => send(e)}>${e}</button>`)}</div>
      </div>`}
      ${msgs.map((m, i) => html`<div key=${i} class=${`msg ${m.role} ${m.error ? 'error' : ''}`}>
        ${m.role === 'assistant' && !m.error ? html`<div class="md" dangerouslySetInnerHTML=${{ __html: markdown(m.content) }}></div>` : html`<p>${m.content}</p>`}
        ${m.strumenti?.length > 0 && html`<small class="muted tools"><${Icon} name="search" size=${11} />Ho consultato: ${[...new Set(m.strumenti)].map((s) => STRUMENTI[s] || s).join(', ')}</small>`}
      </div>`)}
      ${busy && html`<div class="msg assistant typing"><span></span><span></span><span></span></div>`}
    </div>
  </${Drawer}>`;
}
