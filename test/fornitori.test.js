// Beni per settore e fornitore, contratti in scadenza, fornitori e offerte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { categoriaBene, analisiBeni, contratto, formaDaNome } from '../public/js/calc.js';
import { openDb, replaceAll, clearAll, loadAll, insert, clean } from '../server/db.js';

test('settore del bene: ricavato dalla tipologia, scelto a mano se indicato', () => {
  const cat = (t, extra = {}) => categoriaBene({ tipologia_bene: t, ...extra });
  assert.equal(cat('PIATTAFORMA AEREA'), 'Piattaforme aeree');
  assert.equal(cat('camion gru'), 'Gru', 'la gru vince sul camion');
  assert.equal(cat('rimorichio'), 'Camion e rimorchi', 'anche con errori di battitura');
  assert.equal(cat('mini escavatore'), 'Escavatori e movimento terra');
  assert.equal(cat('furgoncino'), 'Furgoni e veicoli commerciali');
  assert.equal(cat('finanziamento'), 'Finanziamenti');
  assert.equal(cat('cosa strana'), 'Altro');
  assert.equal(cat('panda', { tipo: 'nlt' }), 'Noleggio (NLT)');
  assert.equal(cat('escavatore', { categoria_bene: 'Macchinari' }), 'Macchinari');
});

test('analisi beni: valore per settore e fornitore, confronto con l\'anno prima', () => {
  const p = (id, anno, tipologia_bene, fornitore, valore_bene, stato = 'conclusa') => ({ id, anno, mese: 5, tipo: 'leasing', stato, tipologia_bene, fornitore, valore_bene });
  const pratiche = [
    p(1, 2026, 'piattaforma aerea', 'CTE', 100000),
    p(2, 2026, 'piattaforma', 'cte ', 50000),
    p(3, 2026, 'escavatore', null, 80000),
    p(4, 2026, 'gru', 'Kato', 999999, 'persa'),
    p(5, 2026, 'camion', 'Volvo', 70000, 'in_elaborazione'),
    p(6, 2025, 'piattaforma aerea', 'CTE', 100000),
  ];
  const a = analisiBeni(pratiche, { anno: 2026 });
  assert.equal(a.valore, 230000, 'solo firmate, escluse perse');
  assert.equal(a.pratiche, 3);
  assert.deepEqual(a.categorie.map((g) => [g.nome, g.valore, g.prec]), [['Piattaforme aeree', 150000, 100000], ['Escavatori e movimento terra', 80000, 0]]);
  assert.deepEqual(a.fornitori.map((g) => [g.nome, g.n, g.valore]), [['CTE', 2, 150000], ['Non indicato', 1, 80000]], 'stesso fornitore scritto in modi diversi');
  assert.equal(analisiBeni(pratiche, { anno: 2026, base: 'pipeline' }).valore, 300000, 'con le pratiche in lavorazione');
  assert.equal(analisiBeni(pratiche, {}).valore, 330000, '"Tutto" somma tutti gli anni');
});

test('contratto: tappe dei promemoria e "già gestito"', () => {
  const p = { stato: 'conclusa', data_firma: '2023-01-31', durata_mesi: 60 };
  assert.equal(contratto({ ...p, stato: 'approvata' }, '2026-12-07'), null, 'solo pratiche concluse');
  assert.equal(contratto({ ...p, durata_mesi: null }, '2026-12-07'), null, 'serve la durata');
  const c = contratto(p, '2026-12-07');
  assert.equal(c.fine, '2028-01-31');
  assert.deepEqual(c.tappe.map((t) => [t.key, t.data]), [['meta', '2025-08-01'], ['75', '2026-11-01'], ['scadenza', '2027-07-31'], ['scaduto', '2028-01-31']]);
  assert.equal(c.tappa.key, '75');
  assert.equal(c.daGestire, true);
  assert.equal(contratto({ ...p, scadenza_vista: '75' }, '2026-12-07').daGestire, false);
  assert.equal(contratto({ ...p, scadenza_vista: 'meta' }, '2026-12-07').daGestire, true, 'tappa nuova dopo quella gestita');
  assert.equal(contratto(p, '2024-01-01').tappa, null, 'prima della metà nessun promemoria');
  assert.equal(contratto({ ...p, data_firma: '2024-08-31', durata_mesi: 6 }, '2025-12-01').fine, '2025-02-28', 'fine mese corretta');
});

