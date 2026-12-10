import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, Badge, Drawer, Field, TextInput, TextArea, NumInput, PctInput, DateInput, Select, YesNo, Segmented, Combo, Empty, StatoPicker, eur, pct, fdate, norm, today, praticaKind } from '../ui.js';
import { useData, derived, savePratica, saveRecord, deleteRecord, go, back } from '../store.js';
import { calcPratica, STATI_PRATICA, MESI, isFirmata, isKO, competenza, livelloPerBanca, n, categoriaBene, CATEGORIE_BENE, contratto, MESI_PREAVVISO, chiaveFornitore } from '../calc.js';
import { TabellaOfferte, OffertaForm } from './fornitori.js';
import { Allegati } from './allegati.js';

const EXTRA_TIPI = ['Mandato', 'Sabatini', 'Iperammortamento', 'Mediazione', 'Altro'];
const SORTS = {
  numero: (r) => Number(r.p.numero) || 0,
  cliente: (r) => norm(r.cliente),
  valore: (r) => r.p.valore_bene || 0,
  competenza: (r) => (r.c.anno || 0) * 100 + (r.c.mese || 0),
  firma: (r) => r.p.data_firma || '',
  totale: (r) => r.tot,
};

export function Pratiche({ parts, query }) {
  const data = useData();
  const d = derived();
  const anni = useMemo(() => [...new Set(data.pratiche.map((p) => competenza(p).anno).filter(Boolean))].sort((a, b) => b - a), [data.pratiche]);
  const [f, setF] = useState({ q: '', anno: anni.includes(new Date().getFullYear()) ? String(new Date().getFullYear()) : '', mese: '', stato: '', tipo: '', banca: '' });
  const [sort, setSort] = useState({ key: 'competenza', dir: -1 });
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v ?? '' }));

  const banche = useMemo(() => [...new Set(data.pratiche.map((p) => (p.banca || '').toUpperCase().trim()).filter(Boolean))].sort(), [data.pratiche]);
  const rows = useMemo(() => {
    const nq = norm(f.q);
    return data.pratiche
      .map((p) => {
        const cliente = d.clientiById.get(p.cliente_id)?.ragione_sociale ?? '—';
        return { p, cliente, c: competenza(p), tot: calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente };
      })
      .filter(({ p, c, cliente }) =>
        (!f.anno || String(c.anno) === f.anno) &&
        (!f.mese || String(c.mese) === f.mese) &&
        (!f.stato || (f.stato === 'firmate' ? isFirmata(p) : p.stato === f.stato)) &&
        (!f.tipo || p.tipo === f.tipo) &&
        (!f.banca || (p.banca || '').toUpperCase().trim() === f.banca) &&
        (!nq || norm(`${cliente} ${p.banca} ${p.tipologia_bene} ${p.fornitore} ${p.numero} ${p.referente_nome} ${p.esito_note}`).includes(nq)))
      .sort((a, b) => {
        const x = SORTS[sort.key](a), y = SORTS[sort.key](b);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
      });
  }, [data, f, sort]);

  const tot = rows.reduce((s, r) => ({ valore: s.valore + (r.p.valore_bene || 0), agente: s.agente + (isKO(r.p) ? 0 : r.tot) }), { valore: 0, agente: 0 });
  const counts = useMemo(() => {
    const c = { '': 0 };
    for (const p of data.pratiche) if (!f.anno || String(competenza(p).anno) === f.anno) { c[''] += 1; c[p.stato] = (c[p.stato] || 0) + 1; }
    return c;
  }, [data.pratiche, f.anno]);

  const Th = ({ k, children, r }) => html`<th class=${r ? 'r' : ''}><button class="th-sort" onClick=${() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : -1 }))}>${children}${sort.key === k && html`<span aria-hidden="true">${sort.dir > 0 ? ' ↑' : ' ↓'}</span>`}</button></th>`;

  const editing = parts[1] === 'nuova' ? { nuova: true } : parts[1] ? data.pratiche.find((p) => p.id === Number(parts[1])) : null;

  return html`<div class="page">
    <${PageHead} icon="file" crumb="Pratiche" title="Pratiche" sub=${`${rows.length} pratiche · valore beni ${eur(tot.valore, false)} · provvigioni agente ${eur(tot.agente)} (escluse perse e bocciate)`}
      actions=${html`<a class="btn primary" href="#/pratiche/nuova"><${Icon} name="plus" />Nuova pratica</a>`} />

    <div class="chips">
      ${[['', 'Tutte'], ...Object.entries(STATI_PRATICA)].map(([k, l]) => html`<button class=${`chip ${f.stato === k ? 'on' : ''}`} onClick=${() => set('stato')(k)}>${l}<span>${counts[k] || 0}</span></button>`)}
      <button class=${`chip ${f.stato === 'firmate' ? 'on' : ''}`} onClick=${() => set('stato')('firmate')}>Firmate</button>
    </div>
    <div class="filters">
      <div class="search-box"><${Icon} name="search" /><input placeholder="Cerca cliente, banca, bene, fornitore…" value=${f.q} onInput=${(e) => set('q')(e.target.value)} /></div>
      <${Select} value=${f.anno} onInput=${set('anno')} placeholder="Tutto" options=${anni.map((a) => [String(a), String(a)])} />
      <${Select} value=${f.mese} onInput=${set('mese')} placeholder="Tutti i mesi" options=${MESI.map((m, i) => [String(i + 1), m])} />
      <${Select} value=${f.tipo} onInput=${set('tipo')} placeholder="Leasing + NLT" options=${[['leasing', 'Leasing'], ['nlt', 'Noleggio lungo termine']]} />
      <${Select} value=${f.banca} onInput=${set('banca')} placeholder="Tutte le banche" options=${banche.map((b) => [b, b])} />
    </div>

    <div class="card table-card">
      ${rows.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><${Th} k="numero">N°</${Th}><${Th} k="cliente">Cliente / bene</${Th}><th>Banca</th><${Th} k="valore" r>Valore</${Th}><th>Stato</th><${Th} k="competenza">Mese</${Th}><${Th} k="firma">Firma</${Th}><${Th} k="totale" r>Provv. agente</${Th}><th class="c">Pagata</th></tr></thead>
        <tbody>${rows.map(({ p, cliente, c, tot: t }) => html`<tr key=${p.id} onClick=${() => go(`/pratiche/${p.id}`)} tabindex="0" onKeyDown=${(e) => e.key === 'Enter' && go(`/pratiche/${p.id}`)}>
          <td class="muted">${p.numero ?? '—'}</td>
          <td><div class="cell-main"><${Icon} name="file" class="muted" /><div><strong>${cliente}</strong><small class="muted">${[p.tipo === 'nlt' ? 'NLT' : null, p.tipologia_bene, p.fornitore].filter(Boolean).join(' · ') || '—'}</small></div></div></td>
          <td class="clip narrow" title=${p.banca ?? ''}>${p.banca ?? '—'}</td>
          <td class="r tab">${eur(p.valore_bene, false)}</td>
          <td><${Badge} kind=${praticaKind(p.stato)}>${STATI_PRATICA[p.stato]}</${Badge}></td>
          <td>${c.mese ? `${MESI[c.mese - 1].slice(0, 3)} ${c.anno}` : c.anno ?? '—'}</td>
          <td>${fdate(p.data_firma)}</td>
          <td class=${`r tab ${isKO(p) ? 'strike muted' : ''}`}><strong>${eur(t)}</strong></td>
          <td class="c">${p.provv_pagata ? html`<span title="Provvigione pagata" class="ok-dot"><${Icon} name="check" size=${14} /></span>` : html`<span class="muted" title="Non pagata">—</span>`}</td>
        </tr>`)}</tbody>
      </table></div>` : html`<${Empty} title="Nessuna pratica" icon="file">Modifica i filtri o crea una nuova pratica.</${Empty}>`}
    </div>
    ${editing && html`<${PraticaForm} key=${parts[1]} pratica=${editing.nuova ? null : editing} clienteId=${Number(query.get('cliente')) || null} offerta=${data.offerte.find((o) => o.id === Number(query.get('offerta'))) ?? null} onClose=${() => back('/pratiche')} />`}
  </div>`;
}

export function PraticaForm({ pratica, clienteId, offerta, onClose }) {
  const data = useData();
  const d = derived();
  const s = data.settings;
  const now = new Date();
  const [p, setP] = useState(() => pratica ? { ...pratica } : {
    tipo: 'leasing', stato: 'in_attesa', anno: now.getFullYear(), mese: now.getMonth() + 1, cliente_id: clienteId,
    livello_provvigione: 'uninet', quota_mercurio: s.quota_mercurio, quota_agente: s.quota_agente, riscatto_perc: 0.01, data_incarico: now.toISOString().slice(0, 10),
    // Pratica creata da un'offerta del fornitore: bene, importo e fornitore arrivano dall'offerta.
    ...(offerta ? { tipologia_bene: offerta.bene, valore_bene: offerta.importo, fornitore: d.fornitoriById.get(offerta.fornitore_id)?.ragione_sociale } : {}),
  });
  const [ex, setEx] = useState(() => (pratica ? (d.extraBy.get(pratica.id) || []).map(({ tipo, importo, livello }) => ({ tipo, importo, livello })) : []));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k) => (v) => setP((o) => ({ ...o, [k]: v }));
  // La banca decide la catena provvigionale: IFIS paga già a livello Mercurio, le altre a livello Uninet.
  const setBanca = (banca) => setP((o) => ({ ...o, banca, ...(o.tipo !== 'nlt' && banca ? { livello_provvigione: livelloPerBanca(banca) } : {}) }));
  const calc = calcPratica(p, ex);
  const nlt = p.tipo === 'nlt';
  // NLT: provvigioni totali come importo oppure come % del valore del veicolo. Cambiando modo converto il valore;
  // l'importo resta salvato finché non c'è una % (senza valore del veicolo non si perde nulla).
  const [modoPerc, setModoPerc] = useState(null);
  const percNlt = modoPerc ?? p.perc_provvigione != null;
  const setPercNlt = (perc) => {
    setModoPerc(perc);
    setP((o) => (perc
      ? { ...o, perc_provvigione: n(o.valore_bene) && n(o.provvigione_lorda) ? Math.round((o.provvigione_lorda / o.valore_bene) * 1e6) / 1e6 : null }
      : { ...o, provvigione_lorda: calc.uninet ? Math.round(calc.uninet * 100) / 100 : null, perc_provvigione: null }));
  };

  const save = async () => {
    if (!p.cliente_id) return setErr('Seleziona o crea il cliente.');
    setSaving(true);
    try {
      const saved = await savePratica(p, ex.filter((e) => e.importo));
      // Pratica nata da un'offerta: l'offerta diventa accettata e resta collegata alla pratica.
      if (offerta) await saveRecord('offerte', { id: offerta.id, stato: 'accettata', pratica_id: saved.id, cliente_id: saved.cliente_id }, null);
      onClose();
    } catch { /* toast già mostrato */ } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!confirm('Eliminare definitivamente questa pratica?')) return;
    await deleteRecord('pratiche', pratica.id, 'Pratica eliminata');
    onClose();
  };
  const creaCliente = async (nome) => {
    const c = await saveRecord('clienti', { ragione_sociale: nome.toUpperCase(), stato: 'in_trattativa' }, 'Cliente creato');
    set('cliente_id')(c.id);
  };
  const cliente = d.clientiById.get(p.cliente_id);
  const fornitori = useMemo(() => [...new Set([...data.fornitori.map((f) => f.ragione_sociale), ...data.pratiche.map((x) => (x.fornitore || '').trim().toUpperCase())].filter(Boolean))].sort(), [data.fornitori, data.pratiche]);
  const ctr = contratto(p, today());
  const steps = [['data_incarico', 'Incarico'], ['data_istruttoria', 'Istruttoria'], ['data_esito', 'Esito'], ['data_firma', 'Firma contratto']];

  return html`<${Drawer} wide title=${pratica ? `Pratica ${pratica.numero ? `n. ${pratica.numero}` : ''} · ${cliente?.ragione_sociale ?? ''}` : 'Nuova pratica'} subtitle=${pratica ? `${nlt ? 'Noleggio lungo termine' : 'Leasing / finanziamento'} · ${STATI_PRATICA[p.stato]}` : null} onClose=${onClose}
    footer=${html`${pratica && html`<button class="btn danger ghost" onClick=${remove}><${Icon} name="trash" />Elimina</button>
        <a class="btn ghost" href=${`/api/pratiche/${pratica.id}/export?formato=pdf`} download title="Scarica in PDF i dati principali e gli economics della pratica (ultima versione salvata)"><${Icon} name="download" />PDF</a>
        <a class="btn ghost" href=${`/api/pratiche/${pratica.id}/export`} download title="Scarica in Excel i dati principali e gli economics della pratica (ultima versione salvata)"><${Icon} name="table" />Excel</a>`}<span class="grow"></span>${err && html`<span class="err">${err}</span>`}
      <button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" disabled=${saving} onClick=${save}><${Icon} name="check" />Salva pratica</button>`}>

    <div class=${`stepper ${p.stato === 'conclusa' ? 'complete' : ''}`}>${steps.map(([k, l], i) => {
      // Una pratica conclusa (firmata) ha completato tutto l'iter, anche se mancano alcune date.
      const done = p.stato === 'conclusa' || !!p[k];
      return html`<div class=${`step ${done ? 'done' : ''}`}><span class="dot">${done ? html`<${Icon} name="check" size=${12} />` : i + 1}</span><div><strong>${l}</strong><small class="muted">${p[k] ? fdate(p[k]) : done ? 'Completato' : '—'}</small></div></div>`;
    })}</div>

    ${p.stato === 'conclusa' && (ctr ? html`<div class="contratto-box"><${AvanzamentoContratto} c=${ctr} /></div>`
      : html`<div class="notice"><${Icon} name="clock" /><span>Inserisci <strong>data firma contratto</strong> e <strong>durata</strong> per vedere l'avanzamento del contratto e ricevere i promemoria (metà, 75%, ${MESI_PREAVVISO} mesi prima della scadenza e scadenza).</span></div>`)}

    <section class="form-section esito">
      <h3>Esito pratica</h3>
      <div class="form-grid">
        <${Field} label="Esito"><${StatoPicker} value=${p.stato} onInput=${set('stato')} options=${Object.entries(STATI_PRATICA)} /></${Field}>
        <${Field} label="Commento" span="2" hint=${p.stato === 'conclusa' ? 'Conclusa = firmata: la pratica conta nel firmato.' : isKO(p) ? 'Esce dalla pipeline e dai totali.' : null}><${TextArea} rows="2" value=${p.esito_note} onInput=${set('esito_note')} placeholder="Es. delibera ok, manca il documento…" /></${Field}>
      </div>
    </section>

    <section class="form-section">
      <h3>Generale</h3>
      <div class="form-grid">
        <${Field} label="Tipo"><${Segmented} value=${p.tipo} onInput=${set('tipo')} options=${[['leasing', 'Leasing'], ['nlt', 'NLT']]} /></${Field}>
        <${Field} label="Numero pratica"><${TextInput} value=${p.numero} onInput=${set('numero')} /></${Field}>
        <${Field} label="Cliente *" span="2"><${Combo} value=${p.cliente_id} onInput=${set('cliente_id')} items=${d.clientiItems} placeholder="Cerca o crea cliente…" onCreate=${creaCliente} /></${Field}>
        <${Field} label="Competenza"><div class="pair"><${Select} placeholder="Mese" value=${p.mese ? String(p.mese) : ''} onInput=${(v) => set('mese')(v ? Number(v) : null)} options=${MESI.map((m, i) => [String(i + 1), m])} /><${NumInput} value=${p.anno} onInput=${set('anno')} step="1" /></div></${Field}>
      </div>
    </section>

    <section class="form-section">
      <h3>${nlt ? 'Veicolo e società NLT' : 'Bene e piano finanziario'}</h3>
      <div class="form-grid">
        <${Field} label=${nlt ? 'Società NLT' : 'Banca'}><input class="input" list="banche-list" value=${p.banca ?? ''} onInput=${(e) => setBanca(e.target.value)} /><datalist id="banche-list">${data.banche.map((b) => html`<option value=${b.nome} />`)}</datalist></${Field}>
        <${Field} label=${nlt ? 'Vettura' : 'Tipologia di bene'}><${TextInput} value=${p.tipologia_bene} onInput=${set('tipologia_bene')} /></${Field}>
        <${Field} label="Settore del bene" hint="Per l'analisi per settore"><${Select} value=${p.categoria_bene} onInput=${set('categoria_bene')} placeholder=${`Automatico: ${categoriaBene({ ...p, categoria_bene: null })}`} options=${CATEGORIE_BENE.map((c) => [c, c])} /></${Field}>
        <${Field} label="Fornitore"><input class="input" list="fornitori-list" value=${p.fornitore ?? ''} onInput=${(e) => set('fornitore')(e.target.value)} /><datalist id="fornitori-list">${fornitori.map((f) => html`<option value=${f} />`)}</datalist></${Field}>
        <${Field} label="Valore bene"><${NumInput} value=${p.valore_bene} onInput=${set('valore_bene')} suffix="€" /></${Field}>
        <${Field} label="Durata contratto" hint=${p.stato === 'conclusa' ? 'Con la data di firma attiva i promemoria di scadenza' : null}><${NumInput} value=${p.durata_mesi} onInput=${set('durata_mesi')} step="1" suffix="mesi" /></${Field}>
        ${!nlt && html`
          <${Field} label="Anticipo" hint="Es. 20%, 1 rata, 12.400 €"><${TextInput} value=${p.anticipo} onInput=${set('anticipo')} /></${Field}>
          <${Field} label="Canone mensile"><${NumInput} value=${p.canone_mensile} onInput=${set('canone_mensile')} suffix="€" /></${Field}>
          <${Field} label="Riscatto"><${PctInput} value=${p.riscatto_perc} onInput=${set('riscatto_perc')} /></${Field}>
          <${Field} label="Tasso"><div class="pair"><${Select} placeholder="Tipo" value=${p.tasso_tipo} onInput=${set('tasso_tipo')} options=${[['fisso', 'Fisso'], ['variabile', 'Variabile']]} /><${PctInput} value=${p.tasso} onInput=${set('tasso')} /></div></${Field}>
          <${Field} label="Costo interno"><${NumInput} value=${p.costo_interno} onInput=${set('costo_interno')} suffix="€" /></${Field}>
          <${Field} label="Sabatini"><${YesNo} value=${p.sabatini} onInput=${set('sabatini')} /></${Field}>
          <${Field} label="Sabatini (piano fin.)"><${YesNo} value=${p.sabatini_piano} onInput=${set('sabatini_piano')} /></${Field}>
          <${Field} label="Industria 4.0"><${YesNo} value=${p.industria40} onInput=${set('industria40')} /></${Field}>`}
      </div>
    </section>

    ${pratica?.cliente_id ? html`<${OffertaPratica} pratica=${pratica} />`
      : html`<section class="form-section"><h3>Offerta</h3><p class="muted">${offerta ? 'Salva la pratica: l\'offerta del fornitore verrà collegata automaticamente, poi potrai allegarne il PDF.' : 'Salva la pratica per allegare l\'offerta del fornitore.'}</p></section>`}

    <section class="form-section">
      <h3>Iter della pratica</h3>
      <div class="form-grid">
        ${steps.map(([k, l]) => html`<${Field} label=${l}><${DateInput} value=${p[k]} onInput=${set(k)} /></${Field}>`)}
        <${Field} label="Conta nel firmato" hint=${p.stato === 'conclusa' ? 'Sempre, perché la pratica è conclusa' : 'Anche senza data di firma (es. pratica approvata)'}>${p.stato === 'conclusa' ? html`<div class="seg"><button type="button" class="on" disabled>Sì</button></div>` : html`<${YesNo} value=${p.firmata} onInput=${set('firmata')} />`}</${Field}>
      </div>
    </section>

    ${!nlt && html`<section class="form-section">
      <h3>Polizza</h3>
      <div class="form-grid">
        <${Field} label="Tipo polizza"><input class="input" list="polizze-list" value=${p.tipo_polizza ?? ''} onInput=${(e) => set('tipo_polizza')(e.target.value)} /><datalist id="polizze-list"><option value="F&I" /><option value="F&I + KASKO 1 ANNO" /><option value="ALL RISK" /></datalist></${Field}>
        <${Field} label="Canone mensile polizza"><${NumInput} value=${p.canone_polizza} onInput=${set('canone_polizza')} suffix="€" /></${Field}>
        <${Field} label="Provvigione polizza" hint="Livello Mercurio: 1.000 → tu 700"><${NumInput} value=${p.polizza} onInput=${set('polizza')} suffix="€" /></${Field}>
        <${Field} label="Premio polizza" hint="Importo lato Mercurio"><${NumInput} value=${p.premio_polizza} onInput=${set('premio_polizza')} suffix="€" /></${Field}>
        <${Field} label="Polizza pagata?"><${YesNo} value=${p.polizza_pagata} onInput=${set('polizza_pagata')} /></${Field}>
      </div>
    </section>`}

    <section class="form-section">
      <h3>Provvigioni</h3>
      <div class="form-grid">
        ${nlt ? html`
          <${Field} label="Provvigioni totali come"><${Segmented} value=${percNlt ? 'perc' : 'importo'} onInput=${(v) => setPercNlt(v === 'perc')} options=${[['importo', 'Importo'], ['perc', '% del valore']]} /></${Field}>
          ${percNlt
            ? html`<${Field} label="% sul valore del veicolo" hint=${n(p.valore_bene) ? `Provvigioni totali ${eur(calc.uninet)}` : 'Inserisci il valore bene nella sezione sopra'}><${PctInput} value=${p.perc_provvigione} onInput=${set('perc_provvigione')} /></${Field}>`
            : html`<${Field} label="Provvigioni totali"><${NumInput} value=${p.provvigione_lorda} onInput=${set('provvigione_lorda')} suffix="€" /></${Field}>`}
          <${Field} label="Quota segnalatore" hint=${calc.uninet ? `Il 10% sarebbe ${eur(calc.uninet * 0.1)}` : null}><${NumInput} value=${p.quota_segnalatore} onInput=${set('quota_segnalatore')} suffix="€" /></${Field}>`
        : html`
          <${Field} label="% provvigione"><${PctInput} value=${p.perc_provvigione} onInput=${set('perc_provvigione')} /></${Field}>
          <${Field} label="La % è a livello" hint=${p.livello_provvigione === 'mercurio' ? 'Mercurio (IFIS): 1.000 → tu 700' : 'Uninet: 1.000 → Mercurio 700 → tu 490'}><${Segmented} value=${p.livello_provvigione || 'uninet'} onInput=${set('livello_provvigione')} options=${[['uninet', 'Uninet'], ['mercurio', 'Mercurio']]} /></${Field}>
          ${p.livello_provvigione !== 'mercurio' && html`<${Field} label="Quota Mercurio" hint="Su Uninet"><${PctInput} value=${p.quota_mercurio} onInput=${set('quota_mercurio')} /></${Field}>`}`}
        <${Field} label="Quota agente" hint="Su Mercurio"><${PctInput} value=${p.quota_agente} onInput=${set('quota_agente')} /></${Field}>
        <${Field} label="Provvigione pagata?"><${YesNo} value=${p.provv_pagata} onInput=${set('provv_pagata')} /></${Field}>
      </div>

      <div class="extra-list">
        <div class="extra-head"><strong>Compensi extra</strong><small class="muted">Sabatini e Iperammortamento passano da Uninet (1.000 → 490), gli importi a livello Mercurio vanno al 70% (1.000 → 700)</small>
          <button class="btn sm" onClick=${() => setEx([...ex, { tipo: 'Mandato', importo: null, livello: 'uninet' }])}><${Icon} name="plus" />Aggiungi</button></div>
        ${ex.map((e, i) => {
          const upd = (k) => (v) => setEx(ex.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
          return html`<div class="extra-row" key=${i}>
            <input class="input" list="extra-tipi" value=${e.tipo} onInput=${(ev) => upd('tipo')(ev.target.value)} aria-label="Tipo compenso" />
            <${NumInput} value=${e.importo} onInput=${upd('importo')} suffix="€" aria-label="Importo" />
            <${Segmented} value=${e.livello} onInput=${upd('livello')} options=${[['uninet', 'Uninet'], ['mercurio', 'Mercurio']]} />
            <span class="tab r">${eur(calc.extra[i]?.agente)}</span>
            <button class="icon-btn" onClick=${() => setEx(ex.filter((_, j) => j !== i))} aria-label="Rimuovi"><${Icon} name="trash" /></button>
          </div>`;
        })}
        <datalist id="extra-tipi">${EXTRA_TIPI.map((t) => html`<option value=${t} />`)}</datalist>
      </div>

      <div class="calc-box">
        <table class="table compact">
          <thead><tr><th></th>${!nlt && html`<th class="r">Uninet</th>`}<th class="r">Mercurio</th><th class="r">Agente</th></tr></thead>
          <tbody>
            <tr><td>Provvigione</td>${!nlt && html`<td class="r tab">${eur(calc.uninet)}</td>`}<td class="r tab">${eur(calc.mercurio)}</td><td class="r tab">${eur(calc.provvAgente)}</td></tr>
            ${!nlt && html`<tr><td>Polizza</td><td></td><td class="r tab">${eur(p.polizza || 0)}</td><td class="r tab">${eur(calc.polizzaAgente)}</td></tr>
            <tr><td>Premio polizza</td><td></td><td class="r tab">${eur(p.premio_polizza || 0)}</td><td class="r tab">${eur(calc.premioAgente)}</td></tr>`}
            ${calc.extra.map((e) => html`<tr><td>${e.tipo}</td>${!nlt && html`<td class="r tab">${e.livello === 'uninet' ? eur(e.importo) : ''}</td>`}<td class="r tab">${eur(e.mercurio)}</td><td class="r tab">${eur(e.agente)}</td></tr>`)}
          </tbody>
          <tfoot><tr><td>Totale</td>${!nlt && html`<td></td>`}<td class="r tab">${eur(calc.totaleMercurio)}<small class="muted block">netto ${eur(calc.nettoMercurio)}</small></td><td class="r tab total">${eur(calc.totaleAgente)}</td></tr></tfoot>
        </table>
      </div>
    </section>

    <section class="form-section">
      <h3>Referente e note</h3>
      <div class="form-grid">
        <${Field} label="Referente"><${TextInput} value=${p.referente_nome} onInput=${set('referente_nome')} /></${Field}>
        <${Field} label="Telefono"><${TextInput} value=${p.referente_telefono} onInput=${set('referente_telefono')} type="tel" /></${Field}>
        ${cliente && html`<${Field} label="Scheda cliente"><a class="btn" href=${`#/clienti/${cliente.id}`}><${Icon} name="users" />Apri ${cliente.ragione_sociale}</a></${Field}>`}
        <${Field} label="Note" span="full"><${TextArea} value=${p.note} onInput=${set('note')} /></${Field}>
      </div>
    </section>
  </${Drawer}>`;
}

/** Offerta della pratica: offerte del fornitore collegate e file (PDF) dell'offerta, separati dai documenti del cliente. */
function OffertaPratica({ pratica }) {
  const data = useData();
  const d = derived();
  const [offerta, setOfferta] = useState(null);
  const collegate = data.offerte.filter((o) => o.pratica_id === pratica.id);
  const libere = data.offerte.filter((o) => o.cliente_id === pratica.cliente_id && !o.pratica_id);
  const collega = (id) => id && saveRecord('offerte', { id: Number(id), pratica_id: pratica.id, stato: 'accettata' }, 'Offerta collegata alla pratica');
  const nuova = () => setOfferta({
    cliente_id: pratica.cliente_id, pratica_id: pratica.id, stato: 'accettata', bene: pratica.tipologia_bene, importo: pratica.valore_bene,
    fornitore_id: data.fornitori.find((f) => chiaveFornitore(f.ragione_sociale) === chiaveFornitore(pratica.fornitore))?.id,
  });
  return html`<section class="form-section">
    <div class="section-head"><h3>Offerta</h3><div class="actions">
      ${libere.length > 0 && html`<${Select} value="" onInput=${collega} class="input narrow" placeholder="Collega un'offerta del cliente…" aria-label="Collega un'offerta del cliente"
        options=${libere.map((o) => [o.id, `${d.fornitoriById.get(o.fornitore_id)?.ragione_sociale ?? 'Offerta'} · ${fdate(o.data)}${o.importo ? ` · ${eur(o.importo, false)}` : ''}`])} />`}
      <button class="btn sm" onClick=${nuova}><${Icon} name="plus" />Registra offerta</button></div></div>
    ${collegate.length > 0 && html`<${TabellaOfferte} offerte=${collegate} onOpen=${setOfferta} senza="cliente" />`}
    <${Allegati} clienteId=${pratica.cliente_id} praticaId=${pratica.id} testo="Trascina qui il PDF dell'offerta o clicca per sceglierlo"
      hint="Offerta del fornitore, preventivo, condizioni… restano separati dai documenti del cliente" />
    ${offerta && html`<${OffertaForm} offerta=${offerta} onClose=${() => setOfferta(null)} />`}
  </section>`;
}

/** Barra di avanzamento del contratto con le tappe dei promemoria. */
export function AvanzamentoContratto({ c, compatto }) {
  const pos = (data) => Math.min(100, Math.max(0, ((Date.parse(data) - Date.parse(c.inizio)) / (Date.parse(c.fine) - Date.parse(c.inizio))) * 100));
  const inScadenza = c.tappa && ['scadenza', 'scaduto'].includes(c.tappa.key);
  return html`<div class="contratto">
    ${!compatto && html`<div class="contratto-dates"><strong>Contratto al ${Math.round(c.perc * 100)}%${inScadenza ? ` · ${c.tappa.titolo.toLowerCase().replace('contratto ', '')}` : ''}</strong><span>${c.prossima ? `Prossimo promemoria: ${c.prossima.titolo.toLowerCase()} il ${fdate(c.prossima.data)}` : ''}</span></div>`}
    <div class=${`contratto-bar ${inScadenza ? 'late' : ''}`} role="progressbar" aria-valuenow=${Math.round(c.perc * 100)} aria-valuemin="0" aria-valuemax="100" aria-label="Avanzamento del contratto">
      <span style=${`width:${c.perc * 100}%`}></span>
      ${c.tappe.filter((t) => t.key !== 'scaduto').map((t) => html`<i style=${`left:calc(${pos(t.data)}% - 1px)`} title=${`${t.titolo}: ${fdate(t.data)}`}></i>`)}
    </div>
    <div class="contratto-dates">${compatto ? html`<span>${fdate(c.inizio)}</span><span>scade ${fdate(c.fine)}</span>` : html`<span>Firmato il ${fdate(c.inizio)}</span><span>Scade il ${fdate(c.fine)}</span>`}</div>
  </div>`;
}
