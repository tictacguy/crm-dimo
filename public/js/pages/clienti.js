import { html, useState, useMemo, useEffect } from '/vendor/preact.js';
import { Icon, PageHead, Badge, Drawer, Field, TextInput, TextArea, DateInput, Select, YesNo, MultiInput, Empty, eur, fdate, norm, today, addDays, ago, fsize, clienteKind, praticaKind } from '../ui.js';
import { useData, derived, saveRecord, deleteRecord, go, back, api, uploadAllegati, deleteAllegato, logEvento } from '../store.js';
import { STATI_CLIENTE, STATI_PRATICA, FORME_GIURIDICHE, formaDaNome, calcPratica, daRichiamare, GIORNI_RICHIAMO } from '../calc.js';
import { TabellaOfferte, OffertaForm } from './fornitori.js';
import { DocumentiCliente } from './documenti.js';

const PAGE = 100;
const CHIUSI = ['non_interessato', 'chiuso_perso'];
const MODIFICA = [['oggi', 'Modificati oggi'], ['7', 'Modificati negli ultimi 7 giorni'], ['30', 'Modificati negli ultimi 30 giorni'], ['old30', 'Fermi da oltre 30 giorni'], ['old90', 'Fermi da oltre 90 giorni'], ['mai', 'Mai modificati']];
const SORTS = {
  nome: (c) => norm(c.ragione_sociale),
  follow: (c) => c.follow_up || '9999',
  modifica: (c) => c.ultimo_aggiornamento || '',
  contatto: (c) => c.data_primo_contatto || '',
  richiamo: (c, oggi) => daRichiamare(c, oggi) || '',
};

function filtroModifica(f, d, oggi) {
  if (!f) return true;
  if (f === 'mai') return !d;
  if (!d) return f.startsWith('old');
  if (f === 'oggi') return d >= oggi;
  if (f === '7' || f === '30') return d >= addDays(oggi, -Number(f));
  return d < addDays(oggi, -Number(f.slice(3)));
}

const telLink = (t) => `tel:${t.replace(/[^\d+]/g, '')}`;
const lista = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);

