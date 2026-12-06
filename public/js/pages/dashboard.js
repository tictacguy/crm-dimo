import { html, useState, useMemo } from '/vendor/preact.js';
import { Icon, PageHead, StatCard, Badge, MonthChart, Meter, Empty, eur, fdate, today, addDays, praticaKind } from '../ui.js';
import { useData, derived, saveRecord, go } from '../store.js';
import { riepilogoAnno, calcPratica, competenza, STATI_PRATICA } from '../calc.js';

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
  const r = useMemo(() => riepilogoAnno(anno, data.pratiche, d.extraBy, data.incassi, data.obiettivi, data.settings.obiettivo_mensile), [data, anno]);

  const attive = data.pratiche.filter((p) => p.stato === 'in_attesa' || p.stato === 'in_elaborazione');
  const recenti = [...data.pratiche].sort((a, b) => (b.data_incarico || '').localeCompare(a.data_incarico || '') || b.id - a.id).slice(0, 6);
  const daFare = [
    ...data.attivita.filter((a) => !a.completata && a.data <= addDays(oggi, 2)).map((a) => ({ key: `a${a.id}`, tipo: 'Attività', titolo: a.titolo, data: a.data, cliente: d.clientiById.get(a.cliente_id), a })),
    ...data.clienti.filter((c) => c.follow_up && c.follow_up <= addDays(oggi, 2) && !['non_interessato', 'chiuso_perso'].includes(c.stato))
      .map((c) => ({ key: `c${c.id}`, tipo: 'Follow-up', titolo: c.quando_acquistare ? `Richiamare · ${c.quando_acquistare}` : 'Richiamare', data: c.follow_up, cliente: c })),
  ].sort((x, y) => x.data.localeCompare(y.data));
  const nome = (data.settings.nome_utente || '').split(' ')[0];

  if (!data.pratiche.length && !data.clienti.length) {
    return html`<div class="page"><${PageHead} icon="grid" crumb="Dashboard" title=${`Benvenuto${nome ? ` ${nome}` : ''}!`} />
      <div class="card pad"><${Empty} icon="upload" title="Nessun dato ancora">Vai in <a href="#/impostazioni">Impostazioni</a> e importa il file Excel delle pratiche: clienti, pratiche, obiettivi, calendario e banche verranno caricati automaticamente.</${Empty}></div></div>`;
  }

  return html`<div class="page">
    <${PageHead} icon="grid" crumb="Dashboard" title=${`Bentornato ${nome}!`} sub=${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      actions=${html`<a class="btn" href="/api/export" download><${Icon} name="download" />Esporta</a><a class="btn primary" href="#/pratiche/nuova"><${Icon} name="plus" />Nuova pratica</a>`} />

    <div class="stats">
      <${StatCard} label="Pratiche attive" value=${attive.length} sub=${`${attive.filter((p) => p.stato === 'in_elaborazione').length} in elaborazione`} icon="file" />
      <${StatCard} label=${`Firmato ${anno}`} value=${eur(r.firmato, false)} sub=${`su obiettivo ${eur(r.obiettivoAnnuale, false)}`} icon="pen" accent="blue" />
      <${StatCard} label="In lavorazione" value=${eur(r.aperto - r.firmato, false)} sub="provvigioni non ancora firmate" icon="trend" accent="orange" />
      <${StatCard} label=${`Incassato ${anno}`} value=${eur(r.incassato, false)} sub=${`${r.mesi.filter((m) => m.incassato > 0).length} mesi con incassi`} icon="wallet" />
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h2>Provvigioni agente per mese</h2>
          <label class="date-chip"><${Icon} name="calendar" /><select value=${anno} onChange=${(e) => setAnno(Number(e.target.value))} aria-label="Anno">${anni.map((a) => html`<option value=${a}>Anno ${a}</option>`)}</select></label></div>
        <div class="goal"><div><small class="muted">Obiettivo annuale</small><strong>${eur(r.firmato, false)} <span class="muted">/ ${eur(r.obiettivoAnnuale, false)}</span></strong></div><${Meter} value=${r.firmato} max=${r.obiettivoAnnuale} /></div>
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
      <div class="card-head"><h2>Da fare <span class="muted">· scaduti, oggi e prossimi 2 giorni</span></h2><a class="btn ghost sm" href="#/calendario">Calendario<${Icon} name="right" /></a></div>
      ${daFare.length ? html`<div class="todo-grid">${daFare.slice(0, 12).map((t) => html`<div class="todo card" key=${t.key}>
        <div class="todo-top"><span class=${`pill ${t.data < oggi ? 'late' : ''}`}><${Icon} name="clock" size=${12} />${t.data < oggi ? `Scaduto ${fdate(t.data)}` : t.data === oggi ? 'Oggi' : fdate(t.data)}</span><small class="muted">${t.tipo}</small></div>
        <strong>${t.cliente?.ragione_sociale ?? t.titolo}</strong>
        <p class="muted">${t.cliente ? t.titolo : ''}</p>
        <div class="todo-actions">
          ${t.cliente && html`<button class="btn primary sm" onClick=${() => go(`/clienti/${t.cliente.id}`)}><${Icon} name="users" />Apri</button>`}
          ${t.a && html`<button class="btn sm" onClick=${() => saveRecord('attivita', { id: t.a.id, completata: 1 }, 'Completata')}><${Icon} name="check" />Fatto</button>`}
          ${t.tipo === 'Follow-up' && html`<button class="btn sm" onClick=${() => saveRecord('clienti', { id: t.cliente.id, follow_up: addDays(oggi, 7) }, 'Follow-up spostato di 7 giorni')}>+7 giorni</button>`}
        </div>
      </div>`)}</div>` : html`<${Empty} icon="check" title="Tutto in ordine">Nessuna attività o follow-up in scadenza.</${Empty}>`}
    </div>
  </div>`;
}

