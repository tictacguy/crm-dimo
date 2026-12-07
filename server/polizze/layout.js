// Estrae dal file .xlsx l'aspetto grafico di un foglio (colori, font, bordi, celle unite, larghezze,
// immagini, interruzioni di pagina) per mostrarlo nel CRM identico all'Excel.
import * as XLSX from 'xlsx';

const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Palette "indexed" di Excel (solo i colori usati comunemente).
const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF', '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99', '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];

function applyTint(hex, tint) {
  if (!tint) return hex;
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(...rgb), min = Math.min(...rgb);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rgb[0] ? (rgb[1] - rgb[2]) / d + (rgb[1] < rgb[2] ? 6 : 0) : max === rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0');
  };
  return `${f(0)}${f(8)}${f(4)}`;
}

/** Legge l'archivio .xlsx e prepara stili, tema e mappa fogli. */
export function openPackage(buf) {
  const zip = XLSX.CFB.read(buf, { type: 'buffer' });
  const file = (p) => {
    const e = XLSX.CFB.find(zip, `/${p.replace(/^\//, '')}`);
    return e ? Buffer.from(e.content) : null;
  };
  const text = (p) => file(p)?.toString('utf8') ?? '';
  const rels = (p) => {
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    const relPath = `${dir}/_rels/${p.slice(p.lastIndexOf('/') + 1)}.rels`.replace(/^\//, '');
    const out = {};
    for (const m of text(relPath).matchAll(/<Relationship [^>]*>/g)) {
      const a = attrs(m[0]);
      out[a.Id] = a.Target.startsWith('/') ? a.Target.slice(1) : resolve(dir, a.Target);
    }
    return out;
  };
  const resolve = (dir, target) => {
    const parts = (dir ? `${dir}/${target}` : target).split('/');
    const out = [];
    for (const p of parts) (p === '..' ? out.pop() : p !== '.' && out.push(p));
    return out.join('/');
  };

  // Tema: dk1, lt1, dk2, lt2, accent1-6 (gli indici 0-3 in Excel sono invertiti: lt1, dk1, lt2, dk2)
  const theme = [...text('xl/theme/theme1.xml').matchAll(/<a:(dk1|lt1|dk2|lt2|accent\d|hlink|folHlink)>.*?(?:srgbClr val="(\w+)"|lastClr="(\w+)")/gs)].map((m) => m[2] || m[3]);
  const themeIdx = [theme[1], theme[0], theme[3], theme[2], ...theme.slice(4)];
  const color = (a) => {
    if (!a) return null;
    let hex = null;
    if (a.rgb) hex = a.rgb.slice(-6);
    else if (a.theme !== undefined) hex = themeIdx[+a.theme];
    else if (a.indexed !== undefined) hex = INDEXED[+a.indexed] ?? null;
    if (!hex) return null;
    return `#${applyTint(hex, a.tint ? Number(a.tint) : 0)}`;
  };

  const styles = text('xl/styles.xml');
  const section = (tag) => styles.match(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 's'))?.[1] ?? '';
  const numFmts = Object.fromEntries([...section('numFmts').matchAll(/<numFmt [^>]*>/g)].map((m) => { const a = attrs(m[0]); return [a.numFmtId, unesc(a.formatCode)]; }));
  const fonts = [...section('fonts').matchAll(/<font>(.*?)<\/font>|<font\/>/gs)].map((m) => {
    const f = m[1] || '';
    const tag = (t) => f.match(new RegExp(`<${t}( [^>]*)?/?>`));
    const css = [];
    if (tag('b')) css.push('font-weight:700');
    if (tag('i')) css.push('font-style:italic');
    if (tag('u')) css.push('text-decoration:underline');
    if (tag('strike')) css.push('text-decoration:line-through');
    const sz = tag('sz') && attrs(tag('sz')[0]).val;
    if (sz) css.push(`font-size:${sz}pt`);
    const name = tag('name') && attrs(tag('name')[0]).val;
    if (name) css.push(`font-family:"${name}",Arial,sans-serif`);
    const c = tag('color') && color(attrs(tag('color')[0]));
    if (c) css.push(`color:${c}`);
    return css.join(';');
  });
  const fills = [...section('fills').matchAll(/<fill>(.*?)<\/fill>|<fill\/>/gs)].map((m) => {
    const f = m[1] || '';
    const pat = f.match(/<patternFill([^>]*)/);
    if (!pat || /patternType="none"/.test(pat[1]) || (!/patternType/.test(pat[1]) && !/fgColor/.test(f))) return '';
    const fg = f.match(/<fgColor [^>]*>/);
    const c = fg ? color(attrs(fg[0])) : null;
    return c ? `background:${c}` : '';
  });
  const BW = { thin: '1px solid', hair: '1px solid', medium: '2px solid', thick: '3px solid', dashed: '1px dashed', dotted: '1px dotted', double: '3px double', mediumDashed: '2px dashed', dashDot: '1px dashed', mediumDashDot: '2px dashed', dashDotDot: '1px dotted', slantDashDot: '2px dashed' };
  const borders = [...section('borders').matchAll(/<border(?: [^>]*)?>(.*?)<\/border>|<border\/>/gs)].map((m) => {
    const b = m[1] || '';
    return ['left', 'right', 'top', 'bottom'].map((side) => {
      const s = b.match(new RegExp(`<${side}( [^>]*)?(?:/>|>(.*?)</${side}>)`, 's'));
      if (!s || !s[1]) return '';
      const st = attrs(s[1]).style;
      if (!st || !BW[st]) return '';
      const c = s[2]?.match(/<color [^>]*>/) ? color(attrs(s[2].match(/<color [^>]*>/)[0])) : '#000000';
      return `border-${side}:${BW[st]} ${c || '#000'}`;
    }).filter(Boolean).join(';');
  });
  const xfs = [...section('cellXfs').matchAll(/<xf ([^>]*?)(?:\/>|>(.*?)<\/xf>)/gs)].map((m) => {
    const a = attrs(m[1]);
    const css = [fonts[+a.fontId || 0], fills[+a.fillId || 0], borders[+a.borderId || 0]].filter(Boolean);
    const al = m[2]?.match(/<alignment [^>]*>/);
    let wrap = false, h = null;
    if (al) {
      const x = attrs(al[0]);
      h = x.horizontal;
      if (h && h !== 'general') css.push(`text-align:${{ centerContinuous: 'center', distributed: 'justify', fill: 'left' }[h] || h}`);
      css.push(`vertical-align:${{ center: 'middle', top: 'top', bottom: 'bottom', distributed: 'middle', justify: 'middle' }[x.vertical] || 'bottom'}`);
      if (x.wrapText === '1') wrap = true;
      if (x.indent) css.push(`padding-left:${+x.indent * 9 + 2}px`);
    } else css.push('vertical-align:bottom');
    if (wrap) css.push('white-space:pre-wrap');
    return { css: css.join(';'), numFmt: numFmts[a.numFmtId] ?? BUILTIN_IT[a.numFmtId] ?? XLSX.SSF._table?.[+a.numFmtId] ?? 'General', h, wrap };
  });

  // Mappa nome foglio → file XML
  const wbRels = rels('xl/workbook.xml');
  const sheets = Object.fromEntries([...text('xl/workbook.xml').matchAll(/<sheet [^>]*>/g)].map((m) => { const a = attrs(m[0]); return [unesc(a.name), wbRels[a['r:id']]]; }));

  return { file, text, rels, xfs, sheets, color };
}

