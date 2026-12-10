// Obiettivi sul valore dei beni firmati: totale dell'anno e per settore (gru, piattaforme, macchinari…).
import { html, useState, useMemo, useRef, useEffect } from '/vendor/preact.js';
import { Icon, StatCard, Meter, Select, Empty, eur, niceMax, today } from '../ui.js';
import { useData, saveObiettivoBeni } from '../store.js';
import { riepilogoBeni, beniPerAnno, CATEGORIE_BENE } from '../calc.js';

const numIt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
/** Importi grandi leggibili sugli assi e nei titoli: 2.500.000 → "2,5 mln". */
const breve = (v) => (v >= 1e6 ? `${(v / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 2 })} mln` : v >= 1e3 ? `${Math.round(v / 1e3)}K` : numIt.format(v));
const perc = (v, tot) => (tot > 0 ? `${Math.round((v / tot) * 100)}%` : '—');

/** Campo in euro con i separatori delle migliaia; salva al blur o con Invio (vuoto = nessun obiettivo). */
function InlineEuro({ value, onSave, label, placeholder }) {
  const [v, setV] = useState(null); // testo in modifica
  const commit = () => {
    if (v === null) return;
    const t = v.replace(/[€\s.]/g, '').replace(',', '.');
    const x = t === '' ? null : Number(t);
    if (x !== null && (!Number.isFinite(x) || x < 0)) alert('Scrivi un importo, ad esempio 2.500.000');
    else if (x !== (value ?? null)) onSave(x);
    setV(null);
  };
  return html`<div class="input-suffix inline-euro"><input class="input num inline" inputmode="decimal" aria-label=${label} placeholder=${placeholder}
    value=${v ?? (value === null || value === undefined ? '' : numIt.format(value))}
    onFocus=${() => setV(value === null || value === undefined ? '' : String(value))} onInput=${(e) => setV(e.target.value)} onBlur=${commit}
    onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} /><span>€</span></div>`;
}

