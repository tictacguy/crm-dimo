import { html, useState, useMemo, useRef, useEffect } from '/vendor/preact.js';
import { Icon, PageHead, StatCard, Segmented, Empty, eur, niceMax, tickFmt, colPath } from '../ui.js';
import { useData, derived } from '../store.js';
import { analisiProvvigioni, analisiBeni, chiaveFornitore, competenza, FONTI } from '../calc.js';

// Palette categoriale (ordine fisso): blu, arancio, acqua, giallo.
const QUOTE = [
  { key: 'tu', label: 'Tu', color: '#257de0' },
  { key: 'mercurio', label: 'Mercurio', color: '#f47230' },
  { key: 'uninet', label: 'Uninet', color: '#00b894' },
  { key: 'segnalatore', label: 'Segnalatori (NLT)', color: '#f2a600', dark: true },
];
const SEMPRE = ['leasing', 'polizze', 'sabatini', 'iperammortamento'];
const pctOf = (v, tot) => (tot > 0 ? `${Math.round((v / tot) * 100)}%` : '—');

export function Analisi() {
  const data = useData();
  const d = derived();
  const anni = useMemo(() => [...new Set([...data.pratiche.map((p) => competenza(p).anno), new Date().getFullYear()].filter(Boolean))].sort((a, b) => b - a), [data.pratiche]);
  const [anno, setAnno] = useState(new Date().getFullYear());
  const [base, setBase] = useState('firmato');
  const a = useMemo(() => analisiProvvigioni(data.pratiche, d.extraBy, { anno: anno || undefined, base }), [data, anno, base]);
  const quote = QUOTE.map((q) => ({ ...q, v: q.key === 'tu' ? a.tu : a.tot[q.key] })).filter((q) => q.key !== 'segnalatore' || q.v > 0);
  const fonti = FONTI.filter(([k]) => SEMPRE.includes(k) || a.tot[k] > 0).map(([k, label]) => ({ k, label, v: a.tot[k] })).sort((x, y) => y.v - x.v);
  const periodo = anno ? `nel ${anno}` : 'in totale';
  const beni = useMemo(() => analisiBeni(data.pratiche, { anno: anno || undefined, base }), [data.pratiche, anno, base]);

  return html`<div class="page">
    <${PageHead} icon="pie" crumb="Analisi" title="Analisi provvigioni" sub="Da dove arrivano le tue provvigioni e quanto resta a Mercurio e Uninet"
      actions=${html`<${Segmented} value=${base} onInput=${setBase} options=${[['firmato', 'Firmato'], ['pipeline', 'Firmato + in lavorazione']]} />
        <label class="date-chip"><${Icon} name="calendar" /><select value=${anno} onChange=${(e) => setAnno(Number(e.target.value))} aria-label="Anno">${anni.map((y) => html`<option value=${y}>Anno ${y}</option>`)}<option value="0">Tutto</option></select></label>`} />

    <div class="stats">
      <${StatCard} label=${`Hai generato ${periodo}`} value=${eur(a.tu, false)} sub=${`${a.pratiche} pratiche · ${pctOf(a.tu, a.lordo)} del totale`} icon="wallet" accent="blue" />
      <${StatCard} label="Lasciato a Mercurio" value=${eur(a.tot.mercurio, false)} sub=${`${pctOf(a.tot.mercurio, a.lordo)} del totale`} icon="building" accent="orange" />
      <${StatCard} label="Lasciato a Uninet" value=${eur(a.tot.uninet, false)} sub=${`${pctOf(a.tot.uninet, a.lordo)} del totale`} icon="bank" />
      <${StatCard} label="Provvigioni totali generate" value=${eur(a.lordo, false)} sub=${a.tot.segnalatore > 0 ? `di cui ${eur(a.tot.segnalatore, false)} ai segnalatori` : 'tu + Mercurio + Uninet'} icon="trend" />
    </div>

    ${a.pratiche === 0 ? html`<div class="card pad"><${Empty} icon="pie" title="Nessuna pratica nel periodo">${base === 'firmato' ? 'Prova "Firmato + in lavorazione" o un altro anno.' : 'Scegli un altro anno.'}</${Empty}></div>` : html`
    <div class="grid-2 even">
      <div class="card">
        <div class="card-head"><h2>Le tue provvigioni per fonte</h2><small class="muted">Quota agente</small></div>
        <div class="bars fonti" role="list">${fonti.map((f) => html`<div class="hbar" role="listitem" aria-label=${`${f.label}: ${eur(f.v)}`}>
          <span class="hbar-label">${f.label}</span>
          <span class="hbar-track"><span style=${`width:${fonti[0].v > 0 ? (f.v / fonti[0].v) * 100 : 0}%`}></span></span>
          <span class="tab hbar-val">${eur(f.v, false)}<small class="muted"> ${pctOf(f.v, a.tu)}</small></span>
        </div>`)}</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Come si divide il totale</h2><small class="muted">${eur(a.lordo, false)}</small></div>
        <div class="segbar" role="img" aria-label=${quote.map((q) => `${q.label} ${eur(q.v)}`).join(', ')}>
          ${quote.filter((q) => q.v > 0).map((q) => html`<span style=${`flex:${q.v};background:${q.color};color:${q.dark ? '#0b0b0b' : '#fff'}`} title=${`${q.label}: ${eur(q.v)}`}>${q.v / a.lordo >= 0.09 ? pctOf(q.v, a.lordo) : ''}</span>`)}
        </div>
        <div class="seg-legend">${quote.map((q) => html`<div><i class="sw" style=${`background:${q.color}`}></i><span>${q.label}</span><strong class="tab">${eur(q.v, false)}</strong><small class="muted tab">${pctOf(q.v, a.lordo)}</small></div>`)}</div>
        <p class="muted small">Uninet: 1.000 € → Mercurio 700 € → tu 490 € (leasing, Sabatini, Iperammortamento, tutte le banche tranne IFIS). Mercurio: 1.000 € → tu 700 € (polizze, Banca IFIS).</p>
      </div>
    </div>

    <${Beni} beni=${beni} anno=${anno} base=${base} periodo=${periodo} />

    ${anno ? html`<div class="card">
      <div class="card-head"><h2>Mese per mese</h2><small class="muted">Quanto è andato a te, a Mercurio e a Uninet</small></div>
      <${StackedColumns} mesi=${a.mesi.map((m) => ({ ...m, tu: FONTI.reduce((s, [k]) => s + m[k], 0) }))} series=${quote} fonti=${fonti} />
    </div>` : null}`}
  </div>`;
}

