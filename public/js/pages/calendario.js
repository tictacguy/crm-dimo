import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, Drawer, Field, DateInput, TextInput, TextArea, Combo, fdate, today } from '../ui.js';
import { useData, derived, saveRecord, deleteRecord } from '../store.js';
import { MESI } from '../calc.js';

const GIORNI = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Eventi di un giorno: attività, follow-up clienti e scadenze pratiche. */
function useEvents() {
  const data = useData();
  const d = derived();
  return useMemo(() => {
    const by = new Map();
    const add = (date, ev) => date && by.set(date, [...(by.get(date) || []), ev]);
    for (const a of data.attivita) add(a.data, { kind: 'task', id: `a${a.id}`, title: a.titolo, done: !!a.completata, a, cliente: d.clientiById.get(a.cliente_id) });
    for (const c of data.clienti) if (c.follow_up) add(c.follow_up, { kind: 'follow', id: `c${c.id}`, title: `Follow-up ${c.ragione_sociale}`, cliente: c, href: `#/clienti/${c.id}` });
    for (const p of data.pratiche) {
      const nome = d.clientiById.get(p.cliente_id)?.ragione_sociale ?? '';
      if (p.data_firma) add(p.data_firma, { kind: 'pratica', id: `pf${p.id}`, title: `Firma ${nome}`, href: `#/pratiche/${p.id}` });
      if (p.data_incarico) add(p.data_incarico, { kind: 'pratica', id: `pi${p.id}`, title: `Incarico ${nome}`, href: `#/pratiche/${p.id}` });
    }
    return by;
  }, [data]);
}

