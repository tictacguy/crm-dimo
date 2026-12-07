import { html, render, useState, useEffect, useMemo } from '/vendor/preact.js';
import { Icon, Toasts, norm, initials, fdate, today } from './ui.js';
import { useData, load, useRoute, go, derived } from './store.js';
import { STATI_PRATICA, daRichiamare } from './calc.js';
import { Assistente, ASSISTENTE_ATTIVO } from './assistente.js';
import { Analisi } from './pages/analisi.js';
import { Dashboard } from './pages/dashboard.js';
import { Pratiche } from './pages/pratiche.js';
import { Clienti } from './pages/clienti.js';
import { Fornitori } from './pages/fornitori.js';
import { Calendario } from './pages/calendario.js';
import { Obiettivi } from './pages/obiettivi.js';
import { Banche } from './pages/banche.js';
import { Preventivatore } from './pages/preventivatore.js';
import { Polizze } from './pages/polizze.js';
import { Impostazioni } from './pages/impostazioni.js';

const NAV = [
  [{ id: '', label: 'Dashboard', icon: 'grid' }, { id: 'pratiche', label: 'Pratiche', icon: 'file' }, { id: 'clienti', label: 'Clienti & Lead', icon: 'users' }, { id: 'fornitori', label: 'Fornitori', icon: 'truck' }, { id: 'calendario', label: 'Calendario', icon: 'calendar' }, { id: 'obiettivi', label: 'Obiettivi', icon: 'target' }, { id: 'analisi', label: 'Analisi provvigioni', icon: 'pie' }],
  [{ id: 'banche', label: 'Banche', icon: 'bank' }, { id: 'preventivatore', label: 'Preventivatore rate', icon: 'calc' }, { id: 'polizze', label: 'Preventivatore polizze', icon: 'shield' }, { id: 'impostazioni', label: 'Impostazioni', icon: 'settings' }],
];
const PAGES = { '': Dashboard, pratiche: Pratiche, clienti: Clienti, fornitori: Fornitori, calendario: Calendario, obiettivi: Obiettivi, analisi: Analisi, banche: Banche, preventivatore: Preventivatore, polizze: Polizze, impostazioni: Impostazioni };

function SearchPalette({ onClose }) {
  const data = useData();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const { clientiById } = derived();
  const results = useMemo(() => {
    const nq = norm(q.trim());
    if (!nq) return [];
    const cl = data.clienti
      .filter((c) => norm(`${c.ragione_sociale} ${c.referente} ${c.telefono} ${c.email}`).includes(nq))
      .slice(0, 8)
      .map((c) => ({ key: `c${c.id}`, icon: 'users', label: c.ragione_sociale, sub: [c.referente, c.telefono].filter(Boolean).join(' · '), href: `#/clienti/${c.id}` }));
    const pr = data.pratiche
      .filter((p) => norm(`${clientiById.get(p.cliente_id)?.ragione_sociale} ${p.banca} ${p.tipologia_bene} ${p.fornitore} ${p.numero}`).includes(nq))
      .slice(0, 8)
      .map((p) => ({ key: `p${p.id}`, icon: 'file', label: `${clientiById.get(p.cliente_id)?.ragione_sociale ?? '—'} · ${p.tipologia_bene ?? ''}`, sub: `N. ${p.numero ?? '—'} · ${p.anno ?? ''} · ${STATI_PRATICA[p.stato]}`, href: `#/pratiche/${p.id}` }));
    const fo = data.fornitori
      .filter((f) => norm(`${f.ragione_sociale} ${f.referente} ${f.telefono} ${f.categoria}`).includes(nq))
      .slice(0, 5)
      .map((f) => ({ key: `f${f.id}`, icon: 'truck', label: f.ragione_sociale, sub: [f.categoria, f.referente].filter(Boolean).join(' · '), href: `#/fornitori/${f.id}` }));
    return [...cl, ...fo, ...pr];
  }, [q, data]);
  const open = (r) => { location.hash = r.href.slice(1); onClose(); };
  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === 'Enter' && results[active]) open(results[active]);
  };
  return html`<div class="overlay center top" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div class="palette" role="dialog" aria-modal="true" aria-label="Cerca">
      <div class="palette-input"><${Icon} name="search" /><input autofocus placeholder="Cerca clienti, fornitori, pratiche, telefoni…" value=${q} onInput=${(e) => { setQ(e.target.value); setActive(0); }} onKeyDown=${onKey} /><kbd>esc</kbd></div>
      ${q && html`<ul class="palette-list">
        ${results.map((r, i) => html`<li class=${i === active ? 'active' : ''} onMouseEnter=${() => setActive(i)} onClick=${() => open(r)}><${Icon} name=${r.icon} /><span>${r.label}</span><small class="muted">${r.sub}</small></li>`)}
        ${!results.length && html`<li class="muted">Nessun risultato</li>`}
      </ul>`}
    </div>
  </div>`;
}

