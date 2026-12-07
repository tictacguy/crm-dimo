// Preventivatore polizze: modulo guidato sopra i file Excel originali, con riepilogo in tempo reale
// e anteprima dei documenti (proposta, incarico, scheda interna) con la grafica del foglio.
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, Field, TextInput, NumInput, DateInput, Combo, Empty, Modal, toast, eur, pct, fdate } from '../ui.js';
import { useData, api } from '../store.js';
import { n } from '../calc.js';

const KEY = (id) => `crm-polizza-${id}`;
const loadValori = (id) => {
  try { return JSON.parse(localStorage.getItem(KEY(id)) || 'null'); } catch { return null; }
};
const primo = (s) => String(s ?? '').split(/[\n;,]/)[0].trim();

function fmt(r) {
  const v = r.valore;
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v !== 'number') return String(v);
  return r.formato === 'pct' ? `${(v * 100).toLocaleString('it-IT', { maximumFractionDigits: 3 })}%` : eur(v);
}

export function Polizze() {
  const [stato, setStato] = useState(null);
  const [tipo, setTipo] = useState(() => localStorage.getItem('crm-polizza-tipo'));
  const [gestisci, setGestisci] = useState(false);
  const ricarica = () => api('GET', 'polizze').then(setStato).catch((e) => toast(e.message, 'err'));
  useEffect(() => { ricarica(); }, []);

  const caricati = (stato || []).filter((s) => s.caricato);
  const attivo = caricati.find((s) => s.id === tipo) ?? caricati[0];
  useEffect(() => { if (attivo) localStorage.setItem('crm-polizza-tipo', attivo.id); }, [attivo?.id]);

  return html`<div class="page polizze-page">
    <${PageHead} icon="shield" crumb="Preventivatore polizze" title="Preventivatore polizze" sub="Calcolo con le tariffe dei file Excel originali"
      actions=${html`<button class="btn" onClick=${() => setGestisci(true)}><${Icon} name="upload" />File tariffe</button>`} />
    ${stato === null ? html`<div class="card pad"><p class="muted">Caricamento…</p></div>`
      : !caricati.length ? html`<div class="card pad">
        <${Empty} icon="shield" title="Carica i file dei preventivatori">Trascina qui i file Excel dei preventivatori (B1 Auto, B2 Veicoli commerciali, B3 Autocarri, C4 Cantiere, C5 Impiego fisso). Restano solo su questo computer, nella cartella dati del CRM.</${Empty}>
        <${Upload} onDone=${(s) => setStato(s)} />
      </div>`
      : html`
        <div class="chips polizze-tabs" role="tablist">
          ${stato.map((s) => html`<button role="tab" aria-selected=${attivo?.id === s.id} class=${`chip ${attivo?.id === s.id ? 'on' : ''} ${s.caricato ? '' : 'off'}`}
            onClick=${() => (s.caricato ? setTipo(s.id) : setGestisci(true))} title=${s.caricato ? '' : 'File non caricato: clicca per caricarlo'}>
            <b class="tipo-code">${s.id}</b>${s.titolo}</button>`)}
        </div>
        ${attivo && html`<${Preventivo} key=${`${attivo.id}-${attivo.aggiornato}`} tipo=${attivo.id} />`}`}
    ${gestisci && html`<${GestisciFile} stato=${stato || []} onChange=${setStato} onClose=${() => setGestisci(false)} />`}
  </div>`;
}