/** Variazione sull'anno precedente: verde se cresce, rossa se cala, "nuovo" se l'anno prima non c'era. */
function Delta({ g, anno }) {
  if (!anno) return null;
  if (!g.prec) return html`<span class="delta new" title=${`Nessuna pratica nel ${anno - 1}`}>nuovo</span>`;
  const d = (g.valore - g.prec) / g.prec;
  const t = `${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}%`;
  return html`<span class=${`delta ${d >= 0 ? 'up' : 'down'}`} title=${`${anno - 1}: ${eur(g.prec, false)}`}>${t}</span>`;
}

/** Barre orizzontali per settore o fornitore: valore dei beni, numero di pratiche e confronto con l'anno prima. */
function BarreBeni({ righe, anno, max = 10, link }) {
  const [tutte, setTutte] = useState(false);
  const top = righe[0]?.valore || 0;
  const visibili = tutte ? righe : righe.slice(0, max);
  return html`<div class="bars fonti beni" role="list">
    ${visibili.map((g) => html`<div class="hbar" role="listitem" aria-label=${`${g.nome}: ${eur(g.valore)}, ${g.n} pratiche`}>
      <span class="hbar-label" title=${g.nome}>${link && g.nome !== 'Non indicato' ? html`<a href=${link(g)}>${g.nome}</a>` : g.nome}</span>
      <span class="hbar-track"><span style=${`width:${top > 0 ? (g.valore / top) * 100 : 0}%`}></span></span>
      <span class="tab hbar-val">${eur(g.valore, false)}<${Delta} g=${g} anno=${anno} /><small class="muted block">${g.n} ${g.n === 1 ? 'pratica' : 'pratiche'}</small></span>
    </div>`)}
    ${righe.length > max && html`<button class="btn ghost sm" onClick=${() => setTutte(!tutte)}>${tutte ? 'Mostra meno' : `Mostra tutti (${righe.length})`}</button>`}
  </div>`;
}

function Beni({ beni, anno, base, periodo }) {
  const data = useData();
  const schede = useMemo(() => new Map(data.fornitori.map((f) => [chiaveFornitore(f.ragione_sociale), f.id])), [data.fornitori]);
  const linkFornitore = (g) => (schede.has(chiaveFornitore(g.nome)) ? `#/fornitori/${schede.get(chiaveFornitore(g.nome))}` : `#/fornitori/nuovo?nome=${encodeURIComponent(g.nome)}`);
  const cosa = base === 'firmato' ? 'firmati' : 'firmati e in lavorazione';
  const obiettivo = data.obiettivi_beni.find((o) => o.anno === anno && o.categoria === '')?.importo;
  if (!beni.pratiche) return null;
  return html`<div class="card">
    <div class="card-head"><h2>Beni ${cosa} ${periodo}</h2><small class="muted">${anno ? `Variazione rispetto al ${anno - 1}` : 'Escluse perse e bocciate'}</small></div>
    <div class="beni-tot"><span class="riepilogo-tot tab">${eur(beni.valore, false)}</span><span class="muted">${beni.pratiche} pratiche · valore medio ${eur(beni.valore / beni.pratiche, false)}</span>
      ${anno && base === 'firmato' ? html`<a class="link beni-goal" href="#/obiettivi?vista=beni">${obiettivo ? `Obiettivo ${eur(obiettivo, false)} · ${Math.round((beni.valore / obiettivo) * 100)}% raggiunto` : 'Imposta un obiettivo sul valore dei beni'} →</a>` : null}</div>
    <div class="grid-2 even">
      <div><h3 class="sub-h">Per settore</h3><${BarreBeni} righe=${beni.categorie} anno=${anno} /></div>
      <div><h3 class="sub-h">Per fornitore</h3><${BarreBeni} righe=${beni.fornitori} anno=${anno} max=${8} link=${linkFornitore} /></div>
    </div>
    <p class="muted small">Il settore si ricava dalla tipologia di bene della pratica; se non è giusto puoi sceglierlo nella pratica (campo "Settore del bene").</p>
  </div>`;
}