test('fornitori e offerte: restano con un nuovo import e si ricollegano al cliente; "elimina tutto" li cancella', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-forn-'));
  try {
    const db = openDb(path.join(dir, 'crm.sqlite'));
    const base = { clienti: [{ _key: 1, ragione_sociale: 'ROSSI SRL' }], pratiche: [], incassi: [], attivita: [], banche: [], tassi: [], obiettivi: [] };
    replaceAll(db, base);
    const cliente = loadAll(db).clienti[0].id;
    const f = insert(db, 'fornitori', clean('fornitori', { ragione_sociale: 'CTE' }));
    insert(db, 'offerte', clean('offerte', { fornitore_id: f, cliente_id: cliente, data: '2026-12-01', bene: 'piattaforma', importo: 90000, stato: 'ricevuta' }));
    assert.throws(() => clean('offerte', { fornitore_id: f, data: '2026-12-01', stato: 'boh' }), /Valore non ammesso/);

    replaceAll(db, { ...base, clienti: [{ _key: 9, ragione_sociale: 'BIANCHI SPA' }, { _key: 1, ragione_sociale: 'ROSSI SRL' }] });
    const all = loadAll(db);
    assert.equal(all.fornitori.length, 1);
    assert.equal(all.offerte.length, 1);
    assert.equal(all.clienti.find((c) => c.id === all.offerte[0].cliente_id)?.ragione_sociale, 'ROSSI SRL');

    db.prepare('DELETE FROM fornitori WHERE id = ?').run(f);
    assert.equal(loadAll(db).offerte.length, 0, 'eliminando il fornitore si eliminano le sue offerte');
    insert(db, 'fornitori', clean('fornitori', { ragione_sociale: 'VARINI' }));
    clearAll(db);
    assert.equal(loadAll(db).fornitori.length, 0);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tipologia di società suggerita dalla ragione sociale', () => {
  assert.equal(formaDaNome('ROSSI S.R.L.'), 'srl');
  assert.equal(formaDaNome('MARIO SRLS'), 'srl');
  assert.equal(formaDaNome('FOLTRAN CLAUDIO & ANTONIO SNC'), 'snc');
  assert.equal(formaDaNome('costruire sas'), 'sas');
  assert.equal(formaDaNome('ALFA S.P.A.'), 'spa');
  assert.equal(formaDaNome('BETA S.A.P.A.'), 'sapa');
  assert.equal(formaDaNome('SOC. COOP. SOCIALE'), 'cooperativa');
  assert.equal(formaDaNome('AGRI S.S.'), 'semplice');
  assert.equal(formaDaNome('C.O.M SERVICE'), null);
  assert.throws(() => clean('clienti', { ragione_sociale: 'X', forma_giuridica: 'ltd' }), /Valore non ammesso/);
});

test('obiettivi valore beni: firmato e in lavorazione per mese e settore, anno precedente', async () => {
  const { riepilogoBeni, beniPerAnno } = await import('../public/js/calc.js');
  const p = (id, anno, mese, tipologia_bene, valore_bene, stato) => ({ id, anno, mese, tipo: 'leasing', stato, tipologia_bene, valore_bene });
  const pratiche = [
    p(1, 2026, 3, 'gru', 300000, 'conclusa'),
    p(2, 2026, 5, 'piattaforma aerea', 100000, 'conclusa'),
    p(3, 2026, 6, 'gru', 200000, 'in_elaborazione'),
    p(4, 2026, null, 'escavatore', 50000, 'conclusa'),
    p(5, 2026, 7, 'gru', 999999, 'persa'),
    p(6, 2025, 4, 'gru', 150000, 'conclusa'),
  ];
  const r = riepilogoBeni(pratiche, 2026);
  assert.equal(r.firmato, 450000, 'comprese le pratiche senza mese, escluse le perse');
  assert.equal(r.lavorazione, 200000);
  assert.equal(r.prec, 150000);
  assert.equal(r.mesi[2].firmato, 300000);
  assert.equal(r.senzaMese.firmato, 50000);
  assert.deepEqual({ ...r.settori.get('Gru') }, { nome: 'Gru', firmato: 300000, lavorazione: 200000, prec: 150000 });
  const anni = beniPerAnno(pratiche, [{ anno: 2026, categoria: '', importo: 2500000 }, { anno: 2026, categoria: 'Gru', importo: 1000000 }]);
  assert.deepEqual(anni.map((a) => [a.anno, a.firmato, a.obiettivo]), [[2026, 450000, 2500000], [2025, 150000, 0]]);
});

