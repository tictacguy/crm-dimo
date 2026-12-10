import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, StatCard, Meter, Modal, Field, NumInput, DateInput, TextInput, Combo, Segmented, Empty, eur, fdate, today } from '../ui.js';
import { ObiettiviBeni } from './obiettivi-beni.js';
import { useData, derived, saveObiettivo, saveRecord, deleteRecord } from '../store.js';
import { riepilogoAnno, riepilogoTutto, calcPratica, competenza, isFirmata, isKO } from '../calc.js';

/** Input numerico che salva al blur/Invio (per celle editabili in tabella). */
function InlineNum({ value, onSave, label }) {
  const [v, setV] = useState(null);
  const commit = () => {
    if (v !== null && Number(v) !== value) onSave(v === '' ? null : Number(v));
    setV(null);
  };
  return html`<input class="input num inline" type="number" step="any" aria-label=${label} value=${v ?? value ?? ''} onInput=${(e) => setV(e.target.value)} onBlur=${commit} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
}

export function Obiettivi({ query }) {
  const data = useData();
  const d = derived();
  const anni = useMemo(() => {
    const s = new Set([...data.pratiche.map((p) => competenza(p).anno), ...data.obiettivi.map((o) => o.anno), new Date().getFullYear()].filter(Boolean));
    return [...s].sort((a, b) => b - a);
  }, [data]);
  const [anno, setAnno] = useState(new Date().getFullYear());
  const [vista, setVista] = useState(query?.get('vista') === 'beni' ? 'beni' : 'provvigioni');
  const [incasso, setIncasso] = useState(null);
  // anno 0 = "Tutto": una riga per anno; gli obiettivi si modificano scegliendo il singolo anno.
  const r = useMemo(() => {
    const args = [data.pratiche, d.extraBy, data.incassi, data.obiettivi, data.settings.obiettivo_mensile];
    return anno ? riepilogoAnno(anno, ...args) : riepilogoTutto(...args);
  }, [data, anno]);
  const incassi = anno ? data.incassi.filter((i) => i.data?.startsWith(String(anno))) : data.incassi;

  // Distribuzione per cliente: provvigioni agente firmate nell'anno.
  const perCliente = useMemo(() => {
    const m = new Map();
    for (const p of data.pratiche) {
      if ((anno && competenza(p).anno !== anno) || isKO(p) || !isFirmata(p)) continue;
      m.set(p.cliente_id, (m.get(p.cliente_id) || 0) + calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente);
    }
    return [...m.entries()].map(([id, v]) => ({ nome: d.clientiById.get(id)?.ragione_sociale ?? '—', id, v })).sort((a, b) => b.v - a.v);
  }, [data, anno]);
  const maxCliente = perCliente[0]?.v || 1;

  return html`<div class="page">
    <${PageHead} icon="target" crumb="Obiettivi" title=${anno ? `Obiettivi ${anno}` : 'Obiettivi · tutti gli anni'}
      sub=${vista === 'beni' ? 'Valore dei beni firmati rispetto agli obiettivi, in totale e per settore' : 'Provvigioni agente: firmato, in lavorazione e incassato rispetto agli obiettivi'}
      actions=${html`<${Segmented} value=${vista} onInput=${setVista} options=${[['provvigioni', 'Provvigioni'], ['beni', 'Valore beni']]} /><label class="date-chip"><${Icon} name="calendar" /><select value=${anno} onChange=${(e) => setAnno(Number(e.target.value))} aria-label="Anno">${anni.map((a) => html`<option value=${a}>Anno ${a}</option>`)}<option value="0">Tutto</option></select></label>`} />

    ${vista === 'beni' ? html`<${ObiettiviBeni} anno=${anno} />` : html`<div class="stats">
      <div class="stat card goal-card">
        <div class="stat-main"><span class="stat-label">${anno ? 'Obiettivo annuale (firmato)' : 'Somma obiettivi annuali'}</span>
          ${anno ? html`<${InlineNum} label="Obiettivo annuale" value=${data.obiettivi.find((o) => o.anno === anno && o.mese === 0)?.importo ?? null} onSave=${(v) => saveObiettivo(anno, 0, v)} />` : html`<strong class="stat-value">${eur(r.obiettivoAnnuale, false)}</strong>`}
          <${Meter} value=${r.firmato} max=${r.obiettivoAnnuale} />
          <span class="stat-sub">${r.obiettivoAnnuale ? `${Math.round((r.firmato / r.obiettivoAnnuale) * 100)}% raggiunto` : 'Imposta un obiettivo'}</span></div>
      </div>
      <${StatCard} label="Firmato" value=${eur(r.firmato, false)} sub=${`Mancano ${eur(Math.max(0, r.obiettivoAnnuale - r.firmato), false)}`} icon="pen" accent="blue" />
      <${StatCard} label="Aperto (firmato + in lavorazione)" value=${eur(r.aperto, false)} sub="pratiche non perse" icon="trend" accent="orange" />
      <${StatCard} label="Incassato" value=${eur(r.incassato, false)} sub=${`${incassi.length} incassi registrati`} icon="wallet" />
    </div>

    ${anno !== 0 && html`<div class="quarters">${r.trimestri.map((q) => html`<div class="card quarter">
      <div class="card-head"><h2>${q.nome}</h2><span class=${`delta ${q.delta >= 0 ? 'pos' : 'neg'}`}>${q.delta >= 0 ? '▲' : '▼'} ${eur(Math.abs(q.delta), false)}</span></div>
      ${q.mesi.map((m) => html`<div class="q-row"><span>${m.nome}</span><span class="tab">${eur(m.firmato, false)}</span><span class="muted tab">/ ${eur(m.obiettivo, false)}</span></div>`)}
      <div class="q-row total"><span>Totale</span><span class="tab">${eur(q.firmato, false)}</span><span class="muted tab">/ ${eur(q.obiettivo, false)}</span></div>
    </div>`)}</div>`}

    <div class="grid-2">
      <div class="card table-card">
        <div class="card-head"><h2>${anno ? 'Dettaglio mensile' : 'Dettaglio per anno'}</h2><small class="muted">${anno ? "L'obiettivo mensile è modificabile" : "Scegli un anno per modificare gli obiettivi"}</small></div>
        <div class="table-scroll"><table class="table">
          <thead><tr><th>${anno ? 'Mese' : 'Anno'}</th><th class="r">Obiettivo</th><th class="r">Firmato</th><th class="r">Aperto</th><th class="r">Delta</th><th class="r">Incassato</th></tr></thead>
          <tbody>${r.mesi.map((m) => html`<tr>
            <td>${m.nome}</td>
            <td class="r">${anno ? html`<${InlineNum} label=${`Obiettivo ${m.nome}`} value=${m.obiettivo} onSave=${(v) => saveObiettivo(anno, m.mese, v)} />` : html`<span class="tab">${eur(m.obiettivo)}</span>`}</td>
            <td class="r tab">${eur(m.firmato)}</td>
            <td class="r tab">${eur(m.aperto)}</td>
            <td class=${`r tab ${m.firmato - m.obiettivo >= 0 ? 'pos' : 'neg'}`}>${eur(m.firmato - m.obiettivo)}</td>
            <td class="r tab">${eur(m.incassato)}</td>
          </tr>`)}
          ${anno !== 0 && r.senzaMese.aperto > 0 && html`<tr class="muted">
            <td title="Pratiche dell'anno senza mese di competenza: contano nei totali">Senza mese (${r.senzaMese.pratiche})</td><td></td>
            <td class="r tab">${eur(r.senzaMese.firmato)}</td><td class="r tab">${eur(r.senzaMese.aperto)}</td><td></td><td></td>
          </tr>`}</tbody>
          <tfoot><tr><td>Totale</td><td class="r tab">${eur(r.mesi.reduce((s, m) => s + m.obiettivo, 0))}</td><td class="r tab">${eur(r.firmato)}</td><td class="r tab">${eur(r.aperto)}</td><td class="r tab">${eur(r.firmato - r.mesi.reduce((s, m) => s + m.obiettivo, 0))}</td><td class="r tab">${eur(r.incassato)}</td></tr></tfoot>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Distribuzione clienti</h2><small class="muted">Firmato ${anno || 'tutti gli anni'}</small></div>
        ${perCliente.length ? html`<${TortaClienti} clienti=${perCliente} max=${maxCliente} />`
        : html`<${Empty} icon="users" title="Nessuna pratica firmata nell'anno" />`}
      </div>
    </div>

    <div class="card table-card">
      <div class="card-head"><h2>Incassi ${anno || 'di tutti gli anni'}</h2><button class="btn primary sm" onClick=${() => setIncasso({ data: today(), importo: null, note: '', cliente_id: null })}><${Icon} name="plus" />Registra incasso</button></div>
      ${incassi.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><th>Data</th><th>Cliente</th><th>Note</th><th class="r">Importo</th><th></th></tr></thead>
        <tbody>${incassi.map((i) => html`<tr onClick=${() => setIncasso(i)}>
          <td>${fdate(i.data)}</td><td>${d.clientiById.get(i.cliente_id)?.ragione_sociale ?? '—'}</td><td class="muted">${i.note ?? ''}</td><td class="r tab"><strong>${eur(i.importo)}</strong></td>
          <td class="c"><button class="icon-btn" onClick=${(e) => { e.stopPropagation(); confirm('Eliminare questo incasso?') && deleteRecord('incassi', i.id); }} aria-label="Elimina"><${Icon} name="trash" /></button></td></tr>`)}</tbody>
      </table></div>` : html`<${Empty} icon="wallet" title="Nessun incasso registrato" />`}
    </div>
    `}
    ${incasso && html`<${IncassoForm} value=${incasso} onClose=${() => setIncasso(null)} />`}
  </div>`;
}

