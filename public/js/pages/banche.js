import { html, useState } from '/vendor/preact.js';
import { Icon, PageHead, Modal, Field, TextInput, TextArea, Empty } from '../ui.js';
import { useData, saveRecord, deleteRecord, saveSettings } from '../store.js';
import { copia } from './documenti.js';
import { GRUPPI_SOCIETA, righeDocumenti, testoDocumenti } from '../calc.js';

const CAMPI = [['importo_minimo', 'Importo minimo'], ['anni_usato', 'Anni usato'], ['anticipo', 'Anticipo'], ['mcc', 'MCC'], ['delibera', 'Delibera'], ['note', 'Note']];

export function Banche() {
  const data = useData();
  const [edit, setEdit] = useState(null);
  const [note, setNote] = useState(null);
  return html`<div class="page">
    <${PageHead} icon="bank" crumb="Banche" title="Legenda banche" sub="Criteri di ogni banca/società per scegliere a chi proporre la pratica"
      actions=${html`<button class="btn primary" onClick=${() => setEdit({})}><${Icon} name="plus" />Nuova banca</button>`} />
    ${data.banche.length ? html`<div class="bank-grid">${data.banche.map((b) => html`<div class="card bank" key=${b.id}>
      <div class="card-head"><div class="cell-main"><div class="avatar">${b.nome.slice(0, 1)}</div><h2>${b.nome}</h2></div>
        <button class="icon-btn" onClick=${() => setEdit(b)} aria-label=${`Modifica ${b.nome}`}><${Icon} name="edit" /></button></div>
      <dl>${CAMPI.filter(([k]) => b[k]).map(([k, l]) => html`<dt>${l}</dt><dd>${b[k]}</dd>`)}</dl>
      ${Object.keys(GRUPPI_SOCIETA).filter((g) => righeDocumenti(b[`documenti_${g}`]).length).map((g) => html`<details class="bank-docs">
        <summary>Documenti ${GRUPPI_SOCIETA[g].titolo.toLowerCase()} (${righeDocumenti(b[`documenti_${g}`]).length})</summary>
        <ol class="doc-list">${righeDocumenti(b[`documenti_${g}`]).map((r) => html`<li>${r}</li>`)}</ol>
        <button class="btn sm" onClick=${() => copia(`${b.nome} · ${testoDocumenti(g, b[`documenti_${g}`])}`)}><${Icon} name="clip" />Copia elenco</button>
      </details>`)}
    </div>`)}</div>` : html`<div class="card pad"><${Empty} icon="bank" title="Nessuna banca">Importa l'Excel o aggiungi una banca.</${Empty}></div>`}
    <div class="card pad">
      <div class="card-head"><h2>Note generali</h2>${note === null ? html`<button class="btn sm" onClick=${() => setNote(data.settings.note_banche || '')}><${Icon} name="edit" />Modifica</button>` : html`<div class="actions"><button class="btn sm" onClick=${() => setNote(null)}>Annulla</button><button class="btn primary sm" onClick=${async () => { await saveSettings({ note_banche: note }); setNote(null); }}>Salva</button></div>`}</div>
      ${note === null ? html`<p class="prewrap">${data.settings.note_banche || html`<span class="muted">Nessuna nota.</span>`}</p>` : html`<${TextArea} rows="8" value=${note} onInput=${setNote} />`}
    </div>
    ${edit && html`<${BancaForm} banca=${edit} onClose=${() => setEdit(null)} />`}
  </div>`;
}

function BancaForm({ banca, onClose }) {
  const [b, setB] = useState({ ...banca });
  const set = (k) => (v) => setB((o) => ({ ...o, [k]: v }));
  const save = async () => {
    if (!b.nome?.trim()) return alert('Inserisci il nome.');
    await saveRecord('banche', b);
    onClose();
  };
  return html`<${Modal} title=${b.id ? b.nome : 'Nuova banca'} onClose=${onClose}
    footer=${html`${b.id && html`<button class="btn danger ghost" onClick=${async () => { if (confirm('Eliminare questa banca?')) { await deleteRecord('banche', b.id); onClose(); } }}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span><button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}>Salva</button>`}>
    <div class="form-grid two">
      <${Field} label="Nome" span="full"><${TextInput} value=${b.nome} onInput=${set('nome')} /></${Field}>
      ${CAMPI.map(([k, l]) => html`<${Field} label=${l} span=${k === 'note' ? 'full' : null}><${TextArea} rows=${k === 'note' ? 4 : 2} value=${b[k]} onInput=${set(k)} /></${Field}>`)}
      ${Object.entries(GRUPPI_SOCIETA).map(([g, x]) => html`<${Field} label=${`Documenti da richiedere · ${x.titolo.toLowerCase()}`} span="full" hint="Un documento per riga"><${TextArea} rows="5" value=${b[`documenti_${g}`]} onInput=${set(`documenti_${g}`)} placeholder=${g === 'capitali' ? 'Es.\nVisura camerale\nUltimi 2 bilanci' : 'Es.\nVisura camerale\nUltime 2 dichiarazioni dei redditi'} /></${Field}>`)}
    </div>
  </${Modal}>`;
}
