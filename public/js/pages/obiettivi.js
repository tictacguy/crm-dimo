import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, StatCard, Meter, Modal, Field, NumInput, DateInput, TextInput, Combo, Empty, eur, fdate, today } from '../ui.js';
import { useData, derived, saveObiettivo, saveRecord, deleteRecord } from '../store.js';
import { riepilogoAnno, calcPratica, competenza, isFirmata } from '../calc.js';

/** Input numerico che salva al blur/Invio (per celle editabili in tabella). */
function InlineNum({ value, onSave, label }) {
  const [v, setV] = useState(null);
  const commit = () => {
    if (v !== null && Number(v) !== value) onSave(v === '' ? null : Number(v));
    setV(null);
  };
  return html`<input class="input num inline" type="number" step="any" aria-label=${label} value=${v ?? value ?? ''} onInput=${(e) => setV(e.target.value)} onBlur=${commit} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
}

export function Obiettivi() {
  const data = useData();
  const d = derived();
  const anni = useMemo(() => {
    const s = new Set([...data.pratiche.map((p) => competenza(p).anno), ...data.obiettivi.map((o) => o.anno), new Date().getFullYear()].filter(Boolean));
    return [...s].sort((a, b) => b - a);
  }, [data]);
  const [anno, setAnno] = useState(new Date().getFullYear());
  const [incasso, setIncasso] = useState(null);
  const r = useMemo(() => riepilogoAnno(anno, data.pratiche, d.extraBy, data.incassi, data.obiettivi, data.settings.obiettivo_mensile), [data, anno]);
  const incassi = data.incassi.filter((i) => i.data?.startsWith(String(anno)));

  // Distribuzione per cliente: provvigioni agente firmate nell'anno.
  const perCliente = useMemo(() => {
    const m = new Map();
    for (const p of data.pratiche) {
      if (competenza(p).anno !== anno || p.stato === 'persa' || !isFirmata(p)) continue;
      m.set(p.cliente_id, (m.get(p.cliente_id) || 0) + calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente);
    }
    return [...m.entries()].map(([id, v]) => ({ nome: d.clientiById.get(id)?.ragione_sociale ?? '—', id, v })).sort((a, b) => b.v - a.v);
  }, [data, anno]);
  const maxCliente = perCliente[0]?.v || 1;

  return html`<div class="page">
    <${PageHead} icon="target" crumb="Obiettivi" title=${`Obiettivi ${anno}`} sub="Provvigioni agente: firmato, in lavorazione e incassato rispetto agli obiettivi"
      actions=${html`<label class="date-chip"><${Icon} name="calendar" /><select value=${anno} onChange=${(e) => setAnno(Number(e.target.value))} aria-label="Anno">${anni.map((a) => html`<option value=${a}>Anno ${a}</option>`)}</select></label>`} />

    <div class="stats">
      <div class="stat card goal-card">
        <div class="stat-main"><span class="stat-label">Obiettivo annuale (firmato)</span>
          <${InlineNum} label="Obiettivo annuale" value=${data.obiettivi.find((o) => o.anno === anno && o.mese === 0)?.importo ?? null} onSave=${(v) => saveObiettivo(anno, 0, v)} />
          <${Meter} value=${r.firmato} max=${r.obiettivoAnnuale} />
          <span class="stat-sub">${r.obiettivoAnnuale ? `${Math.round((r.firmato / r.obiettivoAnnuale) * 100)}% raggiunto` : 'Imposta un obiettivo'}</span></div>
      </div>
      <${StatCard} label="Firmato" value=${eur(r.firmato, false)} sub=${`Mancano ${eur(Math.max(0, r.obiettivoAnnuale - r.firmato), false)}`} icon="pen" accent="blue" />
      <${StatCard} label="Aperto (firmato + in lavorazione)" value=${eur(r.aperto, false)} sub="pratiche non perse" icon="trend" accent="orange" />
      <${StatCard} label="Incassato" value=${eur(r.incassato, false)} sub=${`${incassi.length} incassi registrati`} icon="wallet" />
    </div>

    <div class="quarters">${r.trimestri.map((q) => html`<div class="card quarter">
      <div class="card-head"><h2>${q.nome}</h2><span class=${`delta ${q.delta >= 0 ? 'pos' : 'neg'}`}>${q.delta >= 0 ? '▲' : '▼'} ${eur(Math.abs(q.delta), false)}</span></div>
      ${q.mesi.map((m) => html`<div class="q-row"><span>${m.nome}</span><span class="tab">${eur(m.firmato, false)}</span><span class="muted tab">/ ${eur(m.obiettivo, false)}</span></div>`)}
      <div class="q-row total"><span>Totale</span><span class="tab">${eur(q.firmato, false)}</span><span class="muted tab">/ ${eur(q.obiettivo, false)}</span></div>
    </div>`)}</div>

    <div class="grid-2">
      <div class="card table-card">
        <div class="card-head"><h2>Dettaglio mensile</h2><small class="muted">L'obiettivo mensile è modificabile</small></div>
        <div class="table-scroll"><table class="table">
          <thead><tr><th>Mese</th><th class="r">Obiettivo</th><th class="r">Firmato</th><th class="r">Aperto</th><th class="r">Delta</th><th class="r">Incassato</th></tr></thead>
          <tbody>${r.mesi.map((m) => html`<tr>
            <td>${m.nome}</td>
            <td class="r"><${InlineNum} label=${`Obiettivo ${m.nome}`} value=${m.obiettivo} onSave=${(v) => saveObiettivo(anno, m.mese, v)} /></td>
            <td class="r tab">${eur(m.firmato)}</td>
            <td class="r tab">${eur(m.aperto)}</td>
            <td class=${`r tab ${m.firmato - m.obiettivo >= 0 ? 'pos' : 'neg'}`}>${eur(m.firmato - m.obiettivo)}</td>
            <td class="r tab">${eur(m.incassato)}</td>
          </tr>`)}</tbody>
          <tfoot><tr><td>Totale</td><td class="r tab">${eur(r.mesi.reduce((s, m) => s + m.obiettivo, 0))}</td><td class="r tab">${eur(r.firmato)}</td><td class="r tab">${eur(r.aperto)}</td><td class="r tab">${eur(r.firmato - r.mesi.reduce((s, m) => s + m.obiettivo, 0))}</td><td class="r tab">${eur(r.incassato)}</td></tr></tfoot>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Distribuzione clienti</h2><small class="muted">Firmato ${anno}</small></div>
        ${perCliente.length ? html`<div class="bars">${perCliente.slice(0, 12).map((c) => html`<a class="hbar" href=${`#/clienti/${c.id}`}>
          <span class="hbar-label">${c.nome}</span><span class="hbar-track"><span style=${`width:${(c.v / maxCliente) * 100}%`}></span></span><span class="tab">${eur(c.v, false)}</span></a>`)}</div>`
        : html`<${Empty} icon="users" title="Nessuna pratica firmata nell'anno" />`}
      </div>
    </div>

    <div class="card table-card">
      <div class="card-head"><h2>Incassi ${anno}</h2><button class="btn primary sm" onClick=${() => setIncasso({ data: today(), importo: null, note: '', cliente_id: null })}><${Icon} name="plus" />Registra incasso</button></div>
      ${incassi.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><th>Data</th><th>Cliente</th><th>Note</th><th class="r">Importo</th><th></th></tr></thead>
        <tbody>${incassi.map((i) => html`<tr onClick=${() => setIncasso(i)}>
          <td>${fdate(i.data)}</td><td>${d.clientiById.get(i.cliente_id)?.ragione_sociale ?? '—'}</td><td class="muted">${i.note ?? ''}</td><td class="r tab"><strong>${eur(i.importo)}</strong></td>
          <td class="c"><button class="icon-btn" onClick=${(e) => { e.stopPropagation(); confirm('Eliminare questo incasso?') && deleteRecord('incassi', i.id); }} aria-label="Elimina"><${Icon} name="trash" /></button></td></tr>`)}</tbody>
      </table></div>` : html`<${Empty} icon="wallet" title="Nessun incasso registrato" />`}
    </div>
    ${incasso && html`<${IncassoForm} value=${incasso} onClose=${() => setIncasso(null)} />`}
  </div>`;
}

function IncassoForm({ value, onClose }) {
  const d = derived();
  const [v, setV] = useState({ ...value });
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const save = async () => {
    if (!v.data || !v.importo) return alert('Inserisci data e importo.');
    await saveRecord('incassi', v, 'Incasso salvato');
    onClose();
  };
  return html`<${Modal} title=${v.id ? 'Modifica incasso' : 'Registra incasso'} onClose=${onClose}
    footer=${html`<span class="grow"></span><button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}>Salva</button>`}>
    <div class="form-grid two">
      <${Field} label="Data"><${DateInput} value=${v.data} onInput=${set('data')} /></${Field}>
      <${Field} label="Importo"><${NumInput} value=${v.importo} onInput=${set('importo')} suffix="€" /></${Field}>
      <${Field} label="Cliente" span="full"><${Combo} value=${v.cliente_id} onInput=${set('cliente_id')} items=${d.clientiItems} placeholder="Opzionale" /></${Field}>
      <${Field} label="Note" span="full"><${TextInput} value=${v.note} onInput=${set('note')} /></${Field}>
    </div>
  </${Modal}>`;
}
