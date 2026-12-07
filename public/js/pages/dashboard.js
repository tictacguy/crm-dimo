import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, StatCard, Badge, MonthChart, Meter, Empty, eur, fdate, today, addDays, praticaKind } from '../ui.js';
import { useData, derived, saveRecord, savePratica, go, logEvento } from '../store.js';
import { AvanzamentoContratto } from './pratiche.js';
import { riepilogoAnno, riepilogoTutto, calcPratica, competenza, isAttiva, daRichiamare, contratto, STATI_PRATICA, STATI_CLIENTE, GIORNI_RICHIAMO } from '../calc.js';
import { UpdateBanner } from '../update.js';

const ORDINE = { oggi: 0, prossimi: 1, scaduti: 2 };
const GRUPPI = [['oggi', 'Oggi'], ['prossimi', 'Prossimi 2 giorni'], ['scaduti', 'Scaduti']];

export function Dashboard() {
  const data = useData();
  const d = derived();
  const oggi = today();
  const anni = useMemo(() => {
    const s = new Set(data.pratiche.map((p) => competenza(p).anno).filter(Boolean));
    s.add(new Date().getFullYear());
    return [...s].sort((a, b) => b - a);
  }, [data.pratiche]);
  const [anno, setAnno] = useState(new Date().getFullYear());
  // anno 0 = "Tutto": un riepilogo per anno invece che per mese.
  const r = useMemo(() => {
    const args = [data.pratiche, d.extraBy, data.incassi, data.obiettivi, data.settings.obiettivo_mensile];
    return anno ? riepilogoAnno(anno, ...args) : riepilogoTutto(...args);
  }, [data, anno]);
  const nomeAnno = anno || 'totale';

  const attive = data.pratiche.filter(isAttiva);
  // Clienti fermi da 3 settimane (primo contatto o follow-up vecchio, nessuna modifica): i più recenti prima.
  const richiami = data.clienti.map((c) => ({ c, dal: daRichiamare(c, oggi) })).filter((x) => x.dal).sort((a, b) => b.dal.localeCompare(a.dal));
  const inRichiamo = new Set(richiami.map((x) => x.c.id));
  const recenti = [...data.pratiche].sort((a, b) => (b.data_incarico || '').localeCompare(a.data_incarico || '') || b.id - a.id).slice(0, 6);
  const daFare = [
    ...data.attivita.filter((a) => !a.completata && a.data <= addDays(oggi, 2)).map((a) => ({ key: `a${a.id}`, tipo: 'Attività', titolo: a.titolo, data: a.data, cliente: d.clientiById.get(a.cliente_id), a })),
    ...data.clienti.filter((c) => c.follow_up && c.follow_up <= addDays(oggi, 2) && !['non_interessato', 'chiuso_perso'].includes(c.stato) && !inRichiamo.has(c.id))
      .map((c) => ({ key: `c${c.id}`, tipo: 'Follow-up', titolo: c.quando_acquistare ? `Richiamare · ${c.quando_acquistare}` : 'Richiamare', data: c.follow_up, cliente: c })),
  ]
    .map((t) => ({ ...t, gruppo: t.data === oggi ? 'oggi' : t.data > oggi ? 'prossimi' : 'scaduti' }))
    // Prima oggi, poi i prossimi 2 giorni, poi gli scaduti (i più recenti per primi).
    .sort((x, y) => ORDINE[x.gruppo] - ORDINE[y.gruppo] || (x.gruppo === 'scaduti' ? y.data.localeCompare(x.data) : x.data.localeCompare(y.data)));
  const [filtro, setFiltro] = useState('');
  const [mostra, setMostra] = useState(12);
  const conta = (g) => daFare.filter((t) => t.gruppo === g).length;
  const daFareVisibili = daFare.filter((t) => !filtro || t.gruppo === filtro);
  // "Ignora" su una card scaduta già fatta: l'attività diventa completata, il follow-up viene tolto (resta nello storico del cliente).
  const ignora = (t) => (t.a
    ? saveRecord('attivita', { id: t.a.id, completata: 1 }, 'Attività segnata come fatta')
    : saveRecord('clienti', { id: t.cliente.id, follow_up: null }, 'Follow-up rimosso'));
  const nome = (data.settings.nome_utente || '').split(' ')[0];
  // Contratti delle pratiche concluse: promemoria a metà, 75%, 6 mesi prima della scadenza e alla scadenza.
  const contratti = data.pratiche.map((p) => ({ p, c: contratto(p, oggi) })).filter((x) => x.c).sort((a, b) => a.c.fine.localeCompare(b.c.fine));
  const daRicontattare = contratti.filter((x) => x.c.daGestire).sort((a, b) => b.c.tappa.data.localeCompare(a.c.tappa.data));
  const senzaDati = data.pratiche.filter((p) => p.stato === 'conclusa' && !contratto(p, oggi)).length;
  const [vistaContratti, setVistaContratti] = useState('');
  const listaContratti = vistaContratti === 'tutti' ? contratti : daRicontattare;
  const gestito = (x, chiamata) => {
    if (chiamata && x.p.cliente_id) logEvento(x.p.cliente_id, 'chiamata', `Ricontattato: ${x.c.tappa.titolo.toLowerCase()} (${x.p.tipologia_bene || 'pratica'})`);
    return savePratica({ id: x.p.id, scadenza_vista: x.c.tappa.key }, undefined, chiamata ? null : 'Promemoria tolto');
  };

  if (!data.pratiche.length && !data.clienti.length) {
    return html`<div class="page"><${PageHead} icon="grid" crumb="Dashboard" title=${`Benvenuto${nome ? ` ${nome}` : ''}!`} /><${UpdateBanner} />
      <div class="card pad"><${Empty} icon="upload" title="Nessun dato ancora">Vai in <a href="#/impostazioni">Impostazioni</a> e importa il file Excel delle pratiche: clienti, pratiche, obiettivi, calendario e banche verranno caricati automaticamente.</${Empty}></div></div>`;
  }

  return html`<div class="page">
    <${PageHead} icon="grid" crumb="Dashboard" title=${`Bentornato ${nome}!`} sub=${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      actions=${html`<a class="btn" href="/api/export" download><${Icon} name="download" />Esporta</a><a class="btn primary" href="#/pratiche/nuova"><${Icon} name="plus" />Nuova pratica</a>`} />
    <${UpdateBanner} />

    <div class="stats">
      <${StatCard} label="Pratiche attive" value=${attive.length} sub=${`${attive.filter((p) => p.stato === 'approvata').length} approvate · ${attive.filter((p) => p.stato === 'in_elaborazione').length} in elaborazione`} icon="file" />
      <${StatCard} label=${`Firmato ${nomeAnno}`} value=${eur(r.firmato, false)} sub=${`su obiettivo ${eur(r.obiettivoAnnuale, false)}`} icon="pen" accent="blue" />
      <${StatCard} label="In lavorazione" value=${eur(r.aperto - r.firmato, false)} sub="provvigioni non ancora firmate" icon="trend" accent="orange" />
      <${StatCard} label=${`Incassato ${nomeAnno}`} value=${eur(r.incassato, false)} sub=${((n) => `${n} ${anno ? (n === 1 ? 'mese' : 'mesi') : (n === 1 ? 'anno' : 'anni')} con incassi`)(r.mesi.filter((m) => m.incassato > 0).length)} icon="wallet" />
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h2>Provvigioni agente per ${anno ? 'mese' : 'anno'}</h2>
          <label class="date-chip"><${Icon} name="calendar" /><select value=${anno} onChange=${(e) => setAnno(Number(e.target.value))} aria-label="Anno">${anni.map((a) => html`<option value=${a}>Anno ${a}</option>`)}<option value="0">Tutto</option></select></label></div>
        <div class="goal"><div><small class="muted">${anno ? 'Obiettivo annuale' : 'Somma degli obiettivi annuali'}</small><strong>${eur(r.firmato, false)} <span class="muted">/ ${eur(r.obiettivoAnnuale, false)}</span></strong></div><${Meter} value=${r.firmato} max=${r.obiettivoAnnuale} /></div>
        <${MonthChart} mesi=${r.mesi} />
      </div>
      <div class="card">
        <div class="card-head"><h2>Pratiche recenti</h2><a class="btn ghost sm" href="#/pratiche">Vedi tutte<${Icon} name="right" /></a></div>
        <div class="recent">
          <div class="recent-head"><span>Cliente</span><span>Banca</span><span>Stato</span></div>
          ${recenti.map((p) => html`<a class="recent-row" href=${`#/pratiche/${p.id}`}>
            <span class="cell-main"><${Icon} name="file" class="muted" /><span><strong>${d.clientiById.get(p.cliente_id)?.ragione_sociale ?? '—'}</strong><small class="muted">${p.tipologia_bene ?? ''} · ${eur(calcPratica(p, d.extraBy.get(p.id) || []).totaleAgente, false)}</small></span></span>
            <span>${p.banca ?? '—'}</span>
            <${Badge} kind=${praticaKind(p.stato)}>${STATI_PRATICA[p.stato]}</${Badge}>
          </a>`)}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>Da fare</h2><a class="btn ghost sm" href="#/calendario">Calendario<${Icon} name="right" /></a></div>
      <div class="chips todo-filters">
        <button class=${`chip ${!filtro ? 'on' : ''}`} onClick=${() => { setFiltro(''); setMostra(12); }}>Tutti<span>${daFare.length}</span></button>
        ${GRUPPI.map(([k, l]) => html`<button class=${`chip ${filtro === k ? 'on' : ''} ${k === 'scaduti' && conta(k) ? 'warn' : ''}`} onClick=${() => { setFiltro(filtro === k ? '' : k); setMostra(12); }}>${l}<span>${conta(k)}</span></button>`)}
      </div>
      ${daFareVisibili.length ? html`<div class="todo-grid">${daFareVisibili.slice(0, mostra).map((t) => html`<div class="todo card" key=${t.key}>
        <div class="todo-top"><span class=${`pill ${t.data < oggi ? 'late' : ''}`}><${Icon} name="clock" size=${12} />${t.data < oggi ? `Scaduto ${fdate(t.data)}` : t.data === oggi ? 'Oggi' : fdate(t.data)}</span><small class="muted">${t.tipo}</small></div>
        <strong>${t.cliente?.ragione_sociale ?? t.titolo}</strong>
        <p class="muted">${t.cliente ? t.titolo : ''}</p>
        <div class="todo-actions">
          ${t.cliente && html`<button class="btn primary sm" onClick=${() => go(`/clienti/${t.cliente.id}`)}><${Icon} name="users" />Apri</button>`}
          ${t.a && t.data >= oggi && html`<button class="btn sm" onClick=${() => saveRecord('attivita', { id: t.a.id, completata: 1 }, 'Completata')}><${Icon} name="check" />Fatto</button>`}
          ${t.tipo === 'Follow-up' && html`<button class="btn sm" onClick=${() => saveRecord('clienti', { id: t.cliente.id, follow_up: addDays(oggi, 7) }, 'Follow-up spostato di 7 giorni')}>+7 giorni</button>`}
          ${t.data < oggi && html`<button class="btn ghost sm" title="Già fatto: togli la card dalla lista" onClick=${() => ignora(t)}><${Icon} name="x" />Ignora</button>`}
        </div>
      </div>`)}</div>
      ${daFareVisibili.length > mostra && html`<div class="more"><button class="btn" onClick=${() => setMostra(mostra + 24)}>Mostra altri (${daFareVisibili.length - mostra})</button></div>`}`
      : html`<${Empty} icon="check" title="Tutto in ordine">${filtro ? 'Niente in questa categoria.' : 'Nessuna attività o follow-up in scadenza.'}</${Empty}>`}
    </div>

    <div class="card">
      <div class="card-head"><h2>Da richiamare <span class="muted">· nessun contatto da ${GIORNI_RICHIAMO / 7} settimane</span></h2>${richiami.length > 0 && html`<a class="btn ghost sm" href="#/clienti?richiamo=1">Vedi tutti (${richiami.length})<${Icon} name="right" /></a>`}</div>
      ${richiami.length ? html`<div class="todo-grid">${richiami.slice(0, 8).map(({ c, dal }) => html`<div class="todo card" key=${c.id}>
        <div class="todo-top"><span class="pill late"><${Icon} name="phone" size=${12} />Dal ${fdate(dal)}</span><small class="muted">${STATI_CLIENTE[c.stato] ?? ''}</small></div>
        <strong>${c.ragione_sociale}</strong>
        <p class="muted">${c.follow_up ? `Follow-up del ${fdate(c.follow_up)}` : `Primo contatto ${fdate(c.data_primo_contatto)}`}${c.referente ? ` · ${c.referente}` : ''}</p>
        <div class="todo-actions">
          <button class="btn primary sm" onClick=${() => logEvento(c.id, 'chiamata')}><${Icon} name="check" />Ho chiamato</button>
          <button class="btn sm" onClick=${() => go(`/clienti/${c.id}`)}>Apri</button>
          <button class="btn sm" onClick=${() => saveRecord('clienti', { id: c.id, follow_up: addDays(oggi, 7) }, 'Follow-up fissato tra 7 giorni')}>Follow-up +7</button>
        </div>
      </div>`)}</div>` : html`<${Empty} icon="check" title="Nessuno da richiamare">Tutti i contatti sono stati sentiti nelle ultime ${GIORNI_RICHIAMO / 7} settimane o hanno un follow-up fissato.</${Empty}>`}
    </div>

    <div class="card">
      <div class="card-head"><h2>Contratti <span class="muted">· occasioni per ricontattare i clienti</span></h2></div>
      <div class="chips todo-filters">
        <button class=${`chip ${!vistaContratti ? 'on' : ''} ${daRicontattare.length ? 'warn' : ''}`} onClick=${() => setVistaContratti('')}>Da ricontattare<span>${daRicontattare.length}</span></button>
        <button class=${`chip ${vistaContratti === 'tutti' ? 'on' : ''}`} onClick=${() => setVistaContratti('tutti')}>Tutti i contratti<span>${contratti.length}</span></button>
      </div>
      ${listaContratti.length ? html`<div class="todo-grid">${listaContratti.slice(0, vistaContratti ? 40 : 12).map((x) => html`<div class="todo card" key=${x.p.id}>
        <div class="todo-top"><span class=${`pill ${x.c.tappa && ['scadenza', 'scaduto'].includes(x.c.tappa.key) ? 'late' : ''}`}><${Icon} name="clock" size=${12} />${x.c.tappa ? x.c.tappa.titolo : `Al ${Math.round(x.c.perc * 100)}%`}</span><small class="muted">${x.p.tipo === 'nlt' ? 'NLT' : 'Leasing'}</small></div>
        <strong>${d.clientiById.get(x.p.cliente_id)?.ragione_sociale ?? '—'}</strong>
        <p class="muted">${[x.p.tipologia_bene, x.p.banca, `${x.p.durata_mesi} mesi`].filter(Boolean).join(' · ')}</p>
        <${AvanzamentoContratto} c=${x.c} compatto />
        <div class="todo-actions">
          ${x.c.daGestire && html`<button class="btn primary sm" onClick=${() => gestito(x, true)} title="Registra la chiamata nello storico del cliente e togli il promemoria"><${Icon} name="check" />Ho ricontattato</button>`}
          <button class="btn sm" onClick=${() => go(`/pratiche/${x.p.id}`)}>Pratica</button>
          ${x.p.cliente_id && html`<button class="btn sm" onClick=${() => go(`/clienti/${x.p.cliente_id}`)}>Cliente</button>`}
          ${x.c.daGestire && html`<button class="btn ghost sm" title="Togli il promemoria senza registrare la chiamata" onClick=${() => gestito(x, false)}><${Icon} name="x" />Ignora</button>`}
        </div>
      </div>`)}</div>`
      : html`<${Empty} icon="check" title=${contratti.length ? 'Nessun contratto da ricontattare' : 'Nessun contratto da seguire'}>${contratti.length ? 'I promemoria arrivano a metà contratto, al 75%, 6 mesi prima della scadenza e alla scadenza.' : 'Nelle pratiche concluse inserisci data firma e durata del contratto: qui comparirà quando ricontattare il cliente.'}</${Empty}>`}
      ${senzaDati > 0 && html`<p class="muted small">${senzaDati} pratiche concluse non hanno data firma o durata: <a class="link" href="#/pratiche">completale</a> per ricevere i promemoria.</p>`}
    </div>
  </div>`;
}

