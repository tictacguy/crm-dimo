import test from 'node:test';
import assert from 'node:assert/strict';
import { calcPratica, analisiProvvigioni, daRichiamare, isFirmata, isKO, livelloPerBanca } from '../public/js/calc.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('catena Uninet: 1000 → 700 → 490', () => {
  const r = calcPratica({ tipo: 'leasing', livello_provvigione: 'uninet', valore_bene: 100000, perc_provvigione: 0.01, quota_mercurio: 0.7, quota_agente: 0.7 });
  close(r.uninet, 1000);
  close(r.mercurio, 700);
  close(r.totaleAgente, 490);
  close(r.uninetLasciato, 300);
});

test('catena Mercurio (IFIS, polizze): 1000 → 700', () => {
  const r = calcPratica({ tipo: 'leasing', livello_provvigione: 'mercurio', valore_bene: 100000, perc_provvigione: 0.01, quota_agente: 0.7, polizza: 1000 });
  close(r.provvAgente, 700);
  close(r.polizzaAgente, 700);
  close(r.uninetLasciato, 0);
  close(r.nettoMercurio, 600);
});

test('Sabatini e Iperammortamento passano da Uninet', () => {
  const r = calcPratica({ tipo: 'leasing', livello_provvigione: 'uninet', quota_mercurio: 0.7, quota_agente: 0.7 }, [
    { tipo: 'Sabatini', importo: 1000, livello: 'uninet' },
    { tipo: 'Iperammortamento', importo: 1000, livello: 'uninet' },
  ]);
  close(r.extraAgente, 980);
  close(r.uninetLasciato, 600);
});

test('livello in base alla banca', () => {
  assert.equal(livelloPerBanca('Banca IFIS'), 'mercurio');
  assert.equal(livelloPerBanca('IFIS'), 'mercurio');
  assert.equal(livelloPerBanca('BNP'), 'uninet');
  assert.equal(livelloPerBanca(''), 'uninet');
});

test('esiti: conclusa è firmata, bocciata e persa escono', () => {
  assert.ok(isFirmata({ stato: 'conclusa' }));
  assert.ok(!isFirmata({ stato: 'approvata' }));
  assert.ok(isKO({ stato: 'bocciata' }) && isKO({ stato: 'persa' }));
  assert.ok(!isKO({ stato: 'in_attesa' }));
});

test('analisi provvigioni per fonte e quote lasciate', () => {
  const pratiche = [
    { id: 1, anno: 2026, mese: 3, stato: 'conclusa', tipo: 'leasing', livello_provvigione: 'uninet', valore_bene: 100000, perc_provvigione: 0.01, quota_mercurio: 0.7, quota_agente: 0.7, polizza: 100 },
    { id: 2, anno: 2026, mese: 4, stato: 'approvata', tipo: 'leasing', livello_provvigione: 'mercurio', valore_bene: 100000, perc_provvigione: 0.01, quota_agente: 0.7 },
    { id: 3, anno: 2026, mese: 4, stato: 'bocciata', tipo: 'leasing', livello_provvigione: 'uninet', valore_bene: 100000, perc_provvigione: 0.01, quota_agente: 0.7 },
  ];
  const extraBy = new Map([[1, [{ tipo: 'Sabatini', importo: 1000, livello: 'uninet' }]]]);
  const f = analisiProvvigioni(pratiche, extraBy, { anno: 2026, base: 'firmato' });
  assert.equal(f.pratiche, 1);
  close(f.tot.leasing, 490);
  close(f.tot.polizze, 70);
  close(f.tot.sabatini, 490);
  close(f.tot.uninet, 600);
  close(f.tot.mercurio, 210 + 30 + 210);
  close(f.lordo, 1000 + 100 + 1000);
  const p = analisiProvvigioni(pratiche, extraBy, { anno: 2026, base: 'pipeline' });
  assert.equal(p.pratiche, 2);
  close(p.tot.leasing, 490 + 700);
  close(p.mesi[3].leasing, 700);
});

test('da richiamare dopo 3 settimane senza contatti', () => {
  const oggi = '2026-03-22';
  assert.equal(daRichiamare({ stato: 'interessato', data_primo_contatto: '2026-03-01' }, oggi), '2026-03-22');
  assert.equal(daRichiamare({ stato: 'interessato', data_primo_contatto: '2026-03-02' }, oggi), null);
  // follow-up vecchio
  assert.equal(daRichiamare({ stato: 'interessato', data_primo_contatto: '2026-01-01', follow_up: '2026-02-01' }, oggi), '2026-02-22');
  // follow-up futuro: niente promemoria
  assert.equal(daRichiamare({ stato: 'interessato', data_primo_contatto: '2026-01-01', follow_up: '2026-04-01' }, oggi), null);
  // una modifica recente azzera il conteggio
  assert.equal(daRichiamare({ stato: 'interessato', data_primo_contatto: '2026-01-01', ultimo_aggiornamento: '2026-03-20' }, oggi), null);
  // clienti chiusi o senza date
  assert.equal(daRichiamare({ stato: 'chiuso_perso', data_primo_contatto: '2026-01-01' }, oggi), null);
  assert.equal(daRichiamare({ stato: 'interessato' }, oggi), null);
});
