// Generatore PDF minimo (A4, Helvetica, testo, linee e rettangoli), senza dipendenze.
// Coordinate in punti con origine in alto a sinistra.

const W = 595.28, H = 841.89;

// Larghezze dei caratteri ASCII 32-126 (metriche AFM standard, millesimi di em).
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/** Testo in WinAnsi (Latin-1 + €): i caratteri non rappresentabili diventano "?". */
function winAnsi(s) {
  let out = '';
  for (const ch of String(s).normalize('NFC')) {
    const c = ch.codePointAt(0);
    if (ch === '€') out += '\x80';
    else if (ch === '’' || ch === '‘') out += "'";
    else if (ch === '“' || ch === '”') out += '"';
    else if (ch === '–' || ch === '—') out += '-';
    else if (c === 0x202f || c === 0x2009) out += ' ';
    else if (c >= 32 && c <= 255 && (c < 127 || c >= 160)) out += ch;
    else out += '?';
  }
  return out;
}
const esc = (s) => s.replace(/[\\()]/g, (m) => `\\${m}`);

export function textWidth(s, size, bold = false) {
  const t = bold ? BOLD : HELV;
  let w = 0;
  for (const ch of winAnsi(s)) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? t[c - 32] : 556;
  }
  return (w * size) / 1000;
}

/** Spezza un testo in righe che stanno in maxW punti. */
export function wrap(s, size, maxW, bold = false) {
  const righe = [];
  for (const par of String(s).split('\n')) {
    let riga = '';
    for (const parola of par.split(/\s+/)) {
      const prova = riga ? `${riga} ${parola}` : parola;
      if (riga && textWidth(prova, size, bold) > maxW) { righe.push(riga); riga = parola; } else riga = prova;
    }
    righe.push(riga);
  }
  return righe;
}

const rgb = (hex) => hex.replace('#', '').match(/../g).map((x) => (parseInt(x, 16) / 255).toFixed(3)).join(' ');
const num = (n) => Number(n.toFixed(2));

export function createPdf() {
  const pages = [];
  let ops = null;
  const doc = {
    width: W,
    height: H,
    addPage() { ops = []; pages.push(ops); return doc; },
    text(x, y, s, { size = 10, bold = false, color = '#111111', align = 'left' } = {}) {
      const w = textWidth(s, size, bold);
      const tx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${num(tx)} ${num(H - y)} Td (${esc(winAnsi(s))}) Tj ET`);
      return doc;
    },
    line(x1, y1, x2, y2, { color = '#dddddd', width = 0.5 } = {}) {
      ops.push(`${rgb(color)} RG ${width} w ${num(x1)} ${num(H - y1)} m ${num(x2)} ${num(H - y2)} l S`);
      return doc;
    },
    rect(x, y, w, h, { fill = '#f4f4f4', stroke } = {}) {
      ops.push(`${rgb(fill)} rg${stroke ? ` ${rgb(stroke)} RG 0.5 w` : ''} ${num(x)} ${num(H - y - h)} ${num(w)} ${num(h)} re ${stroke ? 'B' : 'f'}`);
      return doc;
    },
    get pageCount() { return pages.length; },
    /** Esegue fn(pagina, totale) su ogni pagina (es. per il piè di pagina). */
    eachPage(fn) { const cur = ops; pages.forEach((p, i) => { ops = p; fn(i + 1, pages.length); }); ops = cur; return doc; },
    toBuffer(title = '') {
      const objs = [];
      const add = (s) => { objs.push(s); return objs.length; };
      const catalog = add(null);
      const pagesId = add(null);
      const font = (name) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
      const f1 = font('Helvetica'), f2 = font('Helvetica-Bold');
      const kids = pages.map((p) => {
        const body = Buffer.from(p.join('\n'), 'latin1');
        const content = add(`<< /Length ${body.length} >>\nstream\n${body.toString('latin1')}\nendstream`);
        return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`);
      });
      objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
      objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
      const info = add(`<< /Title (${esc(winAnsi(title))}) /Producer (DIMO CRM) >>`);
      let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
      const offsets = [];
      objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = Buffer.byteLength(out, 'latin1');
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
      out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Buffer.from(out, 'latin1');
    },
  };
  return doc;
}