export function Clienti({ parts, query }) {
  const data = useData();
  const d = derived();
  const oggi = today();
  const [f, setF] = useState(() => ({ q: '', stato: '', settore: '', provincia: '', follow: query?.get('richiamo') ? 'richiamare' : '', modifica: '' }));
  const [sort, setSort] = useState({ key: '', dir: 1 });
  const [limit, setLimit] = useState(PAGE);
  const set = (k) => (v) => { setF((o) => ({ ...o, [k]: v ?? '' })); setLimit(PAGE); };

  const settori = useMemo(() => [...new Set(data.clienti.map((c) => c.settore).filter(Boolean))].sort(), [data.clienti]);
  const province = useMemo(() => [...new Set(data.clienti.map((c) => c.provincia).filter(Boolean))].sort(), [data.clienti]);
  const counts = useMemo(() => data.clienti.reduce((m, c) => ({ ...m, [c.stato || 'nd']: (m[c.stato || 'nd'] || 0) + 1 }), {}), [data.clienti]);
  const nAllegati = useMemo(() => data.allegati.reduce((m, a) => m.set(a.cliente_id, (m.get(a.cliente_id) || 0) + 1), new Map()), [data.allegati]);

  const rows = useMemo(() => {
    const nq = norm(f.q);
    const week = addDays(oggi, 7);
    const follow = (c) => {
      if (!f.follow) return true;
      if (f.follow === 'richiamare') return !!daRichiamare(c, oggi);
      if (!c.follow_up) return false;
      if (f.follow === 'scaduti') return c.follow_up < oggi && !CHIUSI.includes(c.stato);
      if (f.follow === 'oggi') return c.follow_up === oggi;
      return c.follow_up >= oggi && c.follow_up <= week;
    };
    const list = data.clienti.filter((c) =>
      (!f.stato || (c.stato || 'nd') === f.stato) &&
      (!f.settore || c.settore === f.settore) &&
      (!f.provincia || c.provincia === f.provincia) &&
      follow(c) &&
      filtroModifica(f.modifica, c.ultimo_aggiornamento, oggi) &&
      (!nq || norm(`${c.ragione_sociale} ${c.referente} ${c.referente_cognome} ${c.partita_iva} ${c.comune} ${c.telefono} ${c.email} ${c.note} ${c.note_extra}`).includes(nq)));
    // Ordinamento di default in base al filtro: da richiamare come in dashboard (i più recenti prima).
    const [key, dir] = sort.key ? [sort.key, sort.dir] : f.follow === 'richiamare' ? ['richiamo', -1] : f.follow ? ['follow', 1] : f.modifica ? ['modifica', -1] : [];
    if (!key) return list;
    return list.sort((a, b) => {
      const x = SORTS[key](a, oggi), y = SORTS[key](b, oggi);
      return (x > y ? 1 : x < y ? -1 : 0) * dir;
    });
  }, [data.clienti, f, sort]);

  const Th = ({ k, children }) => html`<th><button class="th-sort" onClick=${() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : k === 'modifica' ? -1 : 1 }))}>${children}${sort.key === k && html`<span aria-hidden="true">${sort.dir > 0 ? ' ↑' : ' ↓'}</span>`}</button></th>`;
  const editing = parts[1] === 'nuovo' ? {} : parts[1] ? data.clienti.find((c) => c.id === Number(parts[1])) : null;

  return html`<div class="page">
    <${PageHead} icon="users" crumb="Clienti & Lead" title="Clienti & Lead" sub=${`${data.clienti.length} aziende in anagrafica`}
      actions=${html`<a class="btn primary" href="#/clienti/nuovo"><${Icon} name="plus" />Nuovo cliente</a>`} />
    <div class="chips">
      <button class=${`chip ${!f.stato ? 'on' : ''}`} onClick=${() => set('stato')('')}>Tutti<span>${data.clienti.length}</span></button>
      ${Object.entries(STATI_CLIENTE).map(([k, l]) => html`<button class=${`chip ${f.stato === k ? 'on' : ''}`} onClick=${() => set('stato')(f.stato === k ? '' : k)}>${l}<span>${counts[k] || 0}</span></button>`)}
      ${counts.nd ? html`<button class=${`chip ${f.stato === 'nd' ? 'on' : ''}`} onClick=${() => set('stato')('nd')}>Senza stato<span>${counts.nd}</span></button>` : null}
    </div>
    <div class="filters">
      <div class="search-box"><${Icon} name="search" /><input placeholder="Cerca azienda, referente, telefono, note…" value=${f.q} onInput=${(e) => set('q')(e.target.value)} /></div>
      <${Select} value=${f.follow} onInput=${set('follow')} placeholder="Tutti i follow-up" options=${[['richiamare', `Da richiamare (fermi da ${GIORNI_RICHIAMO / 7} settimane)`], ['scaduti', 'Follow-up scaduti'], ['oggi', 'Follow-up oggi'], ['settimana', 'Prossimi 7 giorni']]} />
      <${Select} value=${f.modifica} onInput=${set('modifica')} placeholder="Qualsiasi ultima modifica" options=${MODIFICA} />
      <${Select} value=${f.settore} onInput=${set('settore')} placeholder="Tutti i settori" options=${settori.map((s) => [s, s])} />
      <${Select} value=${f.provincia} onInput=${set('provincia')} placeholder="Tutte le province" options=${province.map((s) => [s, s])} />
    </div>
    <div class="card table-card">
      ${rows.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><${Th} k="nome">Azienda</${Th}><th>Contatto</th><th>Stato</th><${Th} k="follow">Follow-up</${Th}><${Th} k="modifica">Ultima modifica</${Th}><${Th} k="contatto">Primo contatto</${Th}><th class="r">Pratiche</th></tr></thead>
        <tbody>${rows.slice(0, limit).map((c) => {
          const np = d.praticheByCliente.get(c.id)?.length || 0;
          const na = nAllegati.get(c.id) || 0;
          const late = c.follow_up && c.follow_up < oggi && !CHIUSI.includes(c.stato);
          const richiamo = daRichiamare(c, oggi);
          return html`<tr key=${c.id} tabindex="0" onClick=${() => go(`/clienti/${c.id}`)} onKeyDown=${(e) => e.key === 'Enter' && go(`/clienti/${c.id}`)}>
            <td><div class="cell-main"><div class="avatar sm">${c.ragione_sociale.slice(0, 1)}</div><div><strong>${c.ragione_sociale}${na > 0 && html` <span class="clip-count" title=${`${na} allegati`}><${Icon} name="clip" size=${12} />${na}</span>`}</strong><small class="muted">${[c.settore, c.provincia].filter(Boolean).join(' · ') || '—'}</small></div></div></td>
            <td class="contact"><span class="clip-line">${[c.referente, c.referente_cognome].filter(Boolean).join(' ') || '—'}</span><small class="muted clip-line">${lista(c.telefono)[0] ?? ''}${lista(c.telefono).length > 1 ? ` +${lista(c.telefono).length - 1}` : ''}</small></td>
            <td>${c.stato ? html`<${Badge} kind=${clienteKind(c.stato)}>${STATI_CLIENTE[c.stato]}</${Badge}>` : html`<span class="muted">—</span>`}</td>
            <td class=${late ? 'late' : ''} title=${late ? 'Follow-up scaduto: la data è già passata e il cliente non è chiuso' : ''}>${late && html`<${Icon} name="alert" size=${13} /> `}${fdate(c.follow_up)}</td>
            <td title=${fdate(c.ultimo_aggiornamento)}>${richiamo ? html`<span class="pill late" title="Nessun contatto da 3 settimane"><${Icon} name="phone" size=${11} />${ago(c.ultimo_aggiornamento, oggi)}</span>` : html`<span class="muted">${ago(c.ultimo_aggiornamento, oggi)}</span>`}</td>
            <td>${fdate(c.data_primo_contatto)}</td>
            <td class="r">${np || ''}</td>
          </tr>`;
        })}</tbody>
      </table></div>
      ${rows.length > limit && html`<div class="more"><button class="btn" onClick=${() => setLimit(limit + PAGE * 3)}>Mostra altri (${rows.length - limit})</button></div>`}`
      : html`<${Empty} icon="users" title="Nessun cliente trovato">Modifica i filtri o aggiungi un nuovo cliente.</${Empty}>`}
    </div>
    ${editing && html`<${ClienteForm} key=${parts[1]} cliente=${editing.id ? editing : null} onClose=${() => back('/clienti')} />`}
  </div>`;
}

function ClienteForm({ cliente, onClose }) {
  const data = useData();
  const d = derived();
  const oggi = today();
  const [c, setC] = useState(() => cliente ? { ...cliente } : { stato: 'cold_call', data_primo_contatto: today() });
  const [nuova, setNuova] = useState({ data: today(), titolo: '' });
  const set = (k) => (v) => setC((o) => ({ ...o, [k]: v }));
  const pratiche = cliente ? d.praticheByCliente.get(cliente.id) || [] : [];
  const attivita = cliente ? data.attivita.filter((a) => a.cliente_id === cliente.id).sort((a, b) => b.data.localeCompare(a.data)) : [];
  const richiamo = cliente && daRichiamare(cliente, oggi);
  const offerte = cliente ? data.offerte.filter((o) => o.cliente_id === cliente.id) : [];
  const [offerta, setOfferta] = useState(null);

  const save = async () => {
    if (!c.ragione_sociale?.trim()) return alert('Inserisci la ragione sociale.');
    const { ultimo_aggiornamento, ...rec } = c; // gestita dal server
    await saveRecord('clienti', rec, 'Cliente salvato');
    onClose();
  };
  const remove = async () => {
    if (pratiche.length) return alert('Questo cliente ha pratiche collegate: eliminale o spostale prima di eliminare il cliente.');
    if (!confirm(`Eliminare ${cliente.ragione_sociale}? Verranno eliminati anche allegati e storico.`)) return;
    await deleteRecord('clienti', cliente.id, 'Cliente eliminato');
    onClose();
  };
  const addAttivita = async () => {
    if (!nuova.titolo.trim() || !nuova.data) return;
    await saveRecord('attivita', { ...nuova, cliente_id: cliente.id, completata: 0 }, 'Attività aggiunta');
    setNuova({ data: today(), titolo: '' });
  };

  return html`<${Drawer} wide title=${cliente ? cliente.ragione_sociale : 'Nuovo cliente'} subtitle=${cliente ? [c.settore, c.provincia, cliente.ultimo_aggiornamento && `modificato ${ago(cliente.ultimo_aggiornamento, oggi)}`].filter(Boolean).join(' · ') : null} onClose=${onClose}
    footer=${html`${cliente && html`<button class="btn danger ghost" onClick=${remove}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span>
      <button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}><${Icon} name="check" />Salva</button>`}>
    ${cliente && html`<div class="quick">
      ${lista(cliente.telefono).slice(0, 3).map((t) => html`<a class="btn" href=${telLink(t)}><${Icon} name="phone" />${t}</a>`)}
      ${lista(cliente.email)[0] && html`<a class="btn" href=${`mailto:${lista(cliente.email)[0]}`}><${Icon} name="mail" />Email</a>`}
      <button class="btn" onClick=${() => logEvento(cliente.id, 'chiamata')}><${Icon} name="check" />Ho chiamato</button>
      <a class="btn" href=${`#/pratiche/nuova?cliente=${cliente.id}`}><${Icon} name="plus" />Nuova pratica</a>
    </div>`}
    ${richiamo && html`<div class="notice warn"><${Icon} name="phone" /><span><strong>Da richiamare</strong> · nessun contatto né follow-up dal ${fdate(addDays(richiamo, -GIORNI_RICHIAMO))}. Registra la chiamata o fissa un nuovo follow-up.</span></div>`}
    <section class="form-section">
      <h3>Anagrafica</h3>
      <div class="form-grid">
        <${Field} label="Ragione sociale *" span="2"><${TextInput} value=${c.ragione_sociale} onInput=${set('ragione_sociale')} /></${Field}>
        <${Field} label="Stato"><${Select} value=${c.stato} onInput=${set('stato')} options=${Object.entries(STATI_CLIENTE)} /></${Field}>
        <div class="field"><span class="field-label">Tipologia società</span><${Select} value=${c.forma_giuridica} onInput=${set('forma_giuridica')} options=${Object.entries(FORME_GIURIDICHE)} aria-label="Tipologia società" />
          ${!c.forma_giuridica && formaDaNome(c.ragione_sociale) && html`<small class="muted">Dal nome sembra ${FORME_GIURIDICHE[formaDaNome(c.ragione_sociale)]} · <button type="button" class="link" onClick=${() => set('forma_giuridica')(formaDaNome(c.ragione_sociale))}>usa</button></small>`}</div>
        <${Field} label="Settore"><input class="input" list="settori" value=${c.settore ?? ''} onInput=${(e) => set('settore')(e.target.value)} /><datalist id="settori">${[...new Set(data.clienti.map((x) => x.settore).filter(Boolean))].map((s) => html`<option value=${s} />`)}</datalist></${Field}>
        <${Field} label="Nome referente"><${TextInput} value=${c.referente} onInput=${set('referente')} /></${Field}>
        <${Field} label="Cognome referente"><${TextInput} value=${c.referente_cognome} onInput=${set('referente_cognome')} /></${Field}>
        <div class="field"><span class="field-label">Telefoni</span><${MultiInput} type="tel" value=${c.telefono} onInput=${set('telefono')} placeholder="Es. 333 1234567" addLabel="Aggiungi numero" /></div>
        <div class="field"><span class="field-label">Email</span><${MultiInput} type="email" value=${c.email} onInput=${set('email')} placeholder="nome@azienda.it" addLabel="Aggiungi email" /></div>
        <${Field} label="Mail mandata?"><${YesNo} value=${c.mail_inviata} onInput=${set('mail_inviata')} /></${Field}>
      </div>
    </section>
    <section class="form-section">
      <h3>Dati fiscali e sede <span class="muted h3-note">· usati per compilare i preventivi polizze</span></h3>
      <div class="form-grid">
        <${Field} label="Partita IVA"><${TextInput} value=${c.partita_iva} onInput=${(v) => set('partita_iva')(v.replace(/\s/g, ''))} maxLength="16" /></${Field}>
        <${Field} label="Codice fiscale" hint="Se vuoto si usa la partita IVA"><${TextInput} value=${c.codice_fiscale} onInput=${(v) => set('codice_fiscale')(v.replace(/\s/g, '').toUpperCase())} maxLength="16" /></${Field}>
        <span></span>
        <${Field} label="Indirizzo" span="2"><${TextInput} value=${c.indirizzo} onInput=${set('indirizzo')} placeholder="Via e numero civico" /></${Field}>
        <${Field} label="CAP"><${TextInput} value=${c.cap} onInput=${set('cap')} maxLength="5" inputmode="numeric" /></${Field}>
        <${Field} label="Comune" span="2"><${TextInput} value=${c.comune} onInput=${set('comune')} /></${Field}>
        <${Field} label="Provincia" hint="Sigla, es. TV"><${TextInput} value=${c.provincia} onInput=${(v) => set('provincia')(v.toUpperCase())} maxLength="6" /></${Field}>
      </div>
    </section>
    <section class="form-section">
      <h3>Trattativa</h3>
      <div class="form-grid">
        <${Field} label="Data primo approccio"><${DateInput} value=${c.data_primo_contatto} onInput=${set('data_primo_contatto')} /></${Field}>
        <${Field} label="Follow-up"><${DateInput} value=${c.follow_up} onInput=${set('follow_up')} /></${Field}>
        <${Field} label="Quando vuole acquistare"><${TextInput} value=${c.quando_acquistare} onInput=${set('quando_acquistare')} /></${Field}>
        <${Field} label="Cosa mi ha detto" span="full"><${TextArea} rows="4" value=${c.note} onInput=${set('note')} /></${Field}>
        <${Field} label="Altre note" span="full"><${TextArea} value=${c.note_extra} onInput=${set('note_extra')} /></${Field}>
      </div>
    </section>
    <${DocumentiCliente} clienteId=${cliente?.id} forma=${c.forma_giuridica} email=${c.email} ragioneSociale=${c.ragione_sociale} />
    ${cliente && html`<section class="form-section">
      <h3>Pratiche (${pratiche.length})</h3>
      ${pratiche.length ? html`<div class="list">${pratiche.map((p) => html`<a class="list-row" href=${`#/pratiche/${p.id}`}>
        <${Icon} name="file" class="muted" /><span><strong>${p.tipologia_bene || 'Pratica'}</strong> <small class="muted">${[p.numero && `n. ${p.numero}`, p.banca, p.anno].filter(Boolean).join(' · ')}</small></span>
        <${Badge} kind=${praticaKind(p.stato)}>${STATI_PRATICA[p.stato]}</${Badge}><span class="tab">${eur(calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente)}</span></a>`)}</div>`
      : html`<p class="muted">Nessuna pratica per questo cliente.</p>`}
    </section>
    <section class="form-section">
      <div class="section-head"><h3>Offerte fornitori (${offerte.length})</h3><button class="btn sm" onClick=${() => setOfferta({ cliente_id: cliente.id })}><${Icon} name="plus" />Nuova offerta</button></div>
      ${offerte.length ? html`<${TabellaOfferte} offerte=${offerte} onOpen=${setOfferta} senza="cliente" />` : html`<p class="muted">Nessuna offerta collegata a questo cliente.</p>`}
      ${offerta && html`<${OffertaForm} offerta=${offerta} onClose=${() => setOfferta(null)} />`}
    </section>
    <section class="form-section">
      <h3>Attività</h3>
      <div class="inline-add">
        <${DateInput} value=${nuova.data} onInput=${(v) => setNuova({ ...nuova, data: v })} />
        <input class="input" placeholder="Es. Richiamare per preventivo" value=${nuova.titolo} onInput=${(e) => setNuova({ ...nuova, titolo: e.target.value })} onKeyDown=${(e) => e.key === 'Enter' && addAttivita()} />
        <button class="btn" onClick=${addAttivita}><${Icon} name="plus" />Aggiungi</button>
      </div>
      <div class="list">${attivita.map((a) => html`<div class="list-row">
        <input type="checkbox" checked=${!!a.completata} onChange=${() => saveRecord('attivita', { id: a.id, completata: a.completata ? 0 : 1 }, null)} aria-label="Completata" />
        <span class=${a.completata ? 'done' : ''}>${a.titolo}</span><small class="muted">${fdate(a.data)}</small></div>`)}</div>
    </section>
    <${Allegati} cliente=${cliente} />
    <${Timeline} cliente=${cliente} />`}
  </${Drawer}>`;
}