/** Colonne impilate per mese (una serie per quota), con tooltip e vista tabella. */
function StackedColumns({ mesi, series, fonti }) {
  const wrap = useRef();
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const H = 240, padL = 44, padB = 26, padT = 14;
  const tot = (m) => series.reduce((s, q) => s + m[q.key], 0);
  const max = niceMax(Math.max(...mesi.map(tot)));
  const plotW = width - padL - 8, plotH = H - padB - padT;
  const band = plotW / mesi.length;
  const bw = Math.min(24, band * 0.5);
  const y = (v) => padT + plotH - (v / max) * plotH;

  return html`<div class="chart" ref=${wrap}>
    <div class="chart-legend">
      ${series.map((q) => html`<span><i class="sw" style=${`background:${q.color}`}></i>${q.label}</span>`)}
      <button class="btn ghost sm" onClick=${() => setAsTable(!asTable)} aria-pressed=${asTable}><${Icon} name=${asTable ? 'chart' : 'table'} />${asTable ? 'Grafico' : 'Tabella'}</button>
    </div>
    ${asTable ? html`<div class="table-scroll"><table class="table compact">
      <thead><tr><th>Mese</th>${fonti.map((f) => html`<th class="r">${f.label.replace('Provvigioni ', '')}</th>`)}${series.map((q) => html`<th class="r">${q.label}</th>`)}</tr></thead>
      <tbody>${mesi.map((m) => html`<tr><td>${m.nome}</td>${fonti.map((f) => html`<td class="r tab">${eur(m[f.k])}</td>`)}${series.map((q) => html`<td class="r tab"><strong>${eur(m[q.key])}</strong></td>`)}</tr>`)}</tbody>
    </table></div>`
    : html`<svg width=${width} height=${H} role="img" aria-label="Provvigioni per mese divise tra te, Mercurio e Uninet">
      ${[0, 0.25, 0.5, 0.75, 1].map((t) => html`<g><line x1=${padL} x2=${width - 8} y1=${y(t * max)} y2=${y(t * max)} class="grid" /><text x=${padL - 8} y=${y(t * max) + 4} class="tick" text-anchor="end">${tickFmt(t * max, max)}</text></g>`)}
      ${mesi.map((m, i) => {
        const cx = padL + band * i + band / 2, x = cx - bw / 2;
        let acc = 0;
        const visible = series.filter((q) => m[q.key] > 0);
        return html`<g class=${`col ${hover === i ? 'on' : ''}`}>
          ${visible.map((q, k) => {
            const h = (m[q.key] / max) * plotH;
            const top = y(acc + m[q.key]);
            acc += m[q.key];
            // 1,5 px di stacco tra un segmento e quello sotto.
            return html`<path d=${colPath(x, top, bw, Math.max(0, h - (k > 0 ? 1.5 : 0)), k === visible.length - 1)} fill=${q.color} />`;
          })}
          <text x=${cx} y=${H - 6} class="tick" text-anchor="middle">${m.nome.slice(0, 3)}</text>
          <rect x=${padL + band * i} y=${padT} width=${band} height=${plotH} fill="transparent" tabindex="0"
            aria-label=${`${m.nome}: ${series.map((q) => `${q.label} ${eur(m[q.key])}`).join(', ')}`}
            onPointerEnter=${() => setHover(i)} onPointerLeave=${() => setHover(null)} onFocus=${() => setHover(i)} onBlur=${() => setHover(null)} />
        </g>`;
      })}
    </svg>`}
    ${!asTable && hover !== null && html`<div class="tooltip" style=${`left:${Math.min(width - 170, Math.max(0, padL + band * hover + band / 2 - 80))}px`}>
      <div class="tt-title">${mesi[hover].nome} · ${eur(tot(mesi[hover]), false)}</div>
      ${[...series].reverse().map((q) => html`<div><i class="key" style=${`border-color:${q.color}`}></i><strong>${eur(mesi[hover][q.key])}</strong> ${q.label}</div>`)}
    </div>`}
  </div>`;
}
