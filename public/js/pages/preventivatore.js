import { html, useState } from '/vendor/preact.js';
import { Icon, PageHead, Modal, Field, TextInput, NumInput, PctInput, Empty, eur, pct } from '../ui.js';
import { useData, saveRecord, deleteRecord, saveSettings } from '../store.js';
import { rataConAnticipo, rataCostante } from '../calc.js';

const Row = ({ label, value, strong }) => html`<div class=${`res-row ${strong ? 'strong' : ''}`}><span>${label}</span><span class="tab">${value}</span></div>`;

function ConAnticipo() {
  const [v, setV] = useState({ prezzo: 65000, anticipoPerc: 0.2, tan: 0.0748, durata: 60, riscattoPerc: 0.01 });
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const anticipo = (v.prezzo || 0) * (v.anticipoPerc || 0);
  const r = rataConAnticipo({ ...v, anticipo });
  return html`<div class="card calc">
    <div class="card-head"><h2>Rata con anticipo</h2><small class="muted">Riscatto attualizzato</small></div>
    <div class="calc-body">
      <div class="form-grid two">
        <${Field} label="Prezzo bene"><${NumInput} value=${v.prezzo} onInput=${set('prezzo')} suffix="€" /></${Field}>
        <${Field} label="Anticipo" hint=${eur(anticipo)}><${PctInput} value=${v.anticipoPerc} onInput=${set('anticipoPerc')} /></${Field}>
        <${Field} label="TAN annuo"><${PctInput} value=${v.tan} onInput=${set('tan')} /></${Field}>
        <${Field} label="Durata"><${NumInput} value=${v.durata} onInput=${set('durata')} step="1" suffix="mesi" /></${Field}>
        <${Field} label="Riscatto"><${PctInput} value=${v.riscattoPerc} onInput=${set('riscattoPerc')} /></${Field}>
      </div>
      <div class="results">
        <${Row} label="Importo finanziato" value=${eur(r.finanziato)} />
        <${Row} label="Valore di riscatto" value=${eur(r.riscatto)} />
        <${Row} label="Tasso mensile" value=${pct(r.tassoMensile)} />
        <${Row} label="Riscatto attualizzato" value=${eur(r.riscattoAttualizzato)} />
        <${Row} label="Capitale ammortizzato" value=${eur(r.capitale)} />
        <${Row} label="Totale interessi" value=${eur(r.interessi)} />
        <${Row} label="Rata mensile" value=${eur(r.rata)} strong />
      </div>
    </div>
  </div>`;
}

function Costante() {
  const [v, setV] = useState({ prezzo: 100000, tan: 0.0648, durata: 72, riscattoPerc: 0.01 });
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const r = rataCostante(v);
  return html`<div class="card calc">
    <div class="card-head"><h2>Rata costante</h2><small class="muted">Senza anticipo</small></div>
    <div class="calc-body">
      <div class="form-grid two">
        <${Field} label="Prezzo bene"><${NumInput} value=${v.prezzo} onInput=${set('prezzo')} suffix="€" /></${Field}>
        <${Field} label="TAN annuo"><${PctInput} value=${v.tan} onInput=${set('tan')} /></${Field}>
        <${Field} label="Durata"><${NumInput} value=${v.durata} onInput=${set('durata')} step="1" suffix="mesi" /></${Field}>
        <${Field} label="Riscatto"><${PctInput} value=${v.riscattoPerc} onInput=${set('riscattoPerc')} /></${Field}>
      </div>
      <div class="results">
        <${Row} label="Riscatto finale" value=${eur(r.riscatto)} />
        <${Row} label="Tasso mensile" value=${pct(r.tassoMensile)} />
        <${Row} label="Capitale finanziato" value=${eur(r.capitale)} />
        <${Row} label="Totale interessi" value=${eur(r.interessi)} />
        <${Row} label="Rata mensile costante" value=${eur(r.rata)} strong />
      </div>
    </div>
  </div>`;
}