function Sidebar({ current, onSearch, open, onNav }) {
  const data = useData();
  const nome = data.settings.nome_utente || 'Utente';
  const oggi = today();
  const richiami = data.clienti.filter((c) => daRichiamare(c, oggi)).length;
  const daFare = data.attivita.filter((a) => !a.completata && a.data <= oggi).length + data.clienti.filter((c) => c.follow_up && c.follow_up <= oggi && !['non_interessato', 'chiuso_perso'].includes(c.stato)).length;
  return html`<nav class=${`sidebar ${open ? 'open' : ''}`} aria-label="Navigazione principale">
    <div class="brand"><div class="logo">D</div><div><strong>DIMO CRM</strong><small>Leasing & NLT</small></div></div>
    <button class="side-search" onClick=${onSearch}><${Icon} name="search" />Cerca<kbd>/</kbd></button>
    ${NAV.map((group, gi) => html`<div class="nav-group" key=${gi}>
      ${group.map((n) => html`<a href=${`#/${n.id}`} onClick=${onNav} class=${`nav-item ${current === n.id ? 'active' : ''}`} aria-current=${current === n.id ? 'page' : undefined}>
        <${Icon} name=${n.icon} />${n.label}
        ${n.id === 'calendario' && daFare > 0 && html`<span class="count" title="Attività e follow-up in scadenza">${daFare}</span>`}
        ${n.id === 'clienti' && richiami > 0 && html`<span class="count" title="Clienti da richiamare (fermi da 3 settimane)">${richiami}</span>`}
      </a>`)}
    </div>`)}
    <div class="side-foot">
      <div class="user-card"><div class="avatar">${initials(nome)}</div><div><strong>${nome}</strong><small>Agente · ${fdate(oggi)}</small></div></div>
    </div>
  </nav>`;
}

function App() {
  const data = useData();
  const { parts, query } = useRoute();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState(null);
  const [assistente, setAssistente] = useState(false);
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) { e.preventDefault(); setSearch(true); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  if (error) return html`<div class="boot">Impossibile caricare i dati: ${error}<br /><button class="btn" onClick=${() => location.reload()}>Riprova</button></div>`;
  if (!data) return html`<div class="boot">Caricamento…</div>`;
  const page = PAGES[parts[0] || ''] ? parts[0] || '' : '';
  const Page = PAGES[page];
  return html`<div class="app">
    <${Sidebar} current=${page} onSearch=${() => setSearch(true)} open=${menu} onNav=${() => setMenu(false)} />
    <main class="main">
      <button class="icon-btn menu-btn" onClick=${() => setMenu(!menu)} aria-label="Menu"><${Icon} name="menu" /></button>
      <${Page} parts=${parts} query=${query} />
    </main>
    ${ASSISTENTE_ATTIVO && html`<button class="btn assistant-btn" onClick=${() => setAssistente(true)}><${Icon} name="sparkles" />Assistente</button>`}
    ${assistente && html`<${Assistente} onClose=${() => setAssistente(false)} />`}
    ${search && html`<${SearchPalette} onClose=${() => setSearch(false)} />`}
    <${Toasts} />
  </div>`;
}

render(html`<${App} />`, document.getElementById('root'));
