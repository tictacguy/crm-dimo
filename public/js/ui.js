import { html, useState, useEffect, useRef, useMemo } from '/vendor/preact.js';

// ---------- Formattazione ----------
const eurFmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur0Fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
export const eur = (v, dec = true) => (v === null || v === undefined || v === '' ? '—' : (dec ? eurFmt : eur0Fmt).format(Number(v)));
export const num = (v) => (v === null || v === undefined || v === '' ? '—' : numFmt.format(Number(v)));
export const pct = (v) => (v === null || v === undefined || v === '' ? '—' : `${numFmt.format(Number(v) * 100)}%`);
export const fdate = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—');
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** "oggi", "ieri", "3 giorni fa", "2 mesi fa" a partire da una data ISO (giorno). */
export function ago(iso, oggi = today()) {
  if (!iso) return 'mai';
  const d = Math.round((Date.parse(oggi) - Date.parse(iso.slice(0, 10))) / 86400000);
  if (d <= 0) return 'oggi';
  if (d === 1) return 'ieri';
  if (d < 31) return `${d} giorni fa`;
  if (d < 365) return `${Math.round(d / 30)} ${Math.round(d / 30) === 1 ? 'mese' : 'mesi'} fa`;
  return `${Math.round(d / 365)} ${Math.round(d / 365) === 1 ? 'anno' : 'anni'} fa`;
}
export const fsize = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${numFmt.format(Math.round(b / 102.4) / 10)} KB` : `${numFmt.format(Math.round(b / 104857.6) / 10)} MB`);

/** Markdown minimo per le risposte dell'assistente: tutto il testo viene prima "escapato". */
export function markdown(src) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(l);
      i += 2;
      const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
      i--;
      out.push(`<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d/.test(l);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
      i--;
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
    } else if (/^#{1,4}\s/.test(l)) out.push(`<p><strong>${inline(l.replace(/^#+\s*/, ''))}</strong></p>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('');
}
export const initials = (s) => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// ---------- Icone (stile Lucide) ----------
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  bank: '<path d="M3 22h18"/><path d="M6 18v-7"/><path d="M10 18v-7"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M12 2 20 7H4z"/>',
  calc: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M8 10h.01"/><path d="M12 10h.01"/><path d="M16 10h.01"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  updown: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  pie: '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
  note: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
};

export const Icon = ({ name, size = 16, class: cls = '' }) =>
  html`<svg class=${`icon ${cls}`} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[name] || '' }} />`;

// ---------- Toast ----------
let toastSetter = null;
const MAX_TOAST = 3;
/** Notifica breve: al massimo 3 visibili (le più vecchie escono), ognuna sparisce da sola; gli errori restano un po' di più. */
export function toast(msg, kind = 'ok') {
  if (!toastSetter) return;
  const id = Math.random();
  toastSetter((t) => [...t, { id, msg, kind }].slice(-MAX_TOAST));
  setTimeout(() => toastSetter?.((t) => t.filter((x) => x.id !== id)), kind === 'ok' ? 2000 : 3500);
}
export function Toasts() {
  const [items, setItems] = useState([]);
  toastSetter = setItems;
  return html`<div class="toasts" role="status" aria-live="polite">
    ${items.map((t) => html`<div key=${t.id} class=${`toast ${t.kind}`}><${Icon} name=${t.kind === 'ok' ? 'check' : 'alert'} />${t.msg}</div>`)}
  </div>`;
}

