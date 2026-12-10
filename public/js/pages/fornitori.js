import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, Badge, Drawer, Modal, Field, TextInput, TextArea, DateInput, NumInput, Select, Combo, MultiInput, Empty, toast, eur, fdate, norm, today, praticaKind } from '../ui.js';
import { useData, derived, saveRecord, deleteRecord, savePratica, go, back } from '../store.js';
import { STATI_PRATICA, STATI_OFFERTA, OFFERTA_KIND, CATEGORIE_BENE, chiaveFornitore, offertaAperta, isKO } from '../calc.js';

const lista = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const telLink = (t) => `tel:${t.replace(/[^\d+]/g, '')}`;
const SENZA_NOME = new Set(['', 'nd', 'n d']);
const ultima = (offerte) => offerte.reduce((m, o) => (o.data > m ? o.data : m), '') || null;

/** Righe della lista: le schede fornitore, più i fornitori scritti nelle pratiche che non hanno ancora una scheda. */
function useRighe() {
  const data = useData();
  const d = derived();
  return useMemo(() => {
    const righe = data.fornitori.map((f) => ({ key: `f${f.id}`, f, nome: f.ragione_sociale, k: chiaveFornitore(f.ragione_sociale) }));
    const noti = new Set(righe.map((r) => r.k));
    for (const [k, ps] of d.praticheByFornitore) {
      if (!noti.has(k) && !SENZA_NOME.has(k)) righe.push({ key: `p${k}`, f: null, nome: String(ps[0].fornitore).trim().toUpperCase(), k });
    }
    return righe.map((r) => {
      const pratiche = d.praticheByFornitore.get(r.k) || [];
      const offerte = r.f ? d.offerteByFornitore.get(r.f.id) || [] : [];
      return {
        ...r, pratiche, offerte,
        aperte: offerte.filter(offertaAperta).length,
        valore: pratiche.filter((p) => !isKO(p)).reduce((s, p) => s + (p.valore_bene || 0), 0),
        ultima: ultima(offerte),
      };
    });
  }, [data.fornitori, data.offerte, data.pratiche]);
}

const SORTS = {
  nome: (r) => norm(r.nome),
  offerte: (r) => r.offerte.length,
  pratiche: (r) => r.pratiche.length,
  valore: (r) => r.valore,
  ultima: (r) => r.ultima || '',
};