const anteprima = (a) => /pdf|image\/(png|jpe?g|gif|webp)/i.test(a.mime || '') || /\.(pdf|png|jpe?g|gif|webp)$/i.test(a.nome);

/** Visualizzatore integrato per PDF e immagini, sopra la scheda del cliente. */
function Viewer({ allegato, onClose }) {
  useEffect(() => {
    // Esc chiude solo il visualizzatore, non anche la scheda sotto.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);
  const src = `/api/allegati/${allegato.id}?inline=1`;
  const img = /^image\//i.test(allegato.mime || '') || /\.(png|jpe?g|gif|webp)$/i.test(allegato.nome);
  return html`<div class="overlay center viewer-overlay" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div class="viewer" role="dialog" aria-modal="true" aria-label=${allegato.nome}>
      <header class="drawer-head"><div><h2 class="clip-line">${allegato.nome}</h2><p class="muted">${fsize(allegato.dimensione || 0)} · caricato il ${fdate(allegato.creato.slice(0, 10))}</p></div>
        <div class="actions"><a class="btn sm" href=${`/api/allegati/${allegato.id}`} download=${allegato.nome}><${Icon} name="download" />Scarica</a>
        <button class="icon-btn" onClick=${onClose} aria-label="Chiudi"><${Icon} name="x" /></button></div></header>
      <div class="viewer-body">${img ? html`<img src=${src} alt=${allegato.nome} />` : html`<iframe src=${src} title=${allegato.nome}></iframe>`}</div>
    </div>
  </div>`;
}

function Allegati({ cliente }) {
  const data = useData();
  const [aperto, setAperto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const list = data.allegati.filter((a) => a.cliente_id === cliente.id);
  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true);
    try { await uploadAllegati(cliente.id, files); } finally { setBusy(false); }
  };
  const remove = (e, a) => {
    e.preventDefault();
    if (confirm(`Eliminare l'allegato "${a.nome}"?`)) deleteAllegato(a);
  };
  return html`<section class="form-section">
    <h3>Allegati (${list.length})</h3>
    <label class=${`dropzone compact ${drag ? 'drag' : ''}`} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}>
      <input type="file" multiple disabled=${busy} onChange=${(e) => { const files = [...e.target.files]; e.target.value = ''; upload(files); }} />
      <${Icon} name="clip" size=${18} />
      <strong>${busy ? 'Caricamento in corso…' : 'Trascina qui i file o clicca per sceglierli'}</strong>
      <small class="muted">Contratti, documenti, preventivi… anche più file insieme (max 25 MB ciascuno)</small>
    </label>
    ${list.length > 0 && html`<div class="list">${list.map((a) => html`<div class="list-row" key=${a.id}>
      <${Icon} name="file" class="muted" /><span>${anteprima(a)
        ? html`<button class="link file-link" onClick=${() => setAperto(a)} title="Apri l'anteprima">${a.nome}</button>`
        : html`<a class="file-link" href=${`/api/allegati/${a.id}`} download=${a.nome}>${a.nome}</a>`} <small class="muted">${fsize(a.dimensione || 0)} · ${fdate(a.creato.slice(0, 10))}</small></span>
      ${anteprima(a) && html`<button class="icon-btn" onClick=${() => setAperto(a)} aria-label=${`Visualizza ${a.nome}`} title="Visualizza"><${Icon} name="eye" /></button>`}
      <a class="icon-btn" href=${`/api/allegati/${a.id}`} download=${a.nome} aria-label=${`Scarica ${a.nome}`}><${Icon} name="download" /></a>
      <button class="icon-btn" onClick=${(e) => remove(e, a)} aria-label=${`Elimina ${a.nome}`}><${Icon} name="trash" /></button>
    </div>`)}</div>`}
    ${aperto && html`<${Viewer} allegato=${aperto} onClose=${() => setAperto(null)} />`}
  </section>`;
}

const EVENTO_ICON = { chiamata: 'phone', nota: 'note', modifica: 'edit', pratica: 'file', attivita: 'calendar', allegato: 'clip' };
const fts = (ts) => new Date(ts).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Timeline({ cliente }) {
  const data = useData();
  const [eventi, setEventi] = useState(null);
  const [testo, setTesto] = useState('');
  // Ricarica a ogni modifica dei dati (salvataggi, allegati, chiamate…).
  useEffect(() => {
    let alive = true;
    api('GET', `eventi?cliente_id=${cliente.id}`).then((r) => alive && setEventi(r)).catch(() => alive && setEventi([]));
    return () => { alive = false; };
  }, [data, cliente.id]);
  const add = async (tipo) => {
    if (tipo === 'nota' && !testo.trim()) return;
    await logEvento(cliente.id, tipo, testo.trim());
    setTesto('');
  };
  return html`<section class="form-section">
    <h3>Storico modifiche e contatti</h3>
    <div class="inline-add two">
      <input class="input" placeholder="Com'è andata? (facoltativo per la chiamata)" value=${testo} onInput=${(e) => setTesto(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && add('nota')} />
      <button class="btn" onClick=${() => add('chiamata')}><${Icon} name="phone" />Ho chiamato</button>
      <button class="btn" onClick=${() => add('nota')} disabled=${!testo.trim()}><${Icon} name="note" />Aggiungi nota</button>
    </div>
    ${eventi === null ? html`<p class="muted">Caricamento…</p>` : eventi.length ? html`<ol class="timeline">${eventi.map((e) => html`<li key=${e.id} class=${`tl-${e.tipo}`}>
      <span class="tl-dot"><${Icon} name=${EVENTO_ICON[e.tipo] || 'clock'} size=${12} /></span>
      <div><p>${e.testo}</p><small class="muted">${fts(e.ts)}</small></div>
    </li>`)}</ol>` : html`<p class="muted">Ancora nessuna modifica registrata: da ora ogni modifica, chiamata, nota o allegato comparirà qui.</p>`}
  </section>`;
}
