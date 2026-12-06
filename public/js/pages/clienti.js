import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, Badge, Drawer, Field, TextInput, TextArea, DateInput, Select, YesNo, Empty, eur, fdate, norm, today, addDays, clienteKind, praticaKind } from '../ui.js';
import { useData, derived, saveRecord, deleteRecord, go, back } from '../store.js';
import { STATI_CLIENTE, STATI_PRATICA, calcPratica } from '../calc.js';

const PAGE = 100;
const CHIUSI = ['non_interessato', 'chiuso_perso'];

export function Clienti({ parts }) {
  const data = useData();
  const d = derived();
  const [f, setF] = useState({ q: '', stato: '', settore: '', provincia: '', follow: '' });
  const [limit, setLimit] = useState(PAGE);
  const set = (k) => (v) => { setF((o) => ({ ...o, [k]: v ?? '' })); setLimit(PAGE); };
  const oggi = today();

  const settori = useMemo(() => [...new Set(data.clienti.map((c) => c.settore).filter(Boolean))].sort(), [data.clienti]);
  const province = useMemo(() => [...new Set(data.clienti.map((c) => c.provincia).filter(Boolean))].sort(), [data.clienti]);
  const counts = useMemo(() => data.clienti.reduce((m, c) => ({ ...m, [c.stato || 'nd']: (m[c.stato || 'nd'] || 0) + 1 }), {}), [data.clienti]);

  const rows = useMemo(() => {
    const nq = norm(f.q);
    const week = addDays(oggi, 7);
    return data.clienti.filter((c) =>
      (!f.stato || (c.stato || 'nd') === f.stato) &&
      (!f.settore || c.settore === f.settore) &&
      (!f.provincia || c.provincia === f.provincia) &&
      (!f.follow || (c.follow_up && (f.follow === 'scaduti' ? c.follow_up < oggi && !CHIUSI.includes(c.stato) : f.follow === 'oggi' ? c.follow_up === oggi : c.follow_up >= oggi && c.follow_up <= week))) &&
      (!nq || norm(`${c.ragione_sociale} ${c.referente} ${c.telefono} ${c.email} ${c.note} ${c.note_extra}`).includes(nq)))
      .sort((a, b) => (f.follow ? (a.follow_up || '').localeCompare(b.follow_up || '') : 0));
  }, [data.clienti, f]);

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
      <${Select} value=${f.follow} onInput=${set('follow')} placeholder="Tutti i follow-up" options=${[['scaduti', 'Follow-up scaduti'], ['oggi', 'Follow-up oggi'], ['settimana', 'Prossimi 7 giorni']]} />
      <${Select} value=${f.settore} onInput=${set('settore')} placeholder="Tutti i settori" options=${settori.map((s) => [s, s])} />
      <${Select} value=${f.provincia} onInput=${set('provincia')} placeholder="Tutte le province" options=${province.map((s) => [s, s])} />
    </div>
    <div class="card table-card">
      ${rows.length ? html`<div class="table-scroll"><table class="table hover">
        <thead><tr><th>Azienda</th><th>Referente</th><th>Telefono</th><th>Stato</th><th>Follow-up</th><th>Quando acquista</th><th>Primo contatto</th><th class="r">Pratiche</th></tr></thead>
        <tbody>${rows.slice(0, limit).map((c) => {
          const np = d.praticheByCliente.get(c.id)?.length || 0;
          const late = c.follow_up && c.follow_up < oggi && !CHIUSI.includes(c.stato);
          return html`<tr key=${c.id} tabindex="0" onClick=${() => go(`/clienti/${c.id}`)} onKeyDown=${(e) => e.key === 'Enter' && go(`/clienti/${c.id}`)}>
            <td><div class="cell-main"><div class="avatar sm">${c.ragione_sociale.slice(0, 1)}</div><div><strong>${c.ragione_sociale}</strong><small class="muted">${[c.settore, c.provincia].filter(Boolean).join(' · ') || '—'}</small></div></div></td>
            <td class="clip">${c.referente ?? '—'}</td>
            <td class="clip">${c.telefono ? c.telefono.split('\n')[0] : '—'}</td>
            <td>${c.stato ? html`<${Badge} kind=${clienteKind(c.stato)}>${STATI_CLIENTE[c.stato]}</${Badge}>` : html`<span class="muted">—</span>`}</td>
            <td class=${late ? 'late' : ''}>${late && html`<${Icon} name="alert" size=${13} /> `}${fdate(c.follow_up)}</td>
            <td class="clip">${c.quando_acquistare ?? '—'}</td>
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
  const [c, setC] = useState(() => cliente ? { ...cliente } : { stato: 'cold_call', data_primo_contatto: today() });
  const [nuova, setNuova] = useState({ data: today(), titolo: '' });
  const set = (k) => (v) => setC((o) => ({ ...o, [k]: v }));
  const pratiche = cliente ? d.praticheByCliente.get(cliente.id) || [] : [];
  const attivita = cliente ? data.attivita.filter((a) => a.cliente_id === cliente.id).sort((a, b) => b.data.localeCompare(a.data)) : [];

  const save = async () => {
    if (!c.ragione_sociale?.trim()) return alert('Inserisci la ragione sociale.');
    await saveRecord('clienti', { ...c, ultimo_aggiornamento: today() }, 'Cliente salvato');
    onClose();
  };
  const remove = async () => {
    if (pratiche.length) return alert('Questo cliente ha pratiche collegate: eliminale o spostale prima di eliminare il cliente.');
    if (!confirm(`Eliminare ${cliente.ragione_sociale}?`)) return;
    await deleteRecord('clienti', cliente.id, 'Cliente eliminato');
    onClose();
  };
  const addAttivita = async () => {
    if (!nuova.titolo.trim() || !nuova.data) return;
    await saveRecord('attivita', { ...nuova, cliente_id: cliente.id, completata: 0 }, 'Attività aggiunta');
    setNuova({ data: today(), titolo: '' });
  };

  return html`<${Drawer} wide title=${cliente ? cliente.ragione_sociale : 'Nuovo cliente'} subtitle=${cliente ? [c.settore, c.provincia].filter(Boolean).join(' · ') : null} onClose=${onClose}
    footer=${html`${cliente && html`<button class="btn danger ghost" onClick=${remove}><${Icon} name="trash" />Elimina</button>`}<span class="grow"></span>
      <button class="btn" onClick=${onClose}>Annulla</button><button class="btn primary" onClick=${save}><${Icon} name="check" />Salva</button>`}>
    ${cliente && html`<div class="quick">
      ${c.telefono && html`<a class="btn" href=${`tel:${c.telefono.split('\n')[0].replace(/[^\d+]/g, '')}`}><${Icon} name="phone" />Chiama</a>`}
      ${c.email && html`<a class="btn" href=${`mailto:${c.email.split(/[\s,;]+/)[0]}`}><${Icon} name="mail" />Email</a>`}
      <a class="btn" href=${`#/pratiche/nuova?cliente=${cliente.id}`}><${Icon} name="plus" />Nuova pratica</a>
    </div>`}
    <section class="form-section">
      <h3>Anagrafica</h3>
      <div class="form-grid">
        <${Field} label="Ragione sociale *" span="2"><${TextInput} value=${c.ragione_sociale} onInput=${set('ragione_sociale')} /></${Field}>
        <${Field} label="Stato"><${Select} value=${c.stato} onInput=${set('stato')} options=${Object.entries(STATI_CLIENTE)} /></${Field}>
        <${Field} label="Settore"><input class="input" list="settori" value=${c.settore ?? ''} onInput=${(e) => set('settore')(e.target.value)} /><datalist id="settori">${[...new Set(data.clienti.map((x) => x.settore).filter(Boolean))].map((s) => html`<option value=${s} />`)}</datalist></${Field}>
        <${Field} label="Provincia"><${TextInput} value=${c.provincia} onInput=${(v) => set('provincia')(v.toUpperCase())} maxLength="6" /></${Field}>
        <${Field} label="Referente (nome cliente)"><${TextInput} value=${c.referente} onInput=${set('referente')} /></${Field}>
        <${Field} label="Telefono"><${TextArea} rows="2" value=${c.telefono} onInput=${set('telefono')} /></${Field}>
        <${Field} label="Email"><${TextArea} rows="2" value=${c.email} onInput=${set('email')} /></${Field}>
        <${Field} label="Mail mandata?"><${YesNo} value=${c.mail_inviata} onInput=${set('mail_inviata')} /></${Field}>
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
      ${cliente?.ultimo_aggiornamento && html`<small class="muted">Ultimo aggiornamento: ${fdate(cliente.ultimo_aggiornamento)}</small>`}
    </section>
    ${cliente && html`<section class="form-section">
      <h3>Pratiche (${pratiche.length})</h3>
      ${pratiche.length ? html`<div class="list">${pratiche.map((p) => html`<a class="list-row" href=${`#/pratiche/${p.id}`}>
        <${Icon} name="file" class="muted" /><span><strong>${p.tipologia_bene || 'Pratica'}</strong> <small class="muted">${[p.numero && `n. ${p.numero}`, p.banca, p.anno].filter(Boolean).join(' · ')}</small></span>
        <${Badge} kind=${praticaKind(p.stato)}>${STATI_PRATICA[p.stato]}</${Badge}><span class="tab">${eur(calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente)}</span></a>`)}</div>`
      : html`<p class="muted">Nessuna pratica per questo cliente.</p>`}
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
    </section>`}
  </${Drawer}>`;
}