// Formati predefiniti di Excel che dipendono dalla lingua: versione italiana.
const BUILTIN_IT = { 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'dd/mm/yyyy hh:mm' };

const colPx = (w) => Math.round(w * 7 + 5);
const ptPx = (pt) => Math.round((pt * 4) / 3);

/** Formatta un valore come lo mostrerebbe Excel con il formato della cella (separatori italiani). */
export function formatValue(v, fmt) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'object' && v.code) return v.code;
  if (typeof v === 'boolean') return v ? 'VERO' : 'FALSO';
  if (typeof v === 'string') return v;
  if (!fmt || fmt === 'General') {
    const r = Math.round(v * 1e8) / 1e8;
    return String(r).replace('.', ',');
  }
  try {
    let out = XLSX.SSF.format(fmt, v);
    // SSF formatta all'americana: inverte i separatori per i formati numerici (non per le date).
    if (!/[dmyhs]/i.test(fmt.replace(/"[^"]*"|\[[^\]]*\]/g, ''))) out = out.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
    return out;
  } catch {
    return String(v);
  }
}

/**
 * Modello di un foglio pronto per essere disegnato come tabella HTML.
 * value(addr) restituisce il valore calcolato della cella.
 */
export function sheetLayout(pkg, wb, name, value, { range } = {}) {
  const path = pkg.sheets[name];
  const xml = pkg.text(path);
  const ws = wb.Sheets[name];
  const full = XLSX.utils.decode_range(range || ws['!ref'] || 'A1');

  const defW = Number(xml.match(/defaultColWidth="([\d.]+)"/)?.[1] ?? 8.43);
  const defH = Number(xml.match(/defaultRowHeight="([\d.]+)"/)?.[1] ?? 15);
  const colW = [], colHidden = [];
  for (const m of xml.matchAll(/<col [^>]*>/g)) {
    const a = attrs(m[0]);
    for (let c = +a.min - 1; c <= +a.max - 1; c++) { colW[c] = Number(a.width ?? defW); colHidden[c] = a.hidden === '1'; }
  }
  const rowH = [], rowHidden = [], cellStyle = {};
  for (const m of xml.matchAll(/<row ([^>]*?)(\/>|>(.*?)<\/row>)/gs)) {
    const a = attrs(m[1]);
    const r = +a.r - 1;
    if (a.ht) rowH[r] = +a.ht;
    if (a.hidden === '1') rowHidden[r] = true;
    for (const c of (m[3] || '').matchAll(/<c ([^>]*?)(?:\/>|>)/g)) {
      const ca = attrs(c[1]);
      if (ca.s) cellStyle[ca.r] = +ca.s;
    }
  }
  // Area utile: fino all'ultima riga/colonna con contenuto o stile visibile.
  let maxR = full.s.r, maxC = full.s.c;
  for (let r = full.s.r; r <= full.e.r; r++) for (let c = full.s.c; c <= full.e.c; c++) {
    const a = XLSX.utils.encode_cell({ r, c });
    const v = ws[a] ? value(a) : null;
    const st = cellStyle[a] !== undefined ? pkg.xfs[cellStyle[a]].css : '';
    if ((v !== null && v !== '' && v !== undefined) || /background|border/.test(st)) { maxR = Math.max(maxR, r); maxC = Math.max(maxC, c); }
  }
  // Le celle unite contano per intero (il !ref del foglio può fermarsi alla prima colonna dell'unione).
  const merges = (ws['!merges'] || []).filter((m) => m.s.r >= full.s.r && m.s.c >= full.s.c && m.s.r <= maxR && m.s.c <= maxC);
  for (const m of merges) { maxR = Math.max(maxR, range ? Math.min(m.e.r, full.e.r) : m.e.r); maxC = Math.max(maxC, range ? Math.min(m.e.c, full.e.c) : m.e.c); }
  const covered = new Set();
  const spans = {};
  for (const m of merges) {
    spans[`${m.s.r},${m.s.c}`] = { rs: m.e.r - m.s.r + 1, cs: m.e.c - m.s.c + 1 };
    for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(`${r},${c}`);
  }

  const styleIdx = new Map();
  const styles = [];
  const sid = (css) => {
    if (!styleIdx.has(css)) { styleIdx.set(css, styles.length); styles.push(css); }
    return styleIdx.get(css);
  };
  const cols = [];
  for (let c = full.s.c; c <= maxC; c++) cols.push(colHidden[c] ? 0 : colPx(colW[c] ?? defW));
  const rows = [];
  for (let r = full.s.r; r <= maxR; r++) {
    const cells = [];
    for (let c = full.s.c; c <= maxC; c++) {
      if (covered.has(`${r},${c}`)) continue;
      const a = XLSX.utils.encode_cell({ r, c });
      const xf = cellStyle[a] !== undefined ? pkg.xfs[cellStyle[a]] : null;
      const v = ws[a] ? value(a) : null;
      let t = formatValue(v, xf?.numFmt ?? ws[a]?.z);
      if (t === '#N/A' || t === '#VALUE!' || t === '#REF!' || t === '#DIV/0!' || t === '#NUM!') t = '';
      const cell = { c: c - full.s.c };
      if (t) cell.t = t;
      // Numeri allineati a destra come in Excel (se l'allineamento non è esplicito)
      let css = xf?.css ?? 'vertical-align:bottom';
      if (typeof v === 'number' && !xf?.h) css += ';text-align:right';
      if (t && t.includes('\n')) css += xf?.wrap ? ';white-space:pre-wrap' : ';white-space:pre';
      else if (xf && !xf.wrap && t) {
        css += ';white-space:nowrap';
        // Come in Excel il testo lungo continua nelle celle vuote alla sua destra.
        const next = XLSX.utils.encode_cell({ r, c: c + 1 });
        const nv = ws[next] ? value(next) : null;
        if (typeof v !== 'number' && !spans[`${r},${c}`] && (nv === null || nv === '') && c < maxC) css += ';overflow:visible';
      }
      if (css) cell.s = sid(css);
      const sp = spans[`${r},${c}`];
      if (sp) Object.assign(cell, sp.rs > 1 ? { rs: sp.rs } : {}, sp.cs > 1 ? { cs: sp.cs } : {});
      cells.push(cell);
    }
    rows.push({ h: rowHidden[r] ? 0 : ptPx(rowH[r] ?? defH), cells });
  }

  // Interruzioni di pagina manuali (indice riga dopo cui interrompere)
  const breaks = [...(xml.match(/<rowBreaks[^>]*>(.*?)<\/rowBreaks>/s)?.[1] ?? '').matchAll(/<brk ([^>]*)>/g)].map((m) => +(attrs(m[1]).id ?? 0)).filter((b) => b > full.s.r && b <= maxR).sort((a, b) => a - b);

  // Immagini (loghi) ancorate alle celle
  const images = [];
  const drawRel = xml.match(/<drawing r:id="(\w+)"/)?.[1];
  if (drawRel) {
    const dPath = pkg.rels(path)[drawRel];
    const dXml = pkg.text(dPath);
    const dRels = pkg.rels(dPath);
    const xOf = (c, off) => cols.slice(0, Math.max(0, c - full.s.c)).reduce((s, w) => s + w, 0) + Math.round(off / 9525);
    const yOf = (r, off) => rows.slice(0, Math.max(0, r - full.s.r)).reduce((s, x) => s + x.h, 0) + Math.round(off / 9525);
    for (const m of dXml.matchAll(/<xdr:(oneCellAnchor|twoCellAnchor|absoluteAnchor)[^>]*>(.*?)<\/xdr:\1>/gs)) {
      const body = m[2];
      const embed = body.match(/r:embed="(\w+)"/)?.[1];
      if (!embed || !dRels[embed]) continue;
      const pos = (tag) => {
        const b = body.match(new RegExp(`<xdr:${tag}>(.*?)</xdr:${tag}>`, 's'))?.[1];
        if (!b) return null;
        const g = (t) => Number(b.match(new RegExp(`<xdr:${t}>(-?\\d+)</xdr:${t}>`))?.[1] ?? 0);
        return { col: g('col'), colOff: g('colOff'), row: g('row'), rowOff: g('rowOff') };
      };
      const from = pos('from');
      if (!from || from.row > maxR) continue;
      const to = pos('to');
      const ext = body.match(/<xdr:ext [^>]*>/) || body.match(/<a:ext [^>]*>/);
      const x = xOf(from.col, from.colOff), y = yOf(from.row, from.rowOff);
      let w, h;
      if (m[1] === 'twoCellAnchor' && to) { w = xOf(to.col, to.colOff) - x; h = yOf(to.row, to.rowOff) - y; }
      else { const e = attrs(ext?.[0] ?? ''); w = Math.round((+e.cx || 0) / 9525); h = Math.round((+e.cy || 0) / 9525); }
      const media = pkg.file(dRels[embed]);
      if (!media || w <= 0 || h <= 0) continue;
      const ext2 = dRels[embed].split('.').pop().toLowerCase();
      images.push({ x, y, w, h, r: Math.max(0, from.row - full.s.r), dy: y - yOf(from.row, 0), src: `data:image/${ext2 === 'jpg' ? 'jpeg' : ext2};base64,${media.toString('base64')}` });
    }
  }
  return { cols, rows, styles, breaks: breaks.map((b) => b - full.s.r), images, gridlines: !/showGridLines="0"/.test(xml) };
}