// Torta: i primi 5 clienti più "Altri" (oltre 6 spicchi non si leggono), colori in ordine fisso.
const TORTA_COLORI = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
const ALTRI = '#a3a3a3';

function TortaClienti({ clienti, max }) {
  const [hover, setHover] = useState(null);
  const [elenco, setElenco] = useState(false);
  const tot = clienti.reduce((s, c) => s + c.v, 0);
  const fette = clienti.slice(0, 5).map((c, i) => ({ ...c, color: TORTA_COLORI[i] }));
  if (clienti.length > 5) fette.push({ nome: `Altri ${clienti.length - 5} clienti`, v: clienti.slice(5).reduce((s, c) => s + c.v, 0), color: ALTRI });
  const R = 96, C = 104;
  let a0 = -Math.PI / 2;
  const archi = fette.map((f) => {
    const a1 = a0 + (f.v / tot) * Math.PI * 2;
    const p = (a) => `${C + R * Math.cos(a)},${C + R * Math.sin(a)}`;
    const mid = (a0 + a1) / 2;
    const d = fette.length === 1 ? `M${C - R},${C}a${R},${R} 0 1,0 ${R * 2},0a${R},${R} 0 1,0 ${-R * 2},0` : `M${C},${C}L${p(a0)}A${R},${R} 0 ${a1 - a0 > Math.PI ? 1 : 0},1 ${p(a1)}Z`;
    const out = { ...f, d, lx: C + R * 0.64 * Math.cos(mid), ly: C + R * 0.64 * Math.sin(mid), quota: f.v / tot };
    a0 = a1;
    return out;
  });
  const pct = (q) => `${Math.round(q * 100)}%`;
  return html`<div class="torta">
    <div class="chart-legend"><span class="muted">${clienti.length} clienti · ${eur(tot, false)}</span>
      <button class="btn ghost sm" onClick=${() => setElenco(!elenco)} aria-pressed=${elenco}><${Icon} name=${elenco ? 'pie' : 'table'} />${elenco ? 'Torta' : 'Elenco'}</button></div>
    ${elenco ? html`<div class="bars">${clienti.map((c) => html`<a class="hbar" href=${`#/clienti/${c.id}`}>
      <span class="hbar-label">${c.nome}</span><span class="hbar-track"><span style=${`width:${(c.v / max) * 100}%`}></span></span><span class="tab">${eur(c.v, false)}</span></a>`)}</div>`
    : html`<div class="torta-body">
      <div class="torta-svg">
        <svg width=${C * 2} height=${C * 2} viewBox=${`0 0 ${C * 2} ${C * 2}`} role="img" aria-label=${`Firmato per cliente: ${archi.map((f) => `${f.nome} ${pct(f.quota)}`).join(', ')}`}>
          ${archi.map((f, i) => html`<path d=${f.d} fill=${f.color} stroke="#fff" stroke-width="2" stroke-linejoin="round" class=${hover === i ? 'on' : hover !== null ? 'dim' : ''}
            tabindex="0" onPointerEnter=${() => setHover(i)} onPointerLeave=${() => setHover(null)} onFocus=${() => setHover(i)} onBlur=${() => setHover(null)} />`)}
          ${archi.map((f) => f.quota >= 0.08 && html`<text x=${f.lx} y=${f.ly + 4} text-anchor="middle" class="torta-pct" fill=${f.color === '#f2a600' ? '#0b0b0b' : '#fff'}>${pct(f.quota)}</text>`)}
        </svg>
        ${hover !== null && html`<div class="tooltip torta-tip"><div class="tt-title">${archi[hover].nome}</div><div><strong>${eur(archi[hover].v)}</strong> · ${pct(archi[hover].quota)} del firmato</div></div>`}
      </div>
      <div class="seg-legend torta-legend">${archi.map((f, i) => html`<div class=${hover === i ? 'on' : ''} onPointerEnter=${() => setHover(i)} onPointerLeave=${() => setHover(null)}>
        <i class="sw" style=${`background:${f.color}`}></i>${f.id ? html`<a href=${`#/clienti/${f.id}`} class="clip-line">${f.nome}</a>` : html`<span class="clip-line">${f.nome}</span>`}<strong class="tab">${eur(f.v, false)}</strong><small class="muted tab">${pct(f.quota)}</small></div>`)}</div>
    </div>`}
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