// ---------- Overlay (drawer / modal) ----------
export function Drawer({ title, subtitle, onClose, children, footer, wide }) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return html`<div class="overlay" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <aside class=${`drawer ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <header class="drawer-head">
        <div><h2>${title}</h2>${subtitle && html`<p class="muted">${subtitle}</p>`}</div>
        <button class="icon-btn" onClick=${onClose} aria-label="Chiudi"><${Icon} name="x" /></button>
      </header>
      <div class="drawer-body">${children}</div>
      ${footer && html`<footer class="drawer-foot">${footer}</footer>`}
    </aside>
  </div>`;
}

export function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return html`<div class="overlay center" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div class="modal" role="dialog" aria-modal="true" aria-label=${title}>
      <header class="drawer-head"><h2>${title}</h2><button class="icon-btn" onClick=${onClose} aria-label="Chiudi"><${Icon} name="x" /></button></header>
      <div class="modal-body">${children}</div>
      ${footer && html`<footer class="drawer-foot">${footer}</footer>`}
    </div>
  </div>`;
}

// ---------- Campi form ----------
let fid = 0;
const useId = () => useMemo(() => `f${++fid}`, []);

export function Field({ label, children, span, hint }) {
  return html`<label class=${`field ${span ? `span-${span}` : ''}`}><span class="field-label">${label}</span>${children}${hint && html`<small class="muted">${hint}</small>`}</label>`;
}

export const TextInput = ({ value, onInput, ...p }) => html`<input class="input" value=${value ?? ''} onInput=${(e) => onInput(e.target.value)} ...${p} />`;
export const TextArea = ({ value, onInput, rows = 3, ...p }) => html`<textarea class="input" rows=${rows} value=${value ?? ''} onInput=${(e) => onInput(e.target.value)} ...${p} />`;
export const DateInput = ({ value, onInput }) => html`<input class="input" type="date" value=${value ?? ''} onInput=${(e) => onInput(e.target.value || null)} />`;

export function NumInput({ value, onInput, step = 'any', suffix, ...p }) {
  const input = html`<input class="input num" type="number" step=${step} value=${value ?? ''} onInput=${(e) => onInput(e.target.value === '' ? null : Number(e.target.value))} ...${p} />`;
  return suffix ? html`<div class="input-suffix">${input}<span>${suffix}</span></div>` : input;
}

/** Percentuale salvata come frazione (0.02) e mostrata come 2. */
export function PctInput({ value, onInput, ...p }) {
  const shown = value === null || value === undefined ? '' : Number((value * 100).toFixed(4));
  return html`<div class="input-suffix"><input class="input num" type="number" step="any" value=${shown} onInput=${(e) => onInput(e.target.value === '' ? null : Number(e.target.value) / 100)} ...${p} /><span>%</span></div>`;
}

export const Select = ({ value, onInput, options, placeholder = '—', ...p }) => html`<select class="input" value=${value ?? ''} onChange=${(e) => onInput(e.target.value || null)} ...${p}>
  ${placeholder !== false && html`<option value="">${placeholder}</option>`}
  ${options.map(([v, l]) => html`<option value=${v}>${l}</option>`)}
</select>`;

/** Sì / No / non indicato */
export const YesNo = ({ value, onInput }) => html`<div class="seg">
  ${[[1, 'Sì'], [0, 'No']].map(([v, l]) => html`<button type="button" class=${value === v ? 'on' : ''} onClick=${() => onInput(value === v ? null : v)}>${l}</button>`)}
</div>`;

export const Segmented = ({ value, onInput, options }) => html`<div class="seg">
  ${options.map(([v, l]) => html`<button type="button" class=${value === v ? 'on' : ''} onClick=${() => onInput(v)}>${l}</button>`)}
</div>`;

/** Combobox con ricerca per scegliere un elemento da una lista lunga (es. clienti). */
export function Combo({ value, onInput, items, placeholder = 'Cerca…', onCreate }) {
  const id = useId();
  const current = items.find((i) => i.id === value);
  const [q, setQ] = useState(null);
  const [active, setActive] = useState(0);
  const open = q !== null;
  const list = useMemo(() => {
    if (!open) return [];
    const nq = norm(q);
    return items.filter((i) => norm(i.label).includes(nq)).slice(0, 40);
  }, [q, items]);
  const pick = (i) => {
    onInput(i ? i.id : null);
    setQ(null);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === 'Enter' && open) { e.preventDefault(); if (list[active]) pick(list[active]); else if (onCreate && q) { onCreate(q); setQ(null); } }
    if (e.key === 'Escape' && open) { e.stopPropagation(); setQ(null); }
  };
  return html`<div class="combo">
    <input class="input" role="combobox" aria-expanded=${open} aria-controls=${id} placeholder=${placeholder}
      value=${open ? q : current?.label ?? ''} onFocus=${(e) => { setQ(''); setActive(0); }} onInput=${(e) => { setQ(e.target.value); setActive(0); }}
      onBlur=${() => setTimeout(() => setQ(null), 150)} onKeyDown=${onKey} />
    ${open && html`<ul class="combo-list" id=${id} role="listbox">
      ${list.map((i, k) => html`<li role="option" aria-selected=${k === active} class=${k === active ? 'active' : ''} onMouseDown=${(e) => { e.preventDefault(); pick(i); }}>${i.label}${i.sub && html`<small class="muted"> · ${i.sub}</small>`}</li>`)}
      ${onCreate && q && html`<li class="create" onMouseDown=${(e) => { e.preventDefault(); onCreate(q); setQ(null); }}><${Icon} name="plus" /> Crea “${q}”</li>`}
      ${!list.length && !(onCreate && q) && html`<li class="muted">Nessun risultato</li>`}
    </ul>`}
  </div>`;
}

/** Esito della pratica: menu a tendina colorato in base allo stato. */
export const StatoPicker = ({ value, onInput, options }) => html`<select class=${`input stato-select s-${value}`} value=${value} onChange=${(e) => onInput(e.target.value)} aria-label="Esito pratica">
  ${options.map(([v, l]) => html`<option value=${v} class=${`s-${v}`}>${l}</option>`)}