export function Fornitori({ parts, query }) {
  const data = useData();
  const d = derived();
  const vista = query.get('vista') === 'offerte' ? 'offerte' : 'fornitori';
  const righe = useRighe();
  const [f, setF] = useState({ q: '', categoria: '', stato: '' });
  const [sort, setSort] = useState({ key: 'valore', dir: -1 });
  const [offerta, setOfferta] = useState(null);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v ?? '' }));
  const categorie = useMemo(() => [...new Set(data.fornitori.map((x) => x.categoria).filter(Boolean))].sort(), [data.fornitori]);

  const rows = useMemo(() => {
    const nq = norm(f.q);
    return righe
      .filter((r) => (!f.categoria || r.f?.categoria === f.categoria) &&
        (!nq || norm(`${r.nome} ${r.f?.referente} ${r.f?.telefono} ${r.f?.email} ${r.f?.categoria} ${r.f?.note}`).includes(nq)))
      .sort((a, b) => {
        const x = SORTS[sort.key](a), y = SORTS[sort.key](b);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir || norm(a.nome).localeCompare(norm(b.nome));
      });
  }, [righe, f, sort]);

  const offerte = useMemo(() => {
    const nq = norm(f.q);
    return data.offerte
      .filter((o) => (!f.stato || (f.stato === 'aperte' ? offertaAperta(o) : o.stato === f.stato)) &&
        (!nq || norm(`${d.fornitoriById.get(o.fornitore_id)?.ragione_sociale} ${d.clientiById.get(o.cliente_id)?.ragione_sociale} ${o.bene} ${o.note}`).includes(nq)))
      .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
  }, [data.offerte, f]);
  const contaOfferte = (k) => data.offerte.filter((o) => (k === 'aperte' ? offertaAperta(o) : o.stato === k)).length;

  const Th = ({ k, children, r }) => html`<th class=${r ? 'r' : ''}><button class="th-sort" onClick=${() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : k === 'nome' ? 1 : -1 }))}>${children}${sort.key === k && html`<span aria-hidden="true">${sort.dir > 0 ? ' ↑' : ' ↓'}</span>`}</button></th>`;
  const editing = parts[1] === 'nuovo' ? { nuovo: true } : parts[1] ? data.fornitori.find((x) => x.id === Number(parts[1])) : null;
  const apri = (r) => go(r.f ? `/fornitori/${r.f.id}` : `/fornitori/nuovo?nome=${encodeURIComponent(r.nome)}`);
  const aperteTot = contaOfferte('aperte');

  return html`<div class="page">
    <${PageHead} icon="truck" crumb="Fornitori" title="Fornitori" sub=${[data.fornitori.length === 1 ? '1 scheda fornitore' : `${data.fornitori.length} schede fornitore`, data.offerte.length === 1 ? '1 offerta ricevuta' : `${data.offerte.length} offerte ricevute`, aperteTot ? `${aperteTot} da chiudere` : ''].filter(Boolean).join(' · ')}
      actions=${html`<button class="btn" onClick=${() => setOfferta({})}><${Icon} name="plus" />Nuova offerta</button><a class="btn primary" href="#/fornitori/nuovo"><${Icon} name="plus" />Nuovo fornitore</a>`} />
    <div class="chips">
      <a class=${`chip ${vista === 'fornitori' ? 'on' : ''}`} href="#/fornitori">Fornitori<span>${righe.length}</span></a>
      <a class=${`chip ${vista === 'offerte' ? 'on' : ''}`} href="#/fornitori?vista=offerte">Offerte<span>${data.offerte.length}</span></a>
      ${vista === 'offerte' && html`<span class="chip-sep"></span>
        <button class=${`chip ${!f.stato ? 'on' : ''}`} onClick=${() => set('stato')('')}>Tutte</button>
        <button class=${`chip ${f.stato === 'aperte' ? 'on' : ''}`} onClick=${() => set('stato')('aperte')}>Da chiudere<span>${aperteTot}</span></button>
        ${Object.entries(STATI_OFFERTA).map(([k, l]) => html`<button class=${`chip ${f.stato === k ? 'on' : ''}`} onClick=${() => set('stato')(f.stato === k ? '' : k)}>${l}<span>${contaOfferte(k)}</span></button>`)}`}
    </div>
    <div class="filters">
      <div class="search-box"><${Icon} name="search" /><input placeholder=${vista === 'offerte' ? 'Cerca fornitore, cliente, bene, note…' : 'Cerca fornitore, referente, telefono…'} value=${f.q} onInput=${(e) => set('q')(e.target.value)} /></div>
      ${vista === 'fornitori' && html`<${Select} value=${f.categoria} onInput=${set('categoria')} placeholder="Tutte le categorie" options=${categorie.map((c) => [c, c])} />`}
    </div>

    ${vista === 'fornitori' ? html`<div class="card table-card">
      ${rows.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><${Th} k="nome">Fornitore</${Th}><th>Contatto</th><${Th} k="offerte" r>Offerte</${Th}><${Th} k="pratiche" r>Pratiche</${Th}><${Th} k="valore" r>Valore beni</${Th}><${Th} k="ultima">Ultima offerta</${Th}></tr></thead>
        <tbody>${rows.map((r) => html`<tr key=${r.key} tabindex="0" onClick=${() => apri(r)} onKeyDown=${(e) => e.key === 'Enter' && apri(r)}>
          <td><div class="cell-main"><div class="avatar sm">${r.nome.slice(0, 1)}</div><div><strong>${r.nome}</strong><small class="muted">${r.f ? r.f.categoria || '—' : 'Dalle pratiche · scheda da completare'}</small></div></div></td>
          <td class="contact"><span class="clip-line">${r.f?.referente || '—'}</span><small class="muted clip-line">${lista(r.f?.telefono)[0] ?? ''}</small></td>
          <td class="r">${r.offerte.length ? html`${r.aperte > 0 && html`<${Badge} kind="warn">${r.aperte} da chiudere</${Badge}> `}${r.offerte.length}` : html`<span class="muted">—</span>`}</td>
          <td class="r">${r.pratiche.length || html`<span class="muted">—</span>`}</td>
          <td class="r tab">${r.valore ? eur(r.valore, false) : html`<span class="muted">—</span>`}</td>
          <td>${fdate(r.ultima)}</td>
        </tr>`)}</tbody>
      </table></div>` : html`<${Empty} icon="truck" title="Nessun fornitore">Aggiungi un fornitore o registra la prima offerta ricevuta.</${Empty}>`}
    </div>`
    : html`<div class="card table-card">
      ${offerte.length ? html`<${TabellaOfferte} offerte=${offerte} onOpen=${setOfferta} />`
      : html`<${Empty} icon="file" title="Nessuna offerta">${data.offerte.length ? 'Modifica i filtri.' : 'Quando un fornitore ti manda un\'offerta, registrala con "Nuova offerta".'}</${Empty}>`}
    </div>`}

    ${editing && html`<${FornitoreForm} key=${parts[1]} fornitore=${editing.nuovo ? null : editing} nome=${query.get('nome')} onOfferta=${setOfferta} onClose=${() => back(vista === 'offerte' ? '/fornitori?vista=offerte' : '/fornitori')} />`}
    ${offerta && html`<${OffertaForm} offerta=${offerta} onClose=${() => setOfferta(null)} />`}
  </div>`;
}

/** Tabella delle offerte (pagina Offerte, scheda fornitore, scheda cliente). */
export function TabellaOfferte({ offerte, onOpen, senza = '' }) {
  const d = derived();
  return html`<div class="table-scroll"><table class="table hover compact">
    <thead><tr><th>Data</th>${senza !== 'fornitore' && html`<th>Fornitore</th>`}${senza !== 'cliente' && html`<th>Cliente</th>`}<th>Bene</th><th class="r">Importo</th><th>Stato</th></tr></thead>
    <tbody>${offerte.map((o) => html`<tr key=${o.id} tabindex="0" onClick=${() => onOpen(o)} onKeyDown=${(e) => e.key === 'Enter' && onOpen(o)}>
      <td>${fdate(o.data)}</td>
      ${senza !== 'fornitore' && html`<td><strong>${d.fornitoriById.get(o.fornitore_id)?.ragione_sociale ?? '—'}</strong></td>`}
      ${senza !== 'cliente' && html`<td>${d.clientiById.get(o.cliente_id)?.ragione_sociale ?? html`<span class="muted">Da assegnare</span>`}</td>`}
      <td class="clip" title=${o.bene ?? ''}>${o.bene || '—'}</td>
      <td class="r tab">${eur(o.importo, false)}</td>
      <td><${Badge} kind=${OFFERTA_KIND[o.stato]}>${STATI_OFFERTA[o.stato]}</${Badge}></td>
    </tr>`)}</tbody>
  </table></div>`;
}

function FornitoreForm({ fornitore, nome, onClose, onOfferta }) {
  const data = useData();
  const d = derived();
  const [f, setF] = useState(() => (fornitore ? { ...fornitore } : { ragione_sociale: nome || '' }));
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const pratiche = d.praticheByFornitore.get(chiaveFornitore(f.ragione_sociale)) || [];
  const offerte = fornitore ? [...(d.offerteByFornitore.get(fornitore.id) || [])].sort((a, b) => b.data.localeCompare(a.data)) : [];
  const valore = pratiche.filter((p) => !isKO(p)).reduce((s, p) => s + (p.valore_bene || 0), 0);
  const categorie = [...new Set([...CATEGORIE_BENE.filter((c) => !['Noleggio (NLT)', 'Finanziamenti', 'Altro'].includes(c)), ...data.fornitori.map((x) => x.categoria).filter(Boolean)])];

  const save = async () => {
    const ragione = f.ragione_sociale?.trim();
    if (!ragione) return alert('Inserisci il nome del fornitore.');
    // Le pratiche indicano il fornitore per nome: se cambia il nome, le aggiorno per non perdere il collegamento.
    const vecchie = fornitore ? d.praticheByFornitore.get(chiaveFornitore(fornitore.ragione_sociale)) || [] : [];
    const rinomina = fornitore && chiaveFornitore(fornitore.ragione_sociale) !== chiaveFornitore(ragione) && vecchie.length
      && confirm(`Aggiornare il nome del fornitore anche nelle ${vecchie.length} pratiche collegate?`);
    await saveRecord('fornitori', { ...f, ragione_sociale: ragione }, 'Fornitore salvato');
    if (rinomina) {
      for (const p of vecchie) await savePratica({ id: p.id, fornitore: ragione }, undefined, null);
      toast(`Fornitore aggiornato in ${vecchie.length} pratiche`);
    }
    onClose();
  };
  const remove = async () => {
    if (!confirm(`Eliminare la scheda di ${fornitore.ragione_sociale}${offerte.length ? ` e le sue ${offerte.length} offerte` : ''}? Le pratiche restano.`)) return;
    await deleteRecord('fornitori', fornitore.id, 'Fornitore eliminato');
    onClose();
  };

  return html`<${Drawer} wide title=${fornitore ? fornitore.ragione_sociale : 'Nuovo fornitore'} subtitle=${fornitore ? [f.categoria, `${offerte.length} offerte`, `${pratiche.length} pratiche`].filter(Boolean).join(' · ') : null} onClose=${onClose}
    footer=${html`${fornitore && html`<button class="btn danger ghost" onClick=${remove}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span>
      <button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}><${Icon} name="check" />Salva</button>`}>
    ${fornitore && html`<div class="quick">
      ${lista(fornitore.telefono).slice(0, 3).map((t) => html`<a class="btn" href=${telLink(t)}><${Icon} name="phone" />${t}</a>`)}
      ${lista(fornitore.email)[0] && html`<a class="btn" href=${`mailto:${lista(fornitore.email)[0]}`}><${Icon} name="mail" />Email</a>`}
      <button class="btn" onClick=${() => onOfferta({ fornitore_id: fornitore.id })}><${Icon} name="plus" />Nuova offerta</button>
    </div>`}
    ${!fornitore && pratiche.length > 0 && html`<div class="notice"><${Icon} name="file" /><span>Questo fornitore compare già in ${pratiche.length} pratiche: salvando la scheda restano collegate.</span></div>`}
    <section class="form-section">
      <h3>Anagrafica</h3>
      <div class="form-grid">
        <${Field} label="Nome fornitore *" span="2" hint="Le pratiche si collegano alla scheda con lo stesso nome nel campo Fornitore"><${TextInput} value=${f.ragione_sociale} onInput=${set('ragione_sociale')} /></${Field}>
        <${Field} label="Categoria" hint="Cosa vende"><input class="input" list="categorie-fornitori" value=${f.categoria ?? ''} onInput=${(e) => set('categoria')(e.target.value)} /><datalist id="categorie-fornitori">${categorie.map((c) => html`<option value=${c} />`)}</datalist></${Field}>
        <${Field} label="Referente"><${TextInput} value=${f.referente} onInput=${set('referente')} /></${Field}>
        <div class="field"><span class="field-label">Telefoni</span><${MultiInput} type="tel" value=${f.telefono} onInput=${set('telefono')} placeholder="Es. 0422 123456" addLabel="Aggiungi numero" /></div>
        <div class="field"><span class="field-label">Email</span><${MultiInput} type="email" value=${f.email} onInput=${set('email')} placeholder="vendite@fornitore.it" addLabel="Aggiungi email" /></div>
        <${Field} label="Provincia" hint="Sigla, es. TV"><${TextInput} value=${f.provincia} onInput=${(v) => set('provincia')(v.toUpperCase())} maxLength="6" /></${Field}>
        <${Field} label="Note" span="full"><${TextArea} value=${f.note} onInput=${set('note')} /></${Field}>
      </div>
    </section>
    ${fornitore && html`<section class="form-section">
      <div class="section-head"><h3>Offerte (${offerte.length})</h3><button class="btn sm" onClick=${() => onOfferta({ fornitore_id: fornitore.id })}><${Icon} name="plus" />Nuova offerta</button></div>
      ${offerte.length ? html`<${TabellaOfferte} offerte=${offerte} onOpen=${onOfferta} senza="fornitore" />` : html`<p class="muted">Nessuna offerta registrata.</p>`}
    </section>`}
    <section class="form-section">
      <h3>Pratiche (${pratiche.length})${valore > 0 && html` <span class="muted h3-note">· beni per ${eur(valore, false)}, escluse perse e bocciate</span>`}</h3>
      ${pratiche.length ? html`<div class="list">${pratiche.map((p) => html`<a class="list-row" href=${`#/pratiche/${p.id}`}>
        <${Icon} name="file" class="muted" /><span><strong>${d.clientiById.get(p.cliente_id)?.ragione_sociale ?? '—'}</strong> <small class="muted">${[p.tipologia_bene, p.banca, p.anno].filter(Boolean).join(' · ')}</small></span>
        <${Badge} kind=${praticaKind(p.stato)}>${STATI_PRATICA[p.stato]}</${Badge}><span class="tab">${eur(p.valore_bene, false)}</span></a>`)}</div>`
      : html`<p class="muted">Nessuna pratica con questo fornitore.</p>`}
    </section>
  </${Drawer}>`;
}

/** Offerta ricevuta da un fornitore: il cliente si può aggiungere anche dopo. */
export function OffertaForm({ offerta, onClose }) {
  const data = useData();
  const d = derived();
  const [o, setO] = useState(() => (offerta.id ? { ...offerta } : { data: today(), stato: 'ricevuta', ...offerta }));
  const set = (k) => (v) => setO((x) => ({ ...x, [k]: v }));
  const creaFornitore = async (nome) => set('fornitore_id')((await saveRecord('fornitori', { ragione_sociale: nome.trim().toUpperCase() }, 'Fornitore creato')).id);
  const creaCliente = async (nome) => set('cliente_id')((await saveRecord('clienti', { ragione_sociale: nome.trim().toUpperCase(), stato: 'in_trattativa' }, 'Cliente creato')).id);
  const valida = () => {
    if (!o.fornitore_id) { alert('Scegli il fornitore (o scrivine il nome e premi Invio per crearlo).'); return false; }
    if (!o.data) { alert('Inserisci la data dell\'offerta.'); return false; }
    return true;
  };
  const pratica = o.pratica_id ? data.pratiche.find((p) => p.id === o.pratica_id) : null;
  const save = async () => {
    if (!valida()) return;
    // Un'offerta spostata su un altro cliente non può restare sulla pratica del cliente precedente.
    await saveRecord('offerte', pratica && pratica.cliente_id !== o.cliente_id ? { ...o, pratica_id: null } : o, 'Offerta salvata');
    onClose();
  };
  const creaPratica = async () => {
    if (!valida()) return;
    const saved = await saveRecord('offerte', o, null);
    onClose();
    go(`/pratiche/nuova?offerta=${saved.id}${saved.cliente_id ? `&cliente=${saved.cliente_id}` : ''}`);
  };
  const remove = async () => {
    if (!confirm('Eliminare questa offerta?')) return;
    await deleteRecord('offerte', o.id, 'Offerta eliminata');
    onClose();
  };
  return html`<${Modal} title=${o.id ? 'Offerta' : 'Nuova offerta'} onClose=${onClose}
    footer=${html`${o.id && html`<button class="btn danger ghost" onClick=${remove}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span>
      ${o.stato !== 'accettata' && !o.pratica_id && html`<button class="btn" onClick=${creaPratica} title="Apre una nuova pratica con cliente, fornitore, bene e importo dell'offerta"><${Icon} name="file" />Crea pratica</button>`}
      <button class="btn primary" onClick=${save}><${Icon} name="check" />Salva</button>`}>
    <div class="form-grid two">
      <${Field} label="Fornitore *"><${Combo} value=${o.fornitore_id} items=${d.fornitoriItems} onInput=${set('fornitore_id')} onCreate=${creaFornitore} placeholder="Cerca o crea fornitore…" /></${Field}>
      <${Field} label="Data offerta *"><${DateInput} value=${o.data} onInput=${set('data')} /></${Field}>
      <${Field} label="Bene" hint="Es. piattaforma aerea 16 m"><${TextInput} value=${o.bene} onInput=${set('bene')} /></${Field}>
      <${Field} label="Importo"><${NumInput} value=${o.importo} onInput=${set('importo')} suffix="€" /></${Field}>
      <${Field} label="Cliente" hint="Puoi aggiungerlo anche dopo"><${Combo} value=${o.cliente_id} items=${d.clientiItems} onInput=${set('cliente_id')} onCreate=${creaCliente} placeholder="Cerca o crea cliente…" /></${Field}>
      <${Field} label="Stato"><${Select} value=${o.stato} onInput=${(v) => set('stato')(v || 'ricevuta')} placeholder=${false} options=${Object.entries(STATI_OFFERTA)} /></${Field}>
      <${Field} label="Note" span="full"><${TextArea} value=${o.note} onInput=${set('note')} /></${Field}>
      ${pratica && html`<div class="field span-full"><span class="field-label">Pratica</span><span><a href=${`#/pratiche/${pratica.id}`} onClick=${onClose}>${pratica.tipologia_bene || 'Pratica'}${pratica.numero ? ` n. ${pratica.numero}` : ''}</a> · <button type="button" class="link" onClick=${() => set('pratica_id')(null)}>scollega</button></span></div>`}
    </div>
  </${Modal}>`;
}