export function Preventivatore() {
  const data = useData();
  const [edit, setEdit] = useState(null);
  const [mercato, setMercato] = useState(null);
  return html`<div class="page">
    <${PageHead} icon="calc" crumb="Preventivatore rate" title="Preventivatore rate" sub="Calcolo rata leasing e tassi di riferimento" />
    <div class="calc-pair"><${ConAnticipo} /><${Costante} /></div>
    <div class="page-stack">
      <div class="card table-card">
        <div class="card-head"><h2>Tassi di riferimento</h2><button class="btn primary sm" onClick=${() => setEdit({ categoria: '' })}><${Icon} name="plus" />Aggiungi</button></div>
        ${data.tassi.length ? html`<div class="table-scroll"><table class="table hover">
          <thead><tr><th>Categoria</th><th>Descrizione</th><th class="r">Provvigione</th><th class="r">Tasso</th><th>Durata</th><th>Anticipo</th><th>Note</th></tr></thead>
          <tbody>${data.tassi.map((t) => html`<tr onClick=${() => setEdit(t)}><td><strong>${t.categoria}</strong></td><td>${t.descrizione ?? ''}</td><td class="r tab">${pct(t.provvigione)}</td><td class="r tab">${pct(t.tasso)}</td><td>${t.durata ?? ''}</td><td>${t.anticipo ?? ''}</td><td class="muted">${t.note ?? ''}</td></tr>`)}</tbody>
        </table></div>` : html`<${Empty} icon="calc" title="Nessun tasso di riferimento" />`}
      </div>
      <div class="card pad">
        <div class="card-head"><h2>Parametri di mercato</h2>${mercato ? html`<button class="btn primary sm" onClick=${async () => { await saveSettings(mercato); setMercato(null); }}>Salva</button>` : html`<button class="btn sm" onClick=${() => setMercato({ euribor: data.settings.euribor, irs: data.settings.irs })}><${Icon} name="edit" />Modifica</button>`}</div>
        ${mercato ? html`<div class="form-grid two">
          <${Field} label="Euribor 3 mesi"><${PctInput} value=${mercato.euribor} onInput=${(x) => setMercato({ ...mercato, euribor: x })} /></${Field}>
          <${Field} label="IRS 5 anni"><${PctInput} value=${mercato.irs} onInput=${(x) => setMercato({ ...mercato, irs: x })} /></${Field}>
        </div>` : html`<div class="results"><${Row} label="Euribor a 3 mesi" value=${pct(data.settings.euribor)} /><${Row} label="IRS a 5 anni" value=${pct(data.settings.irs)} /></div>`}
      </div>
    </div>
    ${edit && html`<${TassoForm} tasso=${edit} onClose=${() => setEdit(null)} />`}
  </div>`;
}

function TassoForm({ tasso, onClose }) {
  const [t, setT] = useState({ ...tasso });
  const set = (k) => (v) => setT((o) => ({ ...o, [k]: v }));
  const save = async () => {
    if (!t.categoria?.trim()) return alert('Inserisci la categoria.');
    await saveRecord('tassi', t);
    onClose();
  };
  return html`<${Modal} title=${t.id ? 'Modifica tasso' : 'Nuovo tasso di riferimento'} onClose=${onClose}
    footer=${html`${t.id && html`<button class="btn danger ghost" onClick=${async () => { if (confirm('Eliminare?')) { await deleteRecord('tassi', t.id); onClose(); } }}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span><button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}>Salva</button>`}>
    <div class="form-grid two">
      <${Field} label="Categoria"><${TextInput} value=${t.categoria} onInput=${set('categoria')} placeholder="Es. Nuovo – Escavatori" /></${Field}>
      <${Field} label="Descrizione"><${TextInput} value=${t.descrizione} onInput=${set('descrizione')} placeholder="Es. Banca Finve" /></${Field}>
      <${Field} label="Provvigione"><${PctInput} value=${t.provvigione} onInput=${set('provvigione')} /></${Field}>
      <${Field} label="Tasso"><${PctInput} value=${t.tasso} onInput=${set('tasso')} /></${Field}>
      <${Field} label="Durata"><${TextInput} value=${t.durata} onInput=${set('durata')} placeholder="Es. 60 MESI" /></${Field}>
      <${Field} label="Anticipo"><${TextInput} value=${t.anticipo} onInput=${set('anticipo')} /></${Field}>
      <${Field} label="Note" span="full"><${TextInput} value=${t.note} onInput=${set('note')} /></${Field}>
    </div>
  </${Modal}>`;
}
