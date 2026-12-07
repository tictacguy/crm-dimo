// Motore di calcolo per i preventivatori Excel: interpreta le formule delle celle (lette con SheetJS)
// e le ricalcola con i valori inseriti dall'utente, senza modificare il file originale.
// Supporta le funzioni usate dai preventivatori; le celle IMPORTRANGE esportate da Google Sheets
// (IFERROR(__xludf.DUMMYFUNCTION(...), valore)) restituiscono il valore salvato nel file.
import * as XLSX from 'xlsx';

// ---------- Valori ----------
class XErr {
  constructor(code) { this.code = code; }
  toString() { return this.code; }
}
const E = { NA: new XErr('#N/A'), VALUE: new XErr('#VALUE!'), REF: new XErr('#REF!'), DIV0: new XErr('#DIV/0!'), NUM: new XErr('#NUM!'), NAME: new XErr('#NAME?'), CIRC: new XErr('#CIRC!') };
const isErr = (v) => v instanceof XErr;
/** Intervallo di celle, risolto in valori solo quando serve. */
class Range {
  constructor(ctx, sheet, r0, c0, r1, c1) { Object.assign(this, { ctx, sheet, r0, c0, r1, c1 }); }
  get rows() { return this.r1 - this.r0 + 1; }
  get cols() { return this.c1 - this.c0 + 1; }
  at(r, c) { return this.ctx.cell(this.sheet, this.r0 + r, this.c0 + c); }
  *values() { for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) yield this.at(r, c); }
}

const toNum = (v) => {
  if (isErr(v)) return v;
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Range) return toNum(v.at(0, 0));
  // Come Google Sheets in italiano: "€ 1.234,50" e "12,5%" valgono come numeri.
  let s = String(v).replace(/[€\s\u00a0]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const pct = s.endsWith('%');
  const n = Number(pct ? s.slice(0, -1) : s);
  return s !== '' && Number.isFinite(n) ? (pct ? n / 100 : n) : E.VALUE;
};
const toStr = (v) => {
  if (v instanceof Range) return toStr(v.at(0, 0));
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  // I file sono in locale italiano: i numeri dentro i testi usano la virgola decimale.
  if (typeof v === 'number') return String(Math.round(v * 1e10) / 1e10).replace('.', ',');
  return String(v);
};
const toBool = (v) => {
  if (v instanceof Range) return toBool(v.at(0, 0));
  if (isErr(v)) return v;
  if (typeof v === 'string') {
    if (/^true$/i.test(v)) return true;
    if (/^false$/i.test(v)) return false;
    return E.VALUE;
  }
  return !!toNum(v);
};
const scalar = (v) => (v instanceof Range ? v.at(0, 0) : v);