test('offerta nella pratica: database esistenti migrati, eliminando la pratica file e offerte restano al cliente', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-off-'));
  try {
    const file = path.join(dir, 'crm.sqlite');
    // Schema di prima: allegati e offerte senza pratica_id.
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE allegati (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL, nome TEXT NOT NULL, mime TEXT, dimensione INTEGER, file TEXT NOT NULL, creato TEXT NOT NULL);
      CREATE TABLE offerte (id INTEGER PRIMARY KEY AUTOINCREMENT, fornitore_id INTEGER NOT NULL, cliente_id INTEGER, data TEXT NOT NULL, bene TEXT, importo REAL, stato TEXT NOT NULL, note TEXT);`);
    old.close();
    const db = openDb(file);
    const c = insert(db, 'clienti', clean('clienti', { ragione_sociale: 'ROSSI SRL' }));
    const p = insert(db, 'pratiche', clean('pratiche', { cliente_id: c, tipo: 'leasing', stato: 'in_attesa' }));
    const f = insert(db, 'fornitori', clean('fornitori', { ragione_sociale: 'CTE' }));
    const o = insert(db, 'offerte', clean('offerte', { fornitore_id: f, cliente_id: c, pratica_id: p, data: '2026-12-01', stato: 'accettata' }));
    db.prepare("INSERT INTO allegati (cliente_id, pratica_id, nome, file, creato) VALUES (?, ?, 'offerta.pdf', 'x', '2026-12-10')").run(c, p);
    db.prepare("INSERT INTO allegati (cliente_id, nome, file, creato) VALUES (?, 'visura.pdf', 'y', '2026-12-10')").run(c);
    const all = loadAll(db);
    assert.deepEqual(all.allegati.map((a) => [a.nome, a.pratica_id]).sort(), [['offerta.pdf', p], ['visura.pdf', null]]);

    db.prepare('DELETE FROM pratiche WHERE id = ?').run(p);
    const dopo = loadAll(db);
    assert.equal(dopo.offerte.find((x) => x.id === o).pratica_id, null);
    assert.ok(dopo.allegati.every((a) => a.pratica_id === null && a.cliente_id === c), 'i file restano documenti del cliente');
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('offerta nella pratica: un nuovo import dell\'Excel la ricollega alla stessa pratica', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-reimp-'));
  try {
    const db = openDb(path.join(dir, 'crm.sqlite'));
    const base = {
      clienti: [{ _key: 1, ragione_sociale: 'ROSSI SRL' }],
      pratiche: [{ _key: 'a', _cliente: 1, numero: 7, anno: 2026, tipologia_bene: 'GRU', tipo: 'leasing', stato: 'in_attesa' }, { _key: 'b', _cliente: 1, numero: 8, anno: 2026, tipologia_bene: 'CAMION', tipo: 'leasing', stato: 'in_attesa' }],
      incassi: [], attivita: [], banche: [], tassi: [], obiettivi: [],
    };
    replaceAll(db, base);
    const prima = loadAll(db);
    const gru = prima.pratiche.find((p) => String(p.numero) === "7");
    const f = insert(db, 'fornitori', clean('fornitori', { ragione_sociale: 'CTE' }));
    insert(db, 'offerte', clean('offerte', { fornitore_id: f, cliente_id: gru.cliente_id, pratica_id: gru.id, data: '2026-12-01', stato: 'accettata' }));
    db.prepare("INSERT INTO allegati (cliente_id, pratica_id, nome, file, creato) VALUES (?, ?, 'offerta.pdf', 'x', '2026-12-10')").run(gru.cliente_id, gru.id);

    // Nuovo import con un cliente in più davanti: gli id di clienti e pratiche cambiano.
    replaceAll(db, { ...base, clienti: [{ _key: 9, ragione_sociale: 'BIANCHI SPA' }, ...base.clienti], pratiche: [{ _key: 'z', _cliente: 9, numero: 1, anno: 2026, tipo: 'leasing', stato: 'in_attesa' }, ...base.pratiche] });
    const dopo = loadAll(db);
    const nuovaGru = dopo.pratiche.find((p) => String(p.numero) === "7");
    assert.notEqual(nuovaGru.id, gru.id);
    assert.equal(dopo.offerte[0].pratica_id, nuovaGru.id);
    assert.equal(dopo.allegati[0].pratica_id, nuovaGru.id);
    assert.equal(dopo.allegati[0].cliente_id, nuovaGru.cliente_id);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