export function Calendario() {
  const data = useData();
  const events = useEvents();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [day, setDay] = useState(null);
  const [show, setShow] = useState({ task: true, follow: true, pratica: true });
  const oggi = today();

  const first = new Date(ym.y, ym.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells = [...Array(Math.ceil((offset + days) / 7) * 7)].map((_, i) => (i - offset >= 0 && i - offset < days ? i - offset + 1 : null));
  const move = (n) => setYm(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const scadute = data.attivita.filter((a) => !a.completata && a.data < oggi).sort((a, b) => a.data.localeCompare(b.data));

  return html`<div class="page">
    <${PageHead} icon="calendar" crumb="Calendario" title="Calendario" sub="Attività, follow-up dei clienti e date delle pratiche"
      actions=${html`<button class="btn primary" onClick=${() => setDay(oggi)}><${Icon} name="plus" />Nuova attività</button>`} />
    <div class="cal-layout">
      <div class="card">
        <div class="card-head">
          <div class="cal-nav"><button class="icon-btn" onClick=${() => move(-1)} aria-label="Mese precedente"><${Icon} name="left" /></button>
            <h2>${MESI[ym.m]} ${ym.y}</h2>
            <button class="icon-btn" onClick=${() => move(1)} aria-label="Mese successivo"><${Icon} name="right" /></button>
            <button class="btn sm" onClick=${() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>Oggi</button></div>
          <div class="legend-toggles">
            ${[['task', 'Attività'], ['follow', 'Follow-up'], ['pratica', 'Pratiche']].map(([k, l]) => html`<label class=${`ev-toggle ${k}`}><input type="checkbox" checked=${show[k]} onChange=${() => setShow({ ...show, [k]: !show[k] })} /><i></i>${l}</label>`)}
          </div>
        </div>
        <div class="cal-grid">
          ${GIORNI.map((g) => html`<div class="cal-dow">${g}</div>`)}
          ${cells.map((n) => {
            if (!n) return html`<div class="cal-cell empty"></div>`;
            const date = iso(ym.y, ym.m, n);
            const evs = (events.get(date) || []).filter((e) => show[e.kind]);
            return html`<button class=${`cal-cell ${date === oggi ? 'today' : ''}`} onClick=${() => setDay(date)} aria-label=${`${n} ${MESI[ym.m]}: ${evs.length} eventi`}>
              <span class="cal-n">${n}</span>
              ${evs.slice(0, 3).map((e) => html`<span class=${`ev ${e.kind} ${e.done ? 'done' : ''}`}>${e.title}</span>`)}
              ${evs.length > 3 && html`<span class="ev more">+${evs.length - 3} altri</span>`}
            </button>`;
          })}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Attività scadute</h2><span class="muted">${scadute.length}</span></div>
        <div class="list">${scadute.length ? scadute.slice(0, 30).map((a) => html`<div class="list-row">
          <input type="checkbox" checked=${false} onChange=${() => saveRecord('attivita', { id: a.id, completata: 1 }, 'Completata')} aria-label="Segna come fatta" />
          <button class="link" onClick=${() => setDay(a.data)}>${a.titolo}</button><small class="late">${fdate(a.data)}</small></div>`) : html`<p class="muted">Nessuna attività scaduta.</p>`}</div>
      </div>
    </div>
    ${day && html`<${DayPanel} date=${day} events=${events.get(day) || []} onClose=${() => setDay(null)} />`}
  </div>`;
}

function DayPanel({ date, events, onClose }) {
  const d = derived();
  const [form, setForm] = useState({ data: date, titolo: '', ora: '', note: '', cliente_id: null });
  const set = (k) => (v) => setForm((o) => ({ ...o, [k]: v }));
  const add = async () => {
    if (!form.titolo.trim()) return;
    await saveRecord('attivita', { ...form, completata: 0 }, 'Attività aggiunta');
    setForm({ ...form, titolo: '', note: '', ora: '' });
  };
  const label = new Date(`${date}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return html`<${Drawer} title=${label} onClose=${onClose}>
    <section class="form-section">
      <h3>Eventi del giorno</h3>
      <div class="list">${events.length ? events.map((e) => html`<div class="list-row" key=${e.id}>
        ${e.kind === 'task' ? html`<input type="checkbox" checked=${e.done} onChange=${() => saveRecord('attivita', { id: e.a.id, completata: e.done ? 0 : 1 }, null)} aria-label="Completata" />` : html`<i class=${`dot ${e.kind}`}></i>`}
        <span class=${e.done ? 'done' : ''}>${e.href ? html`<a href=${e.href}>${e.title}</a>` : e.title}${e.a?.ora && html` <small class="muted">${e.a.ora}</small>`}${e.cliente && e.kind === 'task' && html`<small class="muted block">${e.cliente.ragione_sociale}</small>`}${e.a?.note && html`<small class="muted block">${e.a.note}</small>`}</span>
        ${e.kind === 'task' && html`<button class="icon-btn" onClick=${() => confirm('Eliminare questa attività?') && deleteRecord('attivita', e.a.id)} aria-label="Elimina"><${Icon} name="trash" /></button>`}
      </div>`) : html`<p class="muted">Nessun evento.</p>`}</div>
    </section>
    <section class="form-section">
      <h3>Nuova attività</h3>
      <div class="form-grid two">
        <${Field} label="Cosa fare" span="full"><${TextInput} value=${form.titolo} onInput=${set('titolo')} placeholder="Es. Chiamare per documenti" onKeyDown=${(e) => e.key === 'Enter' && add()} /></${Field}>
        <${Field} label="Data"><${DateInput} value=${form.data} onInput=${set('data')} /></${Field}>
        <${Field} label="Ora"><input class="input" type="time" value=${form.ora} onInput=${(e) => set('ora')(e.target.value)} /></${Field}>
        <${Field} label="Cliente" span="full"><${Combo} value=${form.cliente_id} onInput=${set('cliente_id')} items=${d.clientiItems} placeholder="Collega a un cliente (opzionale)" /></${Field}>
        <${Field} label="Note" span="full"><${TextArea} rows="2" value=${form.note} onInput=${set('note')} /></${Field}>
      </div>
      <button class="btn primary" onClick=${add}><${Icon} name="plus" />Aggiungi attività</button>
    </section>
  </${Drawer}>`;
}
