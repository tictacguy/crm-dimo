// Verifica l'import sull'Excel reale: le provvigioni calcolate dal CRM devono
// coincidere con i totali agente calcolati dalle formule dell'Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorkbook } from '../server/importer.js';
import { calcPratica, riepilogoAnno } from '../public/js/calc.js';
import { openDb, replaceAll, loadAll } from '../server/db.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
// Il file reale sta in sources/ (esclusa da git): senza file il test viene saltato.
const sources = path.join(dir, '..', 'sources');
const xlsx = fs.existsSync(sources) ? fs.readdirSync(sources).find((f) => /^situazione pratiche.*\.xlsx$/i.test(f)) : null;

test('import Excel: pratiche, totali e dati collegati', { skip: !xlsx && 'nessun file "situazione pratiche" in sources/' }, () => {
  const { data, summary } = parseWorkbook(fs.readFileSync(path.join(sources, xlsx)), { annoCorrente: 2026 });

  const p26 = data.pratiche.filter((p) => p.anno === 2026);
  const p25 = data.pratiche.filter((p) => p.anno === 2025);
  assert.equal(p26.length, 51, 'RIEPILOGO 26: 51 blocchi (i numeri 12 e 13 compaiono due volte)');
  assert.ok(p25.filter((p) => p.tipo === 'leasing').length >= 26);
  assert.equal(p25.filter((p) => p.tipo === 'nlt').length, 4);

  for (const p of data.pratiche) {
    const tot = calcPratica(p, p.extra).totaleAgente;
    assert.ok(Math.abs(tot - p._excelTotale) < 0.01, `${p.anno} n.${p.numero} ${p._cliente}: CRM ${tot.toFixed(2)} ≠ Excel ${p._excelTotale.toFixed(2)}`);
  }

  // Mesi di competenza dalle intestazioni "MESE:"
  const fasoli = p26.find((p) => p.numero === '1');
  assert.equal(fasoli.mese, 1);
  assert.equal(fasoli.stato, 'persa');
  assert.equal(fasoli.banca, 'SELMA');
  assert.equal(fasoli.data_incarico, '2026-01-07');
  assert.equal(p26.find((p) => p.numero === '49').mese, 11);

  // Quota agente al 50% (molinari scavi, RIEPILOGO 25)
  assert.equal(data.pratiche.find((p) => p.numero === '18' && p.anno === 2025 && p.tipo === 'leasing').quota_agente, 0.5);

  assert.ok(summary.clienti >= 470, `contatti CRM: ${summary.clienti}`);
  assert.ok(data.attivita.length >= 15);
  assert.ok(data.attivita.every((a) => a.data.startsWith('2026-')), 'calendario: anno dedotto 2026');
  assert.equal(data.banche.length, 8);
  assert.equal(data.obiettivi.find((o) => o.mese === 0).importo, 50000);
  assert.equal(data.incassi.length, 11);

  // Round-trip su database temporaneo
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dimo-'));
  const db = openDb(path.join(tmp, 'test.sqlite'));
  replaceAll(db, data);
  const all = loadAll(db);
  assert.equal(all.pratiche.length, data.pratiche.length);
  assert.ok(all.pratiche.every((p) => p.cliente_id), 'ogni pratica collegata a un cliente');
  const extraBy = new Map();
  for (const e of all.extra) extraBy.set(e.pratica_id, [...(extraBy.get(e.pratica_id) || []), e]);
  const r = riepilogoAnno(2026, all.pratiche, extraBy, all.incassi, all.obiettivi, 5000);
  assert.ok(Math.abs(r.incassato - 31531.35) < 0.01, `incassato 2026 ${r.incassato}`);
  // Firmato 2026 = colonna FIRMATO del foglio OBIETTIVI (34.560,46 €)
  assert.ok(Math.abs(r.firmato - 34560.456) < 0.01, `firmato 2026 ${r.firmato}`);
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