/** Confronto con le regole di Excel: numeri < testo < booleani, testo senza maiuscole/minuscole. */
function compare(a, b) {
  a = scalar(a); b = scalar(b);
  const blank = (x) => x === null || x === undefined;
  if (blank(a)) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (blank(b)) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const rank = (x) => (typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---------- Parser ----------
const CELL = /^\$?([A-Z]{1,3})\$?(\d+)/i;
const colNum = (s) => s.toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

function tokenize(src) {
  const t = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"') {
      let s = '';
      i++;
      while (i < src.length) {
        if (src[i] === '"') { if (src[i + 1] === '"') { s += '"'; i += 2; continue; } i++; break; }
        s += src[i++];
      }
      t.push({ type: 'str', v: s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') });
      continue;
    }
    if (ch === '#') {
      const m = src.slice(i).match(/^#(N\/A|VALUE!|REF!|DIV\/0!|NUM!|NAME\?|NULL!)/);
      if (m) { t.push({ type: 'err', v: m[0] }); i += m[0].length; continue; }
    }
    // Riferimento con nome foglio: 'Nome foglio'!A1 oppure FOGLIO!A1
    let sheet = null;
    let rest = src.slice(i);
    let m = rest.match(/^'((?:[^']|'')+)'!/) || rest.match(/^([A-Za-z0-9_.]+)!/);
    if (m) { sheet = m[1].replace(/''/g, "'"); i += m[0].length; rest = src.slice(i); }
    m = rest.match(/^\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+/i) || rest.match(/^\$?[A-Z]{1,3}:\$?[A-Z]{1,3}(?![\w(])/i) || rest.match(/^\$?\d+:\$?\d+/);
    if (m) { t.push({ type: 'range', sheet, v: m[0].replace(/\$/g, '') }); i += m[0].length; continue; }
    m = rest.match(/^\$?[A-Z]{1,3}\$?\d+(?![\w(.])/i);
    if (m) { t.push({ type: 'ref', sheet, v: m[0].replace(/\$/g, '') }); i += m[0].length; continue; }
    if (sheet) throw new Error(`Riferimento non valido dopo ${sheet}!`);
    m = rest.match(/^(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/);
    if (m) { t.push({ type: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    m = rest.match(/^[A-Za-z_][A-Za-z0-9_.]*/);
    if (m) {
      i += m[0].length;
      if (src[i] === '(') t.push({ type: 'fn', v: m[0].toUpperCase().replace(/^(_XLFN\.|_XLWS\.)+/, '') });
      else if (/^(TRUE|FALSE)$/i.test(m[0])) t.push({ type: 'bool', v: /^TRUE$/i.test(m[0]) });
      else t.push({ type: 'name', v: m[0] });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['<>', '<=', '>='].includes(two)) { t.push({ type: 'op', v: two }); i += 2; continue; }
    if ('+-*/^&=<>%(),;{}'.includes(ch)) { t.push({ type: ch === '(' || ch === ')' || ch === ',' || ch === ';' || ch === '{' || ch === '}' ? ch : 'op', v: ch }); i++; continue; }
    throw new Error(`Carattere non previsto "${ch}" in ${src}`);
  }
  return t;
}

const BIN = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };

export function parse(src) {
  const t = tokenize(src);
  let p = 0;
  const peek = () => t[p];
  const take = (type) => {
    const x = t[p];
    if (!x || (type && x.type !== type)) throw new Error(`Formula non valida: ${src}`);
    p++;
    return x;
  };
  function primary() {
    const x = take();
    switch (x.type) {
      case 'num': return { k: 'v', v: x.v };
      case 'str': return { k: 'v', v: x.v };
      case 'bool': return { k: 'v', v: x.v };
      case 'err': return { k: 'v', v: new XErr(x.v) };
      case 'ref': return { k: 'ref', sheet: x.sheet, a: x.v };
      case 'range': return { k: 'range', sheet: x.sheet, a: x.v };
      case 'name': return { k: 'name', v: x.v };
      case '(': { const e = expr(0); take(')'); return e; }
      case '{': {
        const rows = [[]];
        while (peek() && peek().type !== '}') {
          const tk = peek();
          if (tk.type === ',') { p++; continue; }
          if (tk.type === ';') { p++; rows.push([]); continue; }
          rows[rows.length - 1].push(unary());
        }
        take('}');
        return { k: 'array', rows };
      }
      case 'fn': {
        take('(');
        const args = [];
        if (peek()?.type !== ')') {
          for (;;) {
            if (peek()?.type === ',' || peek()?.type === ')') args.push({ k: 'v', v: null }); // argomento omesso
            else args.push(expr(0));
            if (peek()?.type === ',') { p++; continue; }
            break;
          }
        }
        take(')');
        return { k: 'fn', name: x.v, args };
      }
      case 'op':
        if (x.v === '-' || x.v === '+') return { k: 'neg', sign: x.v, e: unary() };
      // fallthrough
      default: throw new Error(`Formula non valida: ${src}`);
    }
  }
  function unary() {
    let e = primary();
    while (peek()?.type === 'op' && peek().v === '%') { p++; e = { k: 'pct', e }; }
    return e;
  }
  function expr(minPrec) {
    let left = unary();
    for (;;) {
      const op = peek();
      if (!op || op.type !== 'op' || !BIN[op.v] || BIN[op.v] < minPrec) return left;
      p++;
      const right = expr(BIN[op.v] + (op.v === '^' ? 0 : 1));
      left = { k: 'bin', op: op.v, l: left, r: right };
    }
  }
  const ast = expr(0);
  if (p !== t.length) throw new Error(`Formula non valida: ${src}`);
  return ast;
}

// ---------- Funzioni ----------
const num = (v) => toNum(scalar(v));
const flat = (args) => args.flatMap((a) => (a instanceof Range ? [...a.values()] : Array.isArray(a) ? a.flat() : [a]));
const firstErr = (...v) => v.find(isErr);
const roundTo = (x, d, fn) => { const f = Math.pow(10, d); return fn(Math.abs(x) * f + 1e-9) / f * Math.sign(x); };

function pmt(rate, nper, pv, fv = 0, type = 0) {
  if (rate === 0) return -(pv + fv) / nper;
  const q = Math.pow(1 + rate, nper);
  return -(rate * (pv * q + fv)) / ((1 + rate * type) * (q - 1));
}
function fvf(rate, nper, pmtv, pv = 0, type = 0) {
  if (rate === 0) return -(pv + pmtv * nper);
  const q = Math.pow(1 + rate, nper);
  return -(pv * q + pmtv * (1 + rate * type) * (q - 1) / rate);
}
function irr(flows, guess = 0.1) {
  if (!flows.some((v) => v > 0) || !flows.some((v) => v < 0)) return E.NUM;
  let r = guess;
  for (let i = 0; i < 100; i++) {
    let f = 0, d = 0;
    for (let t = 0; t < flows.length; t++) {
      const q = Math.pow(1 + r, t);
      f += flows[t] / q;
      d -= (t * flows[t]) / (q * (1 + r));
    }
    if (d === 0) break;
    const nr = r - f / d;
    if (!Number.isFinite(nr)) break;
    if (Math.abs(nr - r) < 1e-12) return nr;
    r = nr;
  }
  return Math.abs(flows.reduce((s, v, t) => s + v / Math.pow(1 + r, t), 0)) < 1e-6 ? r : E.NUM;
}
const serialFromDate = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
const dateFromSerial = (s) => new Date(Date.UTC(1899, 11, 30) + Math.floor(s) * 86400000);

function matchFn(look, range, type = 1) {
  const vals = range instanceof Range ? [...range.values()] : flat([range]);
  if (type === 0) {
    const s = typeof look === 'string' && /[*?]/.test(look) ? new RegExp(`^${look.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i') : null;
    const i = vals.findIndex((v) => (s ? typeof v === 'string' && s.test(v) : v !== null && v !== undefined && compare(v, look) === 0));
    return i < 0 ? E.NA : i + 1;
  }
  // Ricerca approssimata (lista ordinata): ultimo valore <= (tipo 1) o >= (tipo -1) di quello cercato.
  let best = -1;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v === null || v === undefined || isErr(v) || typeof v !== typeof look) continue;
    const c = compare(v, look);
    if (type > 0 ? c <= 0 : c >= 0) best = i;
    else break;
  }
  return best < 0 ? E.NA : best + 1;
}

const FN = {
  IF: { lazy: true, fn: (ev, [c, a, b]) => { const t = toBool(ev(c)); if (isErr(t)) return t; return t ? (a ? ev(a) : true) : b ? ev(b) : false; } },
  IFERROR: { lazy: true, fn: (ev, [a, b]) => { const v = scalar(ev(a)); return isErr(v) ? ev(b) : v; } },
  IFNA: { lazy: true, fn: (ev, [a, b]) => { const v = scalar(ev(a)); return v === E.NA || v?.code === '#N/A' ? ev(b) : v; } },
  AND: (...a) => flat(a).filter((v) => v !== null).every((v) => toBool(v) === true),
  OR: (...a) => flat(a).filter((v) => v !== null).some((v) => toBool(v) === true),
  NOT: (a) => !toBool(scalar(a)),
  CONCATENATE: (...a) => { const v = a.map(scalar); return firstErr(...v) || v.map(toStr).join(''); },
  CONCAT: (...a) => { const v = flat(a); return firstErr(...v) || v.map(toStr).join(''); },
  SUM: (...a) => { let s = 0; for (const v of flat(a)) { if (isErr(v)) return v; if (typeof v === 'number') s += v; } return s; },
  MAX: (...a) => { const n = flat(a).filter((v) => typeof v === 'number'); return n.length ? Math.max(...n) : 0; },
  MIN: (...a) => { const n = flat(a).filter((v) => typeof v === 'number'); return n.length ? Math.min(...n) : 0; },
  COUNT: (...a) => flat(a).filter((v) => typeof v === 'number').length,
  COUNTA: (...a) => flat(a).filter((v) => v !== null && v !== undefined && v !== '').length,
  ABS: (a) => { const n = num(a); return isErr(n) ? n : Math.abs(n); },
  ROUND: (a, d = 0) => { const x = num(a), n = num(d); return firstErr(x, n) || roundTo(x, n, Math.round); },
  ROUNDUP: (a, d = 0) => { const x = num(a), n = num(d); return firstErr(x, n) || roundTo(x, n, Math.ceil); },
  ROUNDDOWN: (a, d = 0) => { const x = num(a), n = num(d); return firstErr(x, n) || roundTo(x, n, Math.floor); },
  TRUNC: (a, d = 0) => { const x = num(a), n = num(d); return firstErr(x, n) || roundTo(x, n, Math.floor); },
  CEILING: (a, s = 1) => { const x = num(a), g = num(s); if (firstErr(x, g)) return firstErr(x, g); return g === 0 ? 0 : Math.ceil(x / g - 1e-9) * g; },
  FLOOR: (a, s = 1) => { const x = num(a), g = num(s); if (firstErr(x, g)) return firstErr(x, g); return g === 0 ? E.DIV0 : Math.floor(x / g + 1e-9) * g; },
  PMT: (r, n, pv, fv = 0, t = 0) => { const v = [r, n, pv, fv, t].map(num); return firstErr(...v) || pmt(...v); },
  FV: (r, n, p, pv = 0, t = 0) => { const v = [r, n, p, pv, t].map(num); return firstErr(...v) || fvf(...v); },
  IRR: (vals, guess = 0.1) => { const f = flat([vals]).filter((v) => typeof v === 'number'); return irr(f, num(guess)); },
  INDEX: (range, r, c) => {
    if (!(range instanceof Range)) return scalar(range);
    let ri = num(r ?? 0), ci = num(c ?? 0);
    if (firstErr(ri, ci)) return firstErr(ri, ci);
    if (range.rows === 1 && (c === undefined || c === null)) { ci = ri; ri = 1; }
    if (ri < 0 || ci < 0 || ri > range.rows || ci > range.cols) return E.REF;
    if (ri === 0 || ci === 0) return new Range(range.ctx, range.sheet, ri ? range.r0 + ri - 1 : range.r0, ci ? range.c0 + ci - 1 : range.c0, ri ? range.r0 + ri - 1 : range.r1, ci ? range.c0 + ci - 1 : range.c1);
    return range.at(ri - 1, ci - 1);
  },
  MATCH: (look, range, type = 1) => { const l = scalar(look); return isErr(l) ? l : matchFn(l, range, num(type)); },
  VLOOKUP: (look, range, col, approx = true) => {
    const l = scalar(look);
    if (isErr(l)) return l;
    const first = new Range(range.ctx, range.sheet, range.r0, range.c0, range.r1, range.c0);
    const i = matchFn(l, first, toBool(scalar(approx)) === false ? 0 : 1);
    return isErr(i) ? i : range.at(i - 1, num(col) - 1);
  },
  YEAR: (d) => { const n = num(d); return isErr(n) ? n : dateFromSerial(n).getUTCFullYear(); },
  MONTH: (d) => { const n = num(d); return isErr(n) ? n : dateFromSerial(n).getUTCMonth() + 1; },
  DAY: (d) => { const n = num(d); return isErr(n) ? n : dateFromSerial(n).getUTCDate(); },
  DATE: (y, m, d) => { const v = [y, m, d].map(num); return firstErr(...v) || serialFromDate(...v); },
  HYPERLINK: (url, label) => scalar(label ?? url),
  LEN: (s) => toStr(scalar(s)).length,
  UPPER: (s) => toStr(scalar(s)).toUpperCase(),
  // Funzioni Google Sheets esportate: non calcolabili offline, si usa il valore salvato (IFERROR esterno).
  '__XLUDF.DUMMYFUNCTION': () => E.NA,
  IMPORTRANGE: () => E.REF,
  FILTER: () => E.NA,
};

// ---------- Workbook calcolabile ----------
/**
 * Prepara un workbook SheetJS (letto con cellFormula:true) per il ricalcolo.
 * Restituisce calc(overrides, {today}) → oggetto con get('FOGLIO!A1').
 */
export function compile(wb) {
  const asts = new Map();
  const names = new Map((wb.Workbook?.Names || []).map((n) => [n.Name.toUpperCase(), n.Ref]));
  const bounds = new Map(wb.SheetNames.map((s) => [s, XLSX.utils.decode_range(wb.Sheets[s]['!ref'] || 'A1')]));
  const astOf = (sheet, addr, f) => {
    const key = `${sheet}!${addr}`;
    if (!asts.has(key)) {
      try { asts.set(key, parse(f)); } catch (e) { asts.set(key, { k: 'v', v: E.NAME, error: e.message }); }
    }
    return asts.get(key);
  };

  return function calc(overrides = {}, { today } = {}) {
    const memo = new Map();
    const busy = new Set();
    const over = new Map(Object.entries(overrides).map(([k, v]) => [k.toUpperCase(), v]));
    const ctx = {
      today: today ?? Math.floor(serialFromDate(...new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date()).split('-').map(Number))),
      cell(sheet, r, c) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const key = `${sheet}!${addr}`.toUpperCase();
        if (over.has(key)) return over.get(key);
        if (memo.has(key)) return memo.get(key);
        const ws = wb.Sheets[sheet];
        if (!ws) return E.REF;
        const cl = ws[addr];
        if (!cl) return null;
        if (!cl.f) return cl.v === undefined || cl.v === '' ? (cl.v === '' ? '' : null) : cl.v;
        if (busy.has(key)) return E.CIRC;
        busy.add(key);
        let v = evaluate(astOf(sheet, addr, cl.f), sheet);
        busy.delete(key);
        if (v instanceof Range) v = v.at(0, 0);
        if (v === undefined) v = null; // come Google Sheets: =A1 con A1 vuota resta vuota (nei calcoli vale 0)
        if (typeof v === 'number' && !Number.isFinite(v)) v = E.NUM;
        memo.set(key, v);
        return v;
      },
    };
    const rangeOf = (sheet, a) => {
      const b = bounds.get(sheet);
      if (!b) return E.REF;
      let m;
      if ((m = a.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i))) return new Range(ctx, sheet, Math.min(+m[2], +m[4]) - 1, Math.min(colNum(m[1]), colNum(m[3])), Math.max(+m[2], +m[4]) - 1, Math.max(colNum(m[1]), colNum(m[3])));
      if ((m = a.match(/^([A-Z]+):([A-Z]+)$/i))) return new Range(ctx, sheet, 0, colNum(m[1]), b.e.r, colNum(m[2]));
      if ((m = a.match(/^(\d+):(\d+)$/))) return new Range(ctx, sheet, +m[1] - 1, 0, +m[2] - 1, b.e.c);
      return E.REF;
    };
    function evaluate(n, sheet) {
      switch (n.k) {
        case 'v': return n.v;
        case 'ref': {
          const s = n.sheet ?? sheet;
          const m = n.a.match(CELL);
          return ctx.cell(s, +m[2] - 1, colNum(m[1]));
        }
        case 'range': return rangeOf(n.sheet ?? sheet, n.a);
        case 'name': {
          const ref = names.get(n.v.toUpperCase());
          if (!ref) return E.NAME;
          const m = ref.match(/^'?(.+?)'?!(.+)$/);
          if (!m) return E.NAME;
          const a = m[2].replace(/\$/g, '');
          return a.includes(':') ? rangeOf(m[1], a) : evaluate({ k: 'ref', sheet: m[1], a }, sheet);
        }
        case 'array': return n.rows.map((r) => r.map((x) => scalar(evaluate(x, sheet))));
        case 'neg': { const v = num(evaluate(n.e, sheet)); return isErr(v) ? v : n.sign === '-' ? -v : v; }
        case 'pct': { const v = num(evaluate(n.e, sheet)); return isErr(v) ? v : v / 100; }
        case 'bin': {
          const a = scalar(evaluate(n.l, sheet)), b = scalar(evaluate(n.r, sheet));
          if (isErr(a)) return a;
          if (isErr(b)) return b;
          switch (n.op) {
            case '&': return toStr(a) + toStr(b);
            case '=': return compare(a, b) === 0;
            case '<>': return compare(a, b) !== 0;
            case '<': return compare(a, b) < 0;
            case '>': return compare(a, b) > 0;
            case '<=': return compare(a, b) <= 0;
            case '>=': return compare(a, b) >= 0;
          }
          const x = toNum(a), y = toNum(b);
          if (isErr(x)) return x;
          if (isErr(y)) return y;
          switch (n.op) {
            case '+': return x + y;
            case '-': return x - y;
            case '*': return x * y;
            case '/': return y === 0 ? E.DIV0 : x / y;
            case '^': return Math.pow(x, y);
          }
          return E.VALUE;
        }
        case 'fn': {
          if (n.name === 'TODAY') return ctx.today;
          const f = FN[n.name];
          if (!f) return E.NAME;
          if (f.lazy) return f.fn((x) => evaluate(x, sheet), n.args);
          return f(...n.args.map((x) => evaluate(x, sheet)));
        }
      }
      return E.VALUE;
    }
    return {
      get(ref) {
        const m = ref.match(/^'?(.+?)'?!\$?([A-Z]+)\$?(\d+)$/i);
        if (!m) throw new Error(`Riferimento non valido: ${ref}`);
        const v = ctx.cell(m[1], +m[3] - 1, colNum(m[2]));
        return v instanceof Range ? v.at(0, 0) : v;
      },
      /** Valori di un intervallo ('FOGLIO!A1:B9' o 'FOGLIO!A:A'), in ordine di riga. */
      list(ref) {
        const m = ref.replace(/\$/g, '').match(/^'?(.+?)'?!(.+)$/);
        const r = m && rangeOf(m[1], m[2].includes(':') ? m[2] : `${m[2]}:${m[2]}`);
        return r instanceof Range ? [...r.values()].map((v) => (v instanceof Range ? v.at(0, 0) : v)) : [];
      },
      /** Unsupported/errors per debug */
      astError: (sheet, addr) => asts.get(`${sheet}!${addr}`)?.error,
    };
  };
}

export { isErr, XErr };