export function ObiettiviBeni({ anno }) {
  const data = useData();
  const r = useMemo(() => riepilogoBeni(data.pratiche, anno), [data.pratiche, anno]);
  const ob = (cat) => data.obiettivi_beni.find((o) => o.anno === anno && o.categoria === cat)?.importo ?? null;
  const obiettivo = ob('');
  const [aggiunti, setAggiunti] = useState([]);
  useEffect(() => setAggiunti([]), [anno]);
  if (!anno) return html`<${BeniTuttiGliAnni} />`;

  const righe = CATEGORIE_BENE
    .filter((c) => r.settori.has(c) || ob(c) !== null || aggiunti.includes(c))
    .map((c) => ({ nome: c, firmato: 0, lavorazione: 0, prec: 0, ...r.settori.get(c), obiettivo: ob(c) }))
    .sort((a, b) => (b.obiettivo ?? 0) - (a.obiettivo ?? 0) || b.firmato - a.firmato || b.prec - a.prec);
  const altri = CATEGORIE_BENE.filter((c) => !righe.some((x) => x.nome === c));
  const sommaSettori = righe.reduce((s, x) => s + (x.obiettivo ?? 0), 0);
  const crescita = r.prec > 0 ? (r.firmato - r.prec) / r.prec : null;

  return html`
    <div class="stats">
      <div class="stat card goal-card">
        <div class="stat-main"><span class="stat-label">Obiettivo valore beni ${anno}</span>
          <${InlineEuro} label="Obiettivo valore beni" value=${obiettivo} onSave=${(v) => saveObiettivoBeni(anno, '', v)} placeholder="Es. 2.500.000" />
          <${Meter} value=${r.firmato} max=${obiettivo ?? 0} />
          <span class="stat-sub">${obiettivo ? `${perc(r.firmato, obiettivo)} raggiunto` : 'Scrivi l\'obiettivo e premi Invio'}</span></div>
      </div>
      <${StatCard} label="Beni firmati" value=${eur(r.firmato, false)} sub=${obiettivo ? (r.firmato >= obiettivo ? `Obiettivo superato di ${eur(r.firmato - obiettivo, false)}` : `Mancano ${eur(obiettivo - r.firmato, false)}`) : 'Valore dei beni delle pratiche firmate'} icon="pen" accent="blue" />
      <${StatCard} label="In lavorazione" value=${eur(r.lavorazione, false)} sub=${obiettivo ? `Chiudendole tutte arrivi al ${perc(r.firmato + r.lavorazione, obiettivo)}` : 'Pratiche non ancora firmate'} icon="trend" accent="orange" />
      <${StatCard} label=${`Firmato ${anno - 1}`} value=${eur(r.prec, false)} sub=${crescita === null ? 'Nessun bene firmato' : `Nel ${anno} finora ${crescita >= 0 ? '▲ +' : '▼ '}${Math.round(crescita * 100)}%`} icon="history" />
    </div>

    <div class="card">
      <div class="card-head"><h2>Andamento ${anno}</h2><small class="muted">Valore dei beni firmati, sommato mese dopo mese</small></div>
      <${CumulatoChart} mesi=${r.mesi} obiettivo=${obiettivo ?? 0} anno=${anno} />
      ${r.senzaMese.firmato + r.senzaMese.lavorazione > 0 && html`<p class="muted small">${eur(r.senzaMese.firmato + r.senzaMese.lavorazione, false)} di pratiche senza mese di competenza contano nei totali ma non nel grafico.</p>`}
    </div>

    <div class="card table-card">
      <div class="card-head"><h2>Obiettivi per settore</h2>
        ${altri.length > 0 && html`<${Select} value="" onInput=${(v) => v && setAggiunti([...aggiunti, v])} class="input narrow" placeholder="+ Aggiungi settore" options=${altri.map((c) => [c, c])} aria-label="Aggiungi un settore" />`}</div>
      ${righe.length ? html`<div class="table-scroll"><table class="table">
        <thead><tr><th>Settore</th><th class="r">${anno - 1}</th><th class="r">Firmato ${anno}</th><th class="r">In lavorazione</th><th class="r">Obiettivo</th><th class="w-meter">Avanzamento</th></tr></thead>
        <tbody>${righe.map((x) => html`<tr key=${x.nome}>
          <td><strong>${x.nome}</strong></td>
          <td class="r tab muted">${x.prec ? eur(x.prec, false) : '—'}</td>
          <td class="r tab">${eur(x.firmato, false)}</td>
          <td class="r tab muted">${x.lavorazione ? eur(x.lavorazione, false) : '—'}</td>
          <td class="r"><${InlineEuro} label=${`Obiettivo ${x.nome}`} value=${x.obiettivo} onSave=${(v) => saveObiettivoBeni(anno, x.nome, v)} placeholder="—" /></td>
          <td>${x.obiettivo ? html`<div class="meter-row"><${Meter} value=${x.firmato} max=${x.obiettivo} /><span class="tab">${perc(x.firmato, x.obiettivo)}</span></div>` : html`<span class="muted small">Nessun obiettivo</span>`}</td>
        </tr>`)}</tbody>
      </table></div>
      ${sommaSettori > 0 && html`<p class="muted small pad-x">Somma degli obiettivi per settore: ${eur(sommaSettori, false)}${obiettivo ? ` · obiettivo totale ${eur(obiettivo, false)}` : ''}. Il settore di una pratica si ricava dalla tipologia di bene o si sceglie nella pratica.</p>`}`
      : html`<${Empty} icon="target" title="Nessun bene nel ${anno}">Aggiungi un settore per fissare un obiettivo.</${Empty}>`}
    </div>`;
}