function Upload({ onDone, compact }) {
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const invia = async (files) => {
    setBusy(true);
    let ultimo = null;
    for (const f of files) {
      try {
        const res = await fetch('/api/polizze', { method: 'POST', headers: { 'X-CRM': '1', 'X-Filename': encodeURIComponent(f.name), 'Content-Type': 'application/octet-stream' }, body: f });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Errore ${res.status}`);
        ultimo = json.stato;
        toast(`${json.id} caricato`);
      } catch (e) {
        toast(`${f.name}: ${e.message}`, 'err');
      }
    }
    setBusy(false);
    if (ultimo) onDone(ultimo);
  };
  return html`<label class=${`dropzone ${compact ? 'compact' : ''} ${drag ? 'drag' : ''}`} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
    onDrop=${(e) => { e.preventDefault(); setDrag(false); invia([...e.dataTransfer.files]); }}>
    <input type="file" accept=".xlsx" multiple onChange=${(e) => { invia([...e.target.files]); e.target.value = ''; }} />
    <${Icon} name="upload" size=${compact ? 16 : 22} />
    <strong>${busy ? 'Caricamento…' : 'Trascina qui i file .xlsx o clicca per sceglierli'}</strong>
    <small class="muted">Puoi caricarli tutti insieme: il tipo si riconosce dal nome (B1…C5)</small>
  </label>`;
}

function GestisciFile({ stato, onChange, onClose }) {
  const togli = async (s) => {
    if (!confirm(`Rimuovere il file del preventivatore ${s.id} (${s.titolo})?`)) return;
    try { onChange(await api('DELETE', `polizze/${s.id}`)); } catch (e) { toast(e.message, 'err'); }
  };
  return html`<${Modal} title="File dei preventivatori" onClose=${onClose} footer=${html`<button class="btn primary" onClick=${onClose}>Fatto</button>`}>
    <p class="muted">Per aggiornare le tariffe carica di nuovo il file: sostituisce quello attuale.</p>
    <div class="file-list">${stato.map((s) => html`<div class="file-row">
      <b class="tipo-code">${s.id}</b><span class="grow">${s.titolo}<small class="muted">${s.caricato ? `Caricato il ${fdate(s.aggiornato.slice(0, 10))}` : 'Non caricato'}</small></span>
      ${s.caricato ? html`<${Icon} name="check" class="ok-ico" /><button class="icon-btn" onClick=${() => togli(s)} aria-label=${`Rimuovi ${s.id}`}><${Icon} name="trash" /></button>` : html`<span class="badge">mancante</span>`}
    </div>`)}</div>
    <${Upload} compact onDone=${onChange} />
  </${Modal}>`;
}

function Preventivo({ tipo }) {
  const data = useData();
  const [schema, setSchema] = useState(null);
  const [valori, setValori] = useState(null);
  const [res, setRes] = useState(null);
  const [doc, setDoc] = useState(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    api('GET', `polizze/${tipo}`).then((s) => {
      setSchema(s);
      setDoc(s.documenti[0]?.foglio ?? null);
      setValori({ ...s.iniziali, ...(loadValori(tipo) || {}) });
    }).catch((e) => toast(e.message, 'err'));
  }, [tipo]);

  // Ricalcolo (con un attimo di attesa mentre si scrive); le risposte vecchie vengono ignorate.
  useEffect(() => {
    if (!valori) return;
    localStorage.setItem(KEY(tipo), JSON.stringify(valori));
    const n = ++seq.current;
    setBusy(true);
    const t = setTimeout(() => {
      api('POST', `polizze/${tipo}/calcola`, { valori, documento: doc })
        .then((r) => { if (n === seq.current) setRes(r); })
        .catch((e) => toast(e.message, 'err'))
        .finally(() => { if (n === seq.current) setBusy(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [valori, doc]);

  const clienti = useMemo(() => data.clienti.map((c) => ({ id: c.id, label: c.ragione_sociale, sub: c.provincia })), [data.clienti]);
  if (!schema || !valori) return html`<div class="card pad"><p class="muted">Caricamento…</p></div>`;

  const set = (cella) => (v) => setValori((o) => ({ ...o, [cella]: v }));
  const info = (cella) => res?.campi?.[cella] ?? {};
  const daCliente = (id) => {
    const c = data.clienti.find((x) => x.id === id);
    if (!c) return;
    // Referente: nome e cognome separati; per i clienti importati con "NOME COGNOME" in un solo campo divido le due parole.
    let nome = c.referente?.trim() || '', cognome = c.referente_cognome?.trim() || '';
    if (!cognome && /^\S+\s+\S+$/.test(nome)) [nome, cognome] = nome.split(/\s+/);
    const mappa = {
      ragione_sociale: c.ragione_sociale, email: primo(c.email), telefono: primo(c.telefono), provincia: c.provincia,
      partita_iva: c.partita_iva, codice_fiscale: c.codice_fiscale || c.partita_iva, indirizzo: c.indirizzo, comune: c.comune, cap: c.cap, nome, cognome,
    };
    // Il cliente sostituisce tutti i dati anagrafici del modulo (anche quelli vuoti, per non mescolare due clienti).
    const next = { ...valori };
    for (const f of schema.campi) {
      if (!f.prefill) continue;
      const v = mappa[f.prefill];
      if (!v) { if (f.tipo !== 'select') next[f.cella] = ''; continue; }
      if (f.tipo === 'select') {
        const opt = (info(f.cella).opzioni || []).find((o) => String(o).toLowerCase() === String(v).trim().toLowerCase());
        if (opt !== undefined) next[f.cella] = opt;
      } else next[f.cella] = v;
    }
    setValori(next);
    const vuoti = [['partita_iva', 'P.IVA'], ['indirizzo', 'indirizzo'], ['comune', 'comune'], ['cap', 'CAP'], ['provincia', 'provincia']].filter(([k]) => !c[k]).map(([, l]) => l);
    toast(vuoti.length ? `Dati di ${c.ragione_sociale} inseriti. Nella scheda cliente mancano: ${vuoti.join(', ')}` : `Dati di ${c.ragione_sociale} inseriti`, vuoti.length ? 'warn' : 'ok');
  };
  const nuovo = () => {
    if (!confirm('Svuotare il modulo e iniziare un nuovo preventivo?')) return;
    localStorage.removeItem(KEY(tipo));
    setValori({ ...schema.iniziali });
  };

  // Finché mancano i dati obbligatori i numeri non hanno senso: li nascondo.
  const incompleto = res?.mancanti?.length > 0;
  const risultati = (res?.risultati || []).map((r) => (incompleto ? { ...r, valore: null } : r));
  const principale = risultati.find((r) => r.principale);
  const cliente = risultati.filter((r) => !r.interno && !r.principale);
  const interni = risultati.filter((r) => r.interno);
  // La provvigione del foglio è a livello Mercurio: all'agente va la sua quota, come per le polizze nelle pratiche.
  const qa = n(data.settings.quota_agente, 0.7);
  const provv = risultati.find((r) => r.provvigione);
  const tua = provv && { etichetta: `La tua provvigione (${pct(qa)})`, formato: 'eur', valore: typeof provv.valore === 'number' ? provv.valore * qa : null };
  const docInfo = schema.documenti.find((d) => d.foglio === doc);

  return html`<div class="polizza-wrap"><div class="polizza-grid">
    <div class="polizza-form">
      <div class="card polizza-toolbar">
        <span class="field-label">Compila dal cliente</span>
        <div class="grow"><${Combo} value=${null} items=${clienti} onInput=${daCliente} placeholder="Cerca un cliente del CRM…" /></div>
        <button class="btn ghost sm" onClick=${nuovo}><${Icon} name="refresh" />Nuovo preventivo</button>
      </div>
      ${schema.sezioni.map((s) => {
        const campi = schema.campi.filter((f) => f.sezione === s.id && !info(f.cella).nascosto);
        const fissi = schema.fissi.filter((f) => f.sezione === s.id);
        if (!campi.length) return null;
        return html`<section class="card polizza-sezione" key=${s.id}>
          <h3>${s.titolo}</h3>
          <div class="form-grid">
            ${campi.map((f) => html`<${Campo} key=${f.cella} f=${f} value=${valori[f.cella]} info=${info(f.cella)} onInput=${set(f.cella)} />`)}
            ${fissi.map((f) => html`<${Field} label=${f.etichetta} hint=${f.nota}><div class="input fixed">${f.valore}</div></${Field}>`)}
          </div>
        </section>`;
      })}
    </div>

    <aside class="polizza-side">
      <div class=${`card riepilogo ${busy ? 'busy' : ''}`} aria-live="polite">
        <small class="muted">${principale?.etichetta ?? 'Totale'}</small>
        <div class="riepilogo-tot tab">${principale ? fmt(principale) : '—'}</div>
        ${res?.mancanti?.length > 0 && html`<div class="notice warn"><${Icon} name="alert" /><span>Da compilare: ${res.mancanti.join(', ')}</span></div>`}
        ${res?.avvisi?.map((a) => html`<div class="notice bad"><${Icon} name="alert" /><span>${a}</span></div>`)}
        <div class="riepilogo-rows">${cliente.map((r) => html`<div class="res-row"><span>${r.etichetta}</span><span class="tab">${fmt(r)}</span></div>`)}</div>
        ${interni.length > 0 && html`<div class="riepilogo-interno">
          <small class="muted"><${Icon} name="eye" size=${12} /> Solo per te</small>
          ${interni.map((r) => html`<div class="res-row"><span>${r.etichetta}</span><span class="tab">${fmt(r)}</span></div>`)}
          ${tua && html`<div class="res-row strong"><span>${tua.etichetta}</span><span class="tab">${fmt(tua)}</span></div>`}
        </div>`}
      </div>
    </aside>
    <div class=${`card polizza-bar ${busy ? 'busy' : ''}`} aria-hidden="true">
      <div><small class="muted">Prezzo polizza</small><strong class="tab">${principale ? fmt(principale) : '—'}</strong></div>
      ${tua && html`<div><small class="muted">La tua provvigione</small><strong class="tab">${fmt(tua)}</strong></div>`}
    </div>
    </div>

    <section class="card polizza-docs">
      <div class="card-head">
        <h2>Documenti</h2>
        <div class="chips">${schema.documenti.map((d) => html`<button class=${`chip ${doc === d.foglio ? 'on' : ''}`} onClick=${() => setDoc(d.foglio)}>${d.titolo}${d.interno && html`<span>interno</span>`}</button>`)}</div>
        <span class="grow"></span>
        <button class="btn primary" onClick=${() => window.print()} disabled=${!res?.documento}><${Icon} name="printer" />Stampa / PDF</button>
      </div>
      ${docInfo?.interno && html`<div class="notice warn"><${Icon} name="eye" /><span>Documento interno: contiene provvigioni e margini, non va consegnato al cliente.</span></div>`}
      ${res?.documento ? html`<${Documento} layout=${res.documento} />` : html`<p class="muted">Caricamento del documento…</p>`}
    </section>
  </div>`;
}

function Campo({ f, value, info, onInput }) {
  const span = f.largo ? 2 : undefined;
  let input;
  if (f.tipo === 'select') {
    const opts = info.opzioni || [];
    const idx = opts.findIndex((o) => String(o).toLowerCase() === String(value ?? '').toLowerCase());
    input = html`<select class="input" value=${idx < 0 ? '' : String(idx)} onChange=${(e) => onInput(e.target.value === '' ? '' : opts[Number(e.target.value)])}>
      ${idx < 0 && html`<option value="">${value ? `${value} (non disponibile)` : '—'}</option>`}
      ${opts.map((o, i) => html`<option value=${String(i)}>${f.formato === 'pct' && typeof o === 'number' ? pct(o) : o}</option>`)}
    </select>`;
  } else if (f.tipo === 'money') input = html`<${NumInput} value=${value === '' ? null : value} onInput=${(v) => onInput(v ?? '')} suffix="€" min="0" />`;
  else if (f.tipo === 'number') input = html`<${NumInput} value=${value === '' ? null : value} onInput=${(v) => onInput(v ?? '')} suffix="%" max=${info.max} />`;
  else if (f.tipo === 'int') input = html`<${NumInput} value=${value === '' ? null : value} onInput=${(v) => onInput(v ?? '')} step="1" min="0" />`;
  else if (f.tipo === 'date') input = html`<${DateInput} value=${value} onInput=${(v) => onInput(v ?? '')} />`;
  else input = html`<${TextInput} value=${value} onInput=${onInput} />`;
  const hint = [f.nota, info.max !== undefined ? `massimo ${info.max}%` : null].filter(Boolean).join(' · ');
  return html`<${Field} label=${html`${f.etichetta}${f.obbligatorio ? html`<span class="req" aria-label="obbligatorio"> *</span>` : ''}`} span=${span} hint=${hint || null}>${input}</${Field}>`;
}

/** Foglio Excel disegnato come pagine A4: tabella con le larghezze di colonna, celle unite, stili e immagini. */
function Documento({ layout: L }) {
  const width = L.cols.reduce((a, b) => a + b, 0);
  const pagine = useMemo(() => {
    const tagli = [0, ...L.breaks.filter((b) => b > 0 && b < L.rows.length), L.rows.length];
    const yRiga = [0];
    for (const r of L.rows) yRiga.push(yRiga[yRiga.length - 1] + r.h);
    return tagli.slice(0, -1).map((da, i) => {
      const a = tagli[i + 1];
      const y0 = yRiga[da], y1 = yRiga[a];
      // Ogni immagine sta nella pagina della sua riga di ancoraggio.
      return { da, a, altezza: y1 - y0, immagini: L.images.filter((im) => im.r >= da && im.r < a).map((im) => ({ ...im, y: im.y - y0, r: im.r - da })) };
    });
  }, [L]);
  // Il browser può disegnare alcune righe più alte che in Excel (testo più grande della riga):
  // dopo il disegno riposiziono le immagini sulla riga reale, così non scivolano sopra il testo.
  const box = useRef();
  useLayoutEffect(() => {
    for (const sheet of box.current?.querySelectorAll('.doc-sheet') ?? []) {
      const top = sheet.getBoundingClientRect().top;
      const scala = sheet.offsetHeight ? sheet.getBoundingClientRect().height / sheet.offsetHeight : 1;
      const righe = sheet.querySelectorAll('tbody > tr');
      for (const img of sheet.querySelectorAll('img[data-r]')) {
        const tr = righe[Number(img.dataset.r)];
        if (tr && tr.offsetParent) img.style.top = `${(tr.getBoundingClientRect().top - top) / scala + Number(img.dataset.dy)}px`;
      }
    }
  }, [pagine]);
  // Le celle unite che attraversano un'interruzione di pagina vengono accorciate alla pagina.
  const righe = (p) => L.rows.slice(p.da, p.a).map((r, k) => html`<tr style=${`height:${r.h}px${r.h ? '' : ';display:none'}`}>
    ${r.cells.map((c) => html`<td colspan=${c.cs} rowspan=${c.rs ? Math.min(c.rs, p.a - p.da - k) : undefined} style=${L.styles[c.s] ?? ''}>${c.t ?? ''}</td>`)}
  </tr>`);
  // Area stampabile A4 con margini di 8 mm ≈ 733 × 1000 px (con un po' di margine): ogni pagina viene rimpicciolita per starci.
  const zoom = (p) => Math.min(1, 733 / width, 1000 / Math.max(1, p.altezza)).toFixed(3);
  return html`<div class="doc-pages" ref=${box}>
    ${pagine.map((p, i) => html`<div class="doc-page" key=${i} style=${`--print-zoom:${zoom(p)}`}>
      <div class="doc-sheet" style=${`width:${width}px`}>
        <table style=${`width:${width}px`}><colgroup>${L.cols.map((w) => html`<col style=${`width:${w}px`} />`)}</colgroup><tbody>${righe(p)}</tbody></table>
        ${p.immagini.map((im) => html`<img src=${im.src} alt="" data-r=${im.r} data-dy=${im.dy} style=${`left:${im.x}px;top:${im.y}px;width:${im.w}px;height:${im.h}px`} />`)}
      </div>
    </div>`)}
  </div>`;
}
