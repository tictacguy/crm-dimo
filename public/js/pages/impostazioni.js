import { html, useState, useEffect } from '/vendor/preact.js';
import { Icon, PageHead, Field, TextInput, NumInput, PctInput, Modal, toast } from '../ui.js';
import { useData, saveSettings, api, load } from '../store.js';
import { UpdateCard } from '../update.js';
import { ASSISTENTE_ATTIVO } from '../assistente.js';

/** Eliminazione di tutti i dati, con due conferme: avviso e poi la parola ELIMINA da scrivere. */
function EliminaDati() {
  const data = useData();
  const [step, setStep] = useState(0);
  const [parola, setParola] = useState('');
  const [busy, setBusy] = useState(false);
  const chiudi = () => { setStep(0); setParola(''); };
  const elimina = async () => {
    setBusy(true);
    try {
      const r = await api('POST', 'reset', { conferma: parola });
      await load();
      chiudi();
      toast(`Dati eliminati. Backup salvato: ${r.backup}`);
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };
  return html`<div class="card pad danger-card">
    <div class="card-head"><h2>Elimina tutti i dati</h2></div>
    <p class="muted">Cancella clienti, pratiche, attività, incassi, obiettivi, banche, storico e allegati, per ripartire da zero o reimportare l'Excel. Le impostazioni restano.</p>
    <p class="muted small">Prima di cancellare il CRM salva comunque un backup del database e degli allegati nella cartella dei backup.</p>
    <button class="btn danger" onClick=${() => setStep(1)}><${Icon} name="trash" />Elimina tutti i dati…</button>
    ${step === 1 && html`<${Modal} title="Eliminare tutti i dati?" onClose=${chiudi}
      footer=${html`<span class="grow"></span><button class="btn" onClick=${chiudi}>Annulla</button><button class="btn danger-solid" onClick=${() => setStep(2)}>Sì, continua</button>`}>
      <p>Verranno eliminati definitivamente dal CRM:</p>
      <ul class="danger-list">
        <li><strong>${data.clienti.length}</strong> clienti e lead, con storico e <strong>${data.allegati.length}</strong> allegati</li>
        <li><strong>${data.pratiche.length}</strong> pratiche</li>
        <li><strong>${data.attivita.length}</strong> attività e <strong>${data.incassi.length}</strong> incassi</li>
        <li>obiettivi, banche e tassi di riferimento</li>
      </ul>
      <p class="muted small">Le impostazioni (nome, quote provvigionali) restano. Viene salvato un backup prima di cancellare.</p>
    </${Modal}>`}
    ${step === 2 && html`<${Modal} title="Conferma definitiva" onClose=${chiudi}
      footer=${html`<span class="grow"></span><button class="btn" onClick=${chiudi}>Annulla</button><button class="btn danger-solid" disabled=${parola !== 'ELIMINA' || busy} onClick=${elimina}><${Icon} name="trash" />${busy ? 'Eliminazione…' : 'Elimina tutto'}</button>`}>
      <p>Per confermare scrivi <strong>ELIMINA</strong> qui sotto.</p>
      <input class="input" value=${parola} onInput=${(e) => setParola(e.target.value.trim().toUpperCase())} placeholder="ELIMINA" aria-label="Scrivi ELIMINA per confermare" autofocus />
    </${Modal}>`}
  </div>`;
}

function AssistenteCard() {
  const [cfg, setCfg] = useState(null);
  useEffect(() => { api('GET', 'assistente').then(setCfg).catch(() => setCfg({ configured: false })); }, []);
  return html`<div class="card pad">
    <div class="card-head"><h2>Assistente AI</h2>${cfg && html`<span class=${`badge ${cfg.configured ? 'good' : 'warn'}`}><i></i>${cfg.configured ? 'Attivo' : 'Non configurato'}</span>`}</div>
    <p class="muted">Il pulsante <b>Assistente</b> in alto a destra risponde a domande sui dati del CRM (clienti, pratiche, provvigioni, obiettivi, calendario). Legge i dati ma non li modifica.</p>
    ${cfg?.configured ? html`<p class="muted small">Modello: <code>${cfg.model}</code> · la chiave resta sul server e non viene mai inviata al browser.</p>`
    : html`<p class="muted small">Per attivarlo crea (o modifica) il file <code>.env</code> nella cartella del CRM, accanto ad <code>avvia-crm.bat</code>, con la riga <code>AI=la-tua-chiave</code>, poi riavvia il CRM.</p>`}
  </div>`;
}

function ImportExcel() {
  const data = useData();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const hasData = data.clienti.length + data.pratiche.length > 0;

  const choose = async (f) => {
    if (!f) return;
    if (!/\.xlsx?$/i.test(f.name)) return toast('Seleziona un file Excel (.xlsx)', 'err');
    setFile(f);
    setPreview(null);
    setBusy(true);
    try {
      setPreview((await api('POST', 'import?mode=preview', await f.arrayBuffer(), true)).summary);
    } catch (e) {
      toast(e.message, 'err');
      setFile(null);
    } finally {
      setBusy(false);
    }
  };
  const run = async () => {
    if (hasData && !confirm(`Tutti i dati attuali (${data.clienti.length} clienti, ${data.pratiche.length} pratiche) verranno SOSTITUITI con quelli dell'Excel.\nPrima dell'import viene creato automaticamente un backup.\n\nProcedere?`)) return;
    setBusy(true);
    try {
      const r = await api('POST', 'import?mode=replace', await file.arrayBuffer(), true);
      await load();
      toast(`Import completato: ${r.summary.clienti} clienti, ${r.summary.pratiche} pratiche`);
      setFile(null);
      setPreview(null);
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return html`<div class="card pad">
    <div class="card-head"><h2>Importa da Excel</h2></div>
    <p class="muted">Carica il file "situazione pratiche" (.xlsx). Vengono letti i fogli <b>RIEPILOGO</b> (pratiche leasing e NLT), <b>CRM</b> (clienti e lead), <b>OBIETTIVI</b>, <b>CALENDARIO</b>, <b>LEGENDA BANCHE</b> e i <b>preventivatori</b>.</p>
    <label class=${`dropzone ${drag ? 'drag' : ''}`} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files[0]); }}>
      <input type="file" accept=".xlsx,.xls" onChange=${(e) => choose(e.target.files[0])} />
      <${Icon} name="upload" size=${24} />
      <strong>${file ? file.name : 'Trascina qui il file Excel o clicca per sceglierlo'}</strong>
      <small class="muted">${busy ? 'Analisi in corso…' : 'Il file viene prima analizzato: nulla viene modificato finché non confermi.'}</small>
    </label>
    ${preview && html`<div class="preview">
      <h3>Anteprima dell'import</h3>
      <div class="preview-stats">
        <div><strong>${preview.pratiche}</strong><small>pratiche</small></div>
        <div><strong>${preview.clienti}</strong><small>clienti (${preview.clientiCreatiDaPratiche} creati dalle pratiche)</small></div>
        <div><strong>${preview.attivita}</strong><small>attività calendario</small></div>
        <div><strong>${preview.incassi}</strong><small>incassi mensili</small></div>
        <div><strong>${preview.banche}</strong><small>banche</small></div>
        <div><strong>${preview.tassi}</strong><small>tassi di riferimento</small></div>
      </div>
      <ul class="muted small">${preview.fogli.map((f) => html`<li>${f}</li>`)}</ul>
      ${preview.warnings.length > 0 && html`<details><summary>${preview.warnings.length} avvisi</summary><ul class="small">${preview.warnings.map((w) => html`<li>${w}</li>`)}</ul></details>`}
      <div class="actions">
        <button class="btn" onClick=${() => { setFile(null); setPreview(null); }}>Annulla</button>
        <button class="btn primary" disabled=${busy} onClick=${run}><${Icon} name="upload" />${hasData ? 'Importa e sostituisci i dati' : 'Importa i dati'}</button>
      </div>
    </div>`}
  </div>`;
}

export function Impostazioni() {
  const data = useData();
  const [s, setS] = useState({ ...data.settings });
  const set = (k) => (v) => setS((o) => ({ ...o, [k]: v }));
  const save = () => saveSettings({ nome_utente: s.nome_utente || '', quota_mercurio: s.quota_mercurio ?? 0.7, quota_agente: s.quota_agente ?? 0.7, obiettivo_mensile: s.obiettivo_mensile ?? 0 });

  return html`<div class="page">
    <${PageHead} icon="settings" crumb="Impostazioni" title="Impostazioni" sub="Import dati, parametri provvigionali e backup" />
    <${ImportExcel} />
    <div class="grid-2 even">
      <div class="card pad">
        <div class="card-head"><h2>Profilo e provvigioni</h2></div>
        <div class="form-grid two">
          <${Field} label="Nome agente" span="full"><${TextInput} value=${s.nome_utente} onInput=${set('nome_utente')} /></${Field}>
          <${Field} label="Quota Mercurio (default)" hint="Su provvigione Uninet"><${PctInput} value=${s.quota_mercurio} onInput=${set('quota_mercurio')} /></${Field}>
          <${Field} label="Quota agente (default)" hint="Su quota Mercurio"><${PctInput} value=${s.quota_agente} onInput=${set('quota_agente')} /></${Field}>
          <${Field} label="Obiettivo mensile (default)" hint="Usato per i mesi senza obiettivo specifico"><${NumInput} value=${s.obiettivo_mensile} onInput=${set('obiettivo_mensile')} suffix="€" /></${Field}>
        </div>
        <p class="muted small">Le quote vengono applicate alle nuove pratiche; ogni pratica conserva le proprie quote.</p>
        <button class="btn primary" onClick=${save}><${Icon} name="check" />Salva impostazioni</button>
      </div>
      <div class="card pad">
        <div class="card-head"><h2>Backup ed esportazione</h2></div>
        <p class="muted">Il database viene salvato automaticamente ogni giorno (ultimi 14 backup) e prima di ogni import, all'interno del volume dati di Docker. Per tenere una copia sul PC usa i pulsanti qui sotto.</p>
        <div class="actions left">
          <a class="btn" href="/api/export" download><${Icon} name="download" />Esporta tutto in Excel</a>
          <a class="btn" href="/api/backup" download><${Icon} name="download" />Scarica backup database</a>
        </div>
        <p class="muted small">Contenuto attuale: ${data.clienti.length} clienti · ${data.pratiche.length} pratiche · ${data.attivita.length} attività · ${data.incassi.length} incassi · ${data.allegati.length} allegati.</p>
        <p class="muted small">Gli allegati sono salvati nel volume dati di Docker (cartella <code>allegati</code>) e non sono inclusi nel backup del database.</p>
      </div>
    </div>
    <div class="grid-2 even">
      <${UpdateCard} />
      ${ASSISTENTE_ATTIVO ? html`<${AssistenteCard} />` : html`<${EliminaDati} />`}
    </div>
    ${ASSISTENTE_ATTIVO && html`<${EliminaDati} />`}
  </div>`;
}