/** Vista "Tutto": firmato e obiettivo di ogni anno. */
function BeniTuttiGliAnni() {
  const data = useData();
  const righe = useMemo(() => beniPerAnno(data.pratiche, data.obiettivi_beni), [data.pratiche, data.obiettivi_beni]);
  return html`<div class="card table-card">
    <div class="card-head"><h2>Valore beni per anno</h2><small class="muted">Scegli un anno per impostare gli obiettivi</small></div>
    <div class="table-scroll"><table class="table">
      <thead><tr><th>Anno</th><th class="r">Firmato</th><th class="r">In lavorazione</th><th class="r">Obiettivo</th><th class="w-meter">Avanzamento</th></tr></thead>
      <tbody>${righe.map((x) => html`<tr key=${x.anno}><td><strong>${x.anno}</strong></td><td class="r tab">${eur(x.firmato, false)}</td><td class="r tab muted">${eur(x.lavorazione, false)}</td>
        <td class="r tab">${x.obiettivo ? eur(x.obiettivo, false) : '—'}</td>
        <td>${x.obiettivo ? html`<div class="meter-row"><${Meter} value=${x.firmato} max=${x.obiettivo} /><span class="tab">${perc(x.firmato, x.obiettivo)}</span></div>` : html`<span class="muted small">—</span>`}</td></tr>`)}</tbody>
    </table></div>
  </div>`;
}

/**
 * Valore cumulato dei beni firmati (linea blu) contro il ritmo necessario per l'obiettivo (tratteggio grigio),
 * con la proiezione se si chiudono anche le pratiche in lavorazione (tratteggio arancio).
 */
