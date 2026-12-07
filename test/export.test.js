// Export della singola pratica (Excel e PDF) e riepilogo "Tutto".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { exportPratica, exportPraticaPdf, schedaPratica } from '../server/exporter.js';
import { riepilogoAnno, riepilogoTutto } from '../public/js/calc.js';

const pratica = { id: 1, numero: '7', tipo: 'leasing', stato: 'conclusa', anno: 2026, mese: 3, banca: 'IFIS', valore_bene: 100000, perc_provvigione: 0.01, livello_provvigione: 'uninet', quota_mercurio: 0.7, quota_agente: 0.7, data_firma: '2026-03-10', note: 'Cliente (storico) – rinnovo à €' };
const cliente = { ragione_sociale: 'ROSSI SRL' };

test('scheda pratica: catena Uninet → Mercurio → agente', () => {
  const s = schedaPratica(pratica, cliente, []);
  const tot = s.sezioni.find((x) => x.titolo === 'Totali').righe.find((r) => r.label === 'TOTALE AGENTE');
  assert.equal(tot.v, 490);
  assert.equal(s.kpi.at(-1).v, 490);
});

test('export Excel e PDF della pratica', () => {
  const wb = XLSX.read(exportPratica(pratica, cliente, []));
  assert.match(XLSX.utils.sheet_to_csv(wb.Sheets.Pratica), /TOTALE AGENTE,"?490/);
  const pdf = exportPraticaPdf(pratica, cliente, []).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /\/Count 1 /);
  assert.match(pdf, /\(ROSSI SRL\) Tj/);
  assert.match(pdf, /Cliente \\\(storico\\\) - rinnovo \xe0 \x80/, 'parentesi protette, caratteri in WinAnsi');
  // L'indice xref punta davvero agli oggetti
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const primo = Number(pdf.slice(xref).split('\n')[3].slice(0, 10));
  assert.equal(pdf.slice(primo, primo + 7), '1 0 obj');
});

test('riepilogo: pratiche senza mese contano nell\'anno, "Tutto" somma gli anni', () => {
  const pr = [{ ...pratica }, { ...pratica, id: 2, mese: null, data_firma: null }, { ...pratica, id: 3, anno: 2025, mese: 5 }];
  const extra = new Map();
  const r26 = riepilogoAnno(2026, pr, extra, [], [], 0);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
  close(r26.firmato, 980);
  close(r26.senzaMese.firmato, 490);
  const tutto = riepilogoTutto(pr, extra, [{ data: '2025-02-01', importo: 100 }], [{ anno: 2026, mese: 0, importo: 5000 }], 0);
  assert.deepEqual(tutto.mesi.map((m) => [m.anno, Math.round(m.firmato)]), [[2025, 490], [2026, 980]]);
  close(tutto.firmato, 1470);
  assert.equal(tutto.incassato, 100);
  assert.equal(tutto.obiettivoAnnuale, 5000);
});
