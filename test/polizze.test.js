// Preventivatore polizze: motore di formule e calcolo sui file Excel originali.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { compile, isErr } from '../server/polizze/formula.js';
import { createPolizze } from '../server/polizze/index.js';

/** Workbook di prova: { Foglio: { A1: valore | '=formula' } } */
function wb(sheets) {
  const book = XLSX.utils.book_new();
  for (const [name, cells] of Object.entries(sheets)) {
    const ws = {};
    for (const [a, v] of Object.entries(cells)) ws[a] = typeof v === 'string' && v.startsWith('=') ? { t: 'n', f: v.slice(1) } : { t: typeof v === 'number' ? 'n' : 's', v };
    ws['!ref'] = 'A1:Z50';
    XLSX.utils.book_append_sheet(book, ws, name);
  }
  return book;
}

test('motore: aritmetica, testo all\'italiana, confronti senza maiuscole', () => {
  const c = compile(wb({
    DATI: { A1: 10, A2: '€ 1.234,50', A3: 'Non ATTIVATA', B1: '=A1*2+A2', B2: '=IF(A3="NON ATTIVATA","off","on")', B3: '=CONCATENATE("Tot: ",A1/4)', B4: '=A9', B5: '=A9+1', B6: '=B7', B7: '=B6' },
  }))();
  assert.equal(c.get('DATI!B1'), 1254.5);
  assert.equal(c.get('DATI!B2'), 'off');
  assert.equal(c.get('DATI!B3'), 'Tot: 2,5', 'decimali con la virgola come Google Sheets in italiano');
  assert.equal(c.get('DATI!B4'), null, 'riferimento a cella vuota resta vuoto');
  assert.equal(c.get('DATI!B5'), 1);
  assert.equal(c.get('DATI!B6').code, '#CIRC!');
});

test('motore: ricerca, finanza e valori sostituiti', () => {
  const book = wb({
    T: { A1: 'si', A2: 'no', B1: 1.5, B2: 0, C1: '=INDEX(B1:B2,MATCH("SI",A1:A2,0))', C2: '=MATCH("x",A1:A2,0)', C3: '=IFERROR(C2,"manca")', D1: '=ROUND(PMT(0.05/12,48,-10000),2)', D2: '=IRR(E1:E3)', E1: 0, E2: 0, E3: 0 },
  });
  const calc = compile(book);
  const c = calc();
  assert.equal(c.get('T!C1'), 1.5);
  assert.ok(isErr(c.get('T!C2')));
  assert.equal(c.get('T!C3'), 'manca');
  assert.equal(c.get('T!D1'), 230.29);
  assert.equal(c.get('T!D2').code, '#NUM!', 'IRR senza cambio di segno');
  assert.equal(calc({ 'T!A1': 'no', 'T!A2': 'si' }).get('T!C1'), 0, 'i valori sostituiti ricalcolano le formule');
  assert.deepEqual(c.list('T!A1:A2'), ['si', 'no']);
});

// ---------- File reali (cartella sources/, esclusa da git) ----------
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sources');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[BC]\d_.*\.xlsx$/i.test(f)) : [];
const skip = files.length < 5 && 'file dei preventivatori non presenti in sources/';

test('ogni formula dei preventivatori dà il valore salvato nel file', { skip }, () => {
  for (const f of files) {
    const book = XLSX.read(fs.readFileSync(path.join(dir, f)), { cellFormula: true });
    let today;
    for (const s of book.SheetNames) for (const k in book.Sheets[s]) if (book.Sheets[s][k]?.f === 'TODAY()') today = book.Sheets[s][k].v;
    const c = compile(book)({}, { today });
    let tot = 0;
    const diff = [];
    for (const s of book.SheetNames) {
      const ws = book.Sheets[s];
      for (const k in ws) {
        if (k[0] === '!' || !ws[k].f) continue;
        tot++;
        const exp = ws[k].v;
        let got = c.get(`${s}!${k}`);
        if (isErr(got)) got = got.code;
        const same = typeof exp === 'number' && typeof got === 'number' ? Math.abs(exp - got) <= 1e-6 * Math.max(1, Math.abs(exp))
          : (exp ?? '') === (got ?? '') || (exp === undefined && (got === 0 || got === '')) || (exp === 0 && got === '') || (exp === '' && got === 0)
            || (typeof exp === 'string' && exp.startsWith('#') && typeof got === 'string' && got.startsWith('#'));
        if (!same && diff.length < 5) diff.push(`${s}!${k}: file ${JSON.stringify(exp)}, motore ${JSON.stringify(got)}`);
      }
    }
    assert.ok(tot > 3000, `${f}: formule lette ${tot}`);
    assert.deepEqual(diff, [], f);
  }
});

test('preventivatore: caricamento, modulo, calcolo e documenti per i 5 tipi', { skip }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-polizze-'));
  try {
    const p = createPolizze(tmp);
    assert.throws(() => p.salva('altro.xlsx', Buffer.from('nope')), /non è un .xlsx/);
    for (const f of files) assert.equal(p.salva(f, fs.readFileSync(path.join(dir, f))), f.slice(0, 2).toUpperCase());
    assert.equal(p.stato().filter((s) => s.caricato).length, 5);

    for (const { id } of p.stato()) {
      const schema = p.schema(id);
      const importo = schema.campi.find((f) => f.tipo === 'money' && f.obbligatorio).cella;
      const vuoto = p.calcola(id, {});
      assert.ok(vuoto.mancanti.length > 0, `${id}: senza importo il modulo è incompleto`);

      const r = p.calcola(id, { [importo]: 50000 }, schema.documenti[0].foglio);
      assert.deepEqual(r.mancanti, [], id);
      const tot = r.risultati.find((x) => x.principale).valore;
      assert.ok(typeof tot === 'number' && tot > 0, `${id}: totale ${tot}`);
      assert.ok(r.risultati.find((x) => x.etichetta === 'Rata mensile').valore > 0, `${id}: rata`);
      assert.ok(r.documento.rows.length > 20 && r.documento.cols.length > 2, `${id}: documento`);
      for (const [cella, info] of Object.entries(r.campi)) if (info.opzioni && !info.nascosto) assert.ok(info.opzioni.length > 0, `${id} ${cella}: opzioni`);

      // Uno sconto oltre il massimo consentito produce l'avviso del foglio.
      const sconto = schema.campi.find((f) => f.sezione === 'ass1' && f.etichetta === 'Sconto %').cella;
      const troppo = p.calcola(id, { [importo]: 50000, [sconto]: 99 });
      assert.ok(troppo.avvisi.some((a) => /oltre il massimo consentito/i.test(a)), `${id}: avviso sconto`);
      // Più valore assicurato → premio più alto.
      assert.ok(p.calcola(id, { [importo]: 100000 }).risultati.find((x) => x.principale).valore > tot, `${id}: premio crescente`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