</select>`;

/** Più valori (telefoni, email) salvati come testo separato da "a capo", con "+" per aggiungerne. */
export function MultiInput({ value, onInput, type = 'text', placeholder, addLabel = 'Aggiungi' }) {
  const items = String(value ?? '').split('\n');
  const commit = (list) => onInput(list.join('\n').replace(/\n+$/, '') || null);
  return html`<div class="multi">
    ${items.map((v, i) => html`<div class="multi-row" key=${i}>
      <input class="input" type=${type} value=${v} placeholder=${placeholder} onInput=${(e) => commit(items.map((x, j) => (j === i ? e.target.value : x)))} />
      ${items.length > 1 && html`<button type="button" class="icon-btn" onClick=${() => commit(items.filter((_, j) => j !== i))} aria-label="Rimuovi"><${Icon} name="x" /></button>`}
    </div>`)}
    <button type="button" class="btn ghost sm multi-add" onClick=${() => onInput(`${items.join('\n')}\n`)}><${Icon} name="plus" />${addLabel}</button>
  </div>`;
}

// ---------- Elementi ----------
export const Badge = ({ kind, children }) => html`<span class=${`badge ${kind || ''}`}><i></i>${children}</span>`;

export function StatCard({ label, value, sub, icon, accent }) {
  return html`<div class="stat card">
    <div class="stat-main">
      <span class="stat-label">${label}</span>
      <strong class="stat-value">${value}</strong>
      ${sub && html`<span class="stat-sub">${sub}</span>`}
    </div>
    <div class=${`stat-art ${accent || ''}`}><${Icon} name=${icon} size=${26} /></div>
  </div>`;
}

export const Empty = ({ icon = 'folder', title, children }) => html`<div class="empty"><${Icon} name=${icon} size=${28} /><strong>${title}</strong>${children && html`<p class="muted">${children}</p>`}</div>`;

export function Meter({ value, max }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return html`<div class="meter" role="meter" aria-valuemin="0" aria-valuemax=${max} aria-valuenow=${value}><div style=${`width:${p}%`}></div></div>`;
}

// ---------- Grafico a colonne mensile ----------
// Firmato (blu) + In lavorazione (arancio, tratteggiato) impilati; obiettivo come linea per mese.
export function niceMax(v) {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
export const tickFmt = (v, max) => (v === 0 ? '0' : max >= 10000 ? `${numFmt.format(Math.round(v / 100) / 10)}K` : numFmt.format(v));
export const colPath = (x, y, w, h, round) => {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  if (!round) return `M${x},${y + h}V${y}H${x + w}V${y + h}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