function CumulatoChart({ mesi, obiettivo, anno }) {
  const wrap = useRef();
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const oggi = today();
  const annoCorrente = Number(oggi.slice(0, 4));
  // Nell'anno in corso la linea del firmato si ferma al mese attuale; negli anni futuri non c'è.
  const ultimo = anno < annoCorrente ? 12 : anno > annoCorrente ? 0 : Number(oggi.slice(5, 7));
  let f = 0, l = 0;
  const punti = mesi.map((m, i) => {
    f += m.firmato;
    l += m.lavorazione;
    return { i, nome: m.nome, firmato: f, conLavorazione: f + l, ritmo: (obiettivo * (i + 1)) / 12, visibile: i < ultimo };
  });
  const H = 260, padL = 56, padR = 16, padB = 26, padT = 18;
  const max = niceMax(Math.max(obiettivo, ...punti.map((p) => p.conLavorazione)));
  const plotW = width - padL - padR, plotH = H - padB - padT;
  const x = (i) => padL + (plotW * (i + 0.5)) / 12;
  const y = (v) => padT + plotH - (v / max) * plotH;
  const linea = (pts, k) => pts.map((p, j) => `${j ? 'L' : 'M'}${x(p.i)},${y(p[k])}`).join('');
  const vis = punti.filter((p) => p.visibile);
  const area = vis.length ? `${linea(vis, 'firmato')}L${x(vis.length - 1)},${y(0)}L${x(0)},${y(0)}Z` : '';
  const hasLav = punti.some((p) => p.conLavorazione > p.firmato);

  return html`<div class="chart" ref=${wrap}>
    <div class="chart-legend">
      <span><i class="sw blue"></i>Firmato</span>
      ${hasLav && html`<span><i class="sw line orange-line"></i>Con le pratiche in lavorazione</span>`}
      ${obiettivo > 0 && html`<span><i class="sw line"></i>Ritmo per l'obiettivo</span>`}
      <button class="btn ghost sm" onClick=${() => setAsTable(!asTable)} aria-pressed=${asTable}><${Icon} name=${asTable ? 'chart' : 'table'} />${asTable ? 'Grafico' : 'Tabella'}</button>
    </div>
    ${asTable ? html`<table class="table compact"><thead><tr><th>Mese</th><th class="r">Firmato (cumulato)</th><th class="r">Con in lavorazione</th><th class="r">Ritmo obiettivo</th></tr></thead>
      <tbody>${punti.map((p) => html`<tr><td>${p.nome}</td><td class="r">${p.visibile ? eur(p.firmato, false) : '—'}</td><td class="r">${eur(p.conLavorazione, false)}</td><td class="r">${obiettivo ? eur(p.ritmo, false) : '—'}</td></tr>`)}</tbody></table>`
    : html`<svg width=${width} height=${H} role="img" aria-label=${`Valore cumulato dei beni firmati nel ${anno}${obiettivo ? ` rispetto all'obiettivo di ${eur(obiettivo, false)}` : ''}`}>
      ${[0, 0.25, 0.5, 0.75, 1].map((t) => html`<g><line x1=${padL} x2=${width - padR} y1=${y(t * max)} y2=${y(t * max)} class="grid" /><text x=${padL - 8} y=${y(t * max) + 4} class="tick" text-anchor="end">${t ? breve(t * max) : '0'}</text></g>`)}
      ${obiettivo > 0 && html`<line x1=${padL} x2=${width - padR} y1=${y(obiettivo)} y2=${y(obiettivo)} class="goal-line" />
        <text x=${width - padR} y=${y(obiettivo) - 6} text-anchor="end" class="goal-label">Obiettivo ${breve(obiettivo)}</text>
        <path d=${linea(punti, 'ritmo')} class="target" fill="none" />`}
      ${hasLav && html`<path d=${linea(punti, 'conLavorazione')} class="proiezione" fill="none" />`}
      ${area && html`<path d=${area} fill="#257de0" opacity="0.1" />`}
      ${vis.length > 0 && html`<path d=${linea(vis, 'firmato')} fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round" />`}
      ${vis.map((p, i) => html`<circle cx=${x(i)} cy=${y(p.firmato)} r=${hover === i ? 5 : 4} fill="#257de0" stroke="#fff" stroke-width="2" />`)}
      ${hover !== null && html`<line x1=${x(hover)} x2=${x(hover)} y1=${padT} y2=${padT + plotH} class="crosshair" />`}
      ${mesi.map((m, i) => html`<g>
        <text x=${x(i)} y=${H - 6} class="tick" text-anchor="middle">${m.nome.slice(0, 3)}</text>
        <rect x=${padL + (plotW * i) / 12} y=${padT} width=${plotW / 12} height=${plotH} fill="transparent" tabindex="0"
          aria-label=${`${m.nome}: firmato ${eur(punti[i].firmato, false)}${obiettivo ? `, ritmo obiettivo ${eur(punti[i].ritmo, false)}` : ''}`}
          onPointerEnter=${() => setHover(i)} onPointerLeave=${() => setHover(null)} onFocus=${() => setHover(i)} onBlur=${() => setHover(null)} />
      </g>`)}
    </svg>`}
    ${!asTable && hover !== null && html`<div class="tooltip wide" style=${`left:${Math.min(width - 260, Math.max(0, x(hover) - 125))}px`}>
      <div class="tt-title">Fino a ${mesi[hover].nome.toLowerCase()}</div>
      ${punti[hover].visibile && html`<div><i class="key blue"></i><strong>${eur(punti[hover].firmato, false)}</strong> firmato</div>`}
      ${hasLav && html`<div><i class="key orange"></i><strong>${eur(punti[hover].conLavorazione, false)}</strong> con in lavorazione</div>`}
      ${obiettivo > 0 && html`<div><i class="key gray"></i><strong>${eur(punti[hover].ritmo, false)}</strong> ritmo per l'obiettivo</div>`}
      ${obiettivo > 0 && punti[hover].visibile && html`<div class=${punti[hover].firmato >= punti[hover].ritmo ? 'pos' : 'neg'}>${punti[hover].firmato >= punti[hover].ritmo ? 'Avanti' : 'Indietro'} di ${eur(Math.abs(punti[hover].firmato - punti[hover].ritmo), false)}</div>`}
    </div>`}
  </div>`;
}