export function MonthChart({ mesi }) {
  const wrap = useRef();
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const H = 240, padL = 44, padB = 26, padT = 18;
  const max = niceMax(Math.max(...mesi.map((m) => Math.max(m.firmato + m.lavorazione, m.obiettivo))));
  const plotW = width - padL - 8, plotH = H - padB - padT;
  const band = plotW / mesi.length;
  const bw = Math.min(24, band * 0.5);
  const y = (v) => padT + plotH - (v / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const peak = mesi.reduce((b, m, i) => (m.firmato + m.lavorazione > (b === null ? 0 : mesi[b].firmato + mesi[b].lavorazione) ? i : b), null);

  return html`<div class="chart" ref=${wrap}>
    <div class="chart-legend">
      <span><i class="sw blue"></i>Firmato</span>
      <span><i class="sw orange hatch"></i>In lavorazione</span>
      <span><i class="sw line"></i>Obiettivo</span>
      <button class="btn ghost sm" onClick=${() => setAsTable(!asTable)} aria-pressed=${asTable}><${Icon} name=${asTable ? 'chart' : 'table'} />${asTable ? 'Grafico' : 'Tabella'}</button>
    </div>
    ${asTable ? html`<table class="table compact"><thead><tr><th>Mese</th><th class="r">Firmato</th><th class="r">In lavorazione</th><th class="r">Obiettivo</th></tr></thead>
      <tbody>${mesi.map((m) => html`<tr><td>${m.nome}</td><td class="r">${eur(m.firmato)}</td><td class="r">${eur(m.lavorazione)}</td><td class="r">${eur(m.obiettivo)}</td></tr>`)}</tbody></table>`
    : html`<svg width=${width} height=${H} role="img" aria-label="Provvigioni agente per mese: firmato, in lavorazione e obiettivo">
      <defs><pattern id="hatch-o" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fbd3bd" /><line x1="0" y1="0" x2="0" y2="6" stroke="#f47230" stroke-width="2.4" /></pattern></defs>
      ${ticks.map((t) => html`<g><line x1=${padL} x2=${width - 8} y1=${y(t)} y2=${y(t)} class="grid" /><text x=${padL - 8} y=${y(t) + 4} class="tick" text-anchor="end">${tickFmt(t, max)}</text></g>`)}
      ${mesi.map((m, i) => {
        const cx = padL + band * i + band / 2, x = cx - bw / 2;
        const hf = (m.firmato / max) * plotH, hl = (m.lavorazione / max) * plotH;
        const gap = hf > 0 && hl > 0 ? 2 : 0;
        return html`<g class=${`col ${hover === i ? 'on' : ''}`}>
          <path d=${colPath(x, y(m.firmato), bw, hf, hl <= 0)} fill="#257de0" />
          <path d=${colPath(x, y(m.firmato + m.lavorazione) - gap, bw, Math.max(0, hl - gap), true)} fill="url(#hatch-o)" />
          ${m.obiettivo > 0 && html`<line x1=${cx - band * 0.42} x2=${cx + band * 0.42} y1=${y(m.obiettivo)} y2=${y(m.obiettivo)} class="target" />`}
          ${i === peak && html`<text x=${cx} y=${y(m.firmato + m.lavorazione) - 6} class="peak" text-anchor="middle">${tickFmt(Math.round(m.firmato + m.lavorazione), 10000)}</text>`}
          <text x=${cx} y=${H - 6} class="tick" text-anchor="middle">${m.breve ?? m.nome.slice(0, 3)}</text>
          <rect x=${padL + band * i} y=${padT} width=${band} height=${plotH} fill="transparent" tabindex="0"
            aria-label=${`${m.nome}: firmato ${eur(m.firmato)}, in lavorazione ${eur(m.lavorazione)}, obiettivo ${eur(m.obiettivo)}`}
            onPointerEnter=${() => setHover(i)} onPointerLeave=${() => setHover(null)} onFocus=${() => setHover(i)} onBlur=${() => setHover(null)} />
        </g>`;
      })}
    </svg>`}
    ${!asTable && hover !== null && html`<div class="tooltip" style=${`left:${Math.min(width - 170, Math.max(0, padL + band * hover + band / 2 - 80))}px`}>
      <div class="tt-title">${mesi[hover].nome}</div>
      <div><i class="key blue"></i><strong>${eur(mesi[hover].firmato)}</strong> Firmato</div>
      <div><i class="key orange"></i><strong>${eur(mesi[hover].lavorazione)}</strong> In lavorazione</div>
      <div><i class="key gray"></i><strong>${eur(mesi[hover].obiettivo)}</strong> Obiettivo</div>
    </div>`}
  </div>`;
}

// ---------- Layout pagina e badge di stato ----------
export const PageHead = ({ icon, crumb, title, sub, actions }) => html`<header class="page-head">
  <div class="crumb"><${Icon} name=${icon} />${crumb}</div>
  <div class="title-row"><div><h1>${title}</h1>${sub && html`<p class="muted">${sub}</p>`}</div><div class="actions">${actions}</div></div>
</header>`;

const PRATICA_KIND = { in_attesa: 'warn', in_elaborazione: 'info', approvata: 'good', conclusa: 'done', bocciata: 'bad', persa: 'bad' };
const CLIENTE_KIND = { cliente: 'good', interessato: 'info', in_trattativa: 'info', al_momento_no: 'warn', non_interessato: 'bad', chiuso_perso: 'bad', cold_call: '', gatekeeping: '' };
export const praticaKind = (s) => PRATICA_KIND[s] || '';
export const clienteKind = (s) => CLIENTE_KIND[s] || '';
