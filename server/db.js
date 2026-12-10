import { DatabaseSync, backup } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Spec delle tabelle: unica fonte per schema SQL e validazione input.
// Tipi: text, num, int, bool, date (YYYY-MM-DD), enum:[...]; "!" = obbligatorio.
export const TABLES = {
  clienti: {
    ragione_sociale: 'text!',
    forma_giuridica: 'enum:semplice,individuale,snc,sas,spa,sapa,srl,cooperativa',
    settore: 'text',
    provincia: 'text',
    referente: 'text',
    referente_cognome: 'text',
    partita_iva: 'text',
    codice_fiscale: 'text',
    indirizzo: 'text',
    comune: 'text',
    cap: 'text',
    email: 'text',
    telefono: 'text',
    stato: 'enum:cold_call,gatekeeping,interessato,in_trattativa,cliente,al_momento_no,non_interessato,chiuso_perso',
    mail_inviata: 'bool',
    data_primo_contatto: 'date',
    follow_up: 'date',
    quando_acquistare: 'text',
    note: 'text',
    note_extra: 'text',
    ultimo_aggiornamento: 'date',
  },
  pratiche: {
    tipo: 'enum:leasing,nlt!',
    numero: 'text',
    anno: 'int',
    mese: 'int',
    cliente_id: 'int',
    banca: 'text',
    tipologia_bene: 'text',
    categoria_bene: 'text', // settore scelto a mano; se vuoto si ricava dalla tipologia
    fornitore: 'text',
    valore_bene: 'num',
    anticipo: 'text',
    durata_mesi: 'int',
    canone_mensile: 'num',
    riscatto_perc: 'num',
    tipo_polizza: 'text',
    canone_polizza: 'num',
    tasso_tipo: 'enum:fisso,variabile',
    tasso: 'num',
    sabatini: 'bool',
    sabatini_piano: 'bool',
    industria40: 'bool',
    costo_interno: 'num',
    data_incarico: 'date',
    data_istruttoria: 'date',
    data_esito: 'date',
    data_firma: 'date',
    firmata: 'bool',
    stato: 'enum:in_attesa,in_elaborazione,approvata,conclusa,bocciata,persa!',
    esito_note: 'text',
    perc_provvigione: 'num',
    livello_provvigione: 'enum:uninet,mercurio',
    provvigione_lorda: 'num',
    quota_segnalatore: 'num',
    polizza: 'num',
    premio_polizza: 'num',
    quota_mercurio: 'num',
    quota_agente: 'num',
    provv_pagata: 'bool',
    polizza_pagata: 'bool',
    referente_nome: 'text',
    referente_telefono: 'text',
    note: 'text',
    scadenza_vista: 'text', // ultima tappa del contratto (metà, 75%, in scadenza, scaduto) già gestita
  },
  fornitori: {
    ragione_sociale: 'text!',
    categoria: 'text',
    referente: 'text',
    telefono: 'text',
    email: 'text',
    provincia: 'text',
    note: 'text',
  },
  offerte: {
    fornitore_id: 'int!',
    cliente_id: 'int',
    pratica_id: 'int',
    data: 'date!',
    bene: 'text',
    importo: 'num',
    stato: 'enum:ricevuta,inviata,accettata,scartata!',
    note: 'text',
  },
  pratica_extra: {
    pratica_id: 'int!',
    tipo: 'text!',
    importo: 'num',
    livello: 'enum:uninet,mercurio!',
  },
  incassi: {
    data: 'date!',
    importo: 'num!',
    cliente_id: 'int',
    pratica_id: 'int',
    note: 'text',
  },
  attivita: {
    data: 'date!',
    ora: 'text',
    titolo: 'text!',
    note: 'text',
    cliente_id: 'int',
    pratica_id: 'int',
    completata: 'bool',
  },
  banche: {
    nome: 'text!',
    importo_minimo: 'text',
    anni_usato: 'text',
    anticipo: 'text',
    mcc: 'text',
    delibera: 'text',
    note: 'text',
    documenti_capitali: 'text', // documenti che chiede questa banca, uno per riga
    documenti_persone: 'text',
  },
  tassi: {
    categoria: 'text!',
    descrizione: 'text',
    provvigione: 'num',
    tasso: 'num',
    durata: 'text',
    anticipo: 'text',
    note: 'text',
  },
};

const FK = {
  pratiche: { cliente_id: 'clienti(id) ON DELETE RESTRICT' },
  pratica_extra: { pratica_id: 'pratiche(id) ON DELETE CASCADE' },
  incassi: { cliente_id: 'clienti(id) ON DELETE SET NULL', pratica_id: 'pratiche(id) ON DELETE SET NULL' },
  attivita: { cliente_id: 'clienti(id) ON DELETE SET NULL', pratica_id: 'pratiche(id) ON DELETE SET NULL' },
  offerte: { fornitore_id: 'fornitori(id) ON DELETE CASCADE', cliente_id: 'clienti(id) ON DELETE SET NULL', pratica_id: 'pratiche(id) ON DELETE SET NULL' },
};

export const DEFAULT_SETTINGS = {
  nome_utente: 'Alberto',
  quota_mercurio: 0.7,
  quota_agente: 0.7,
  obiettivo_mensile: 5000,
  euribor: 0.024,
  irs: 0.0253,
  note_banche: '',
};

const sqlType = (t) => ({ num: 'REAL', int: 'INTEGER', bool: 'INTEGER' })[t.replace('!', '').split(':')[0]] || 'TEXT';

export function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  for (const [table, cols] of Object.entries(TABLES)) {
    const defs = Object.entries(cols).map(([c, t]) => {
      const fk = FK[table]?.[c];
      return `${c} ${sqlType(t)}${t.endsWith('!') ? ' NOT NULL' : ''}${fk ? ` REFERENCES ${fk}` : ''}`;
    });
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${defs.join(', ')})`);
    // Migrazione additiva: aggiunge le colonne nuove a database esistenti.
    const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name));
    for (const [c, t] of Object.entries(cols)) {
      const fk = FK[table]?.[c];
      if (!existing.has(c)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${c} ${sqlType(t)}${fk ? ` REFERENCES ${fk}` : ''}`);
    }
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS obiettivi (anno INTEGER NOT NULL, mese INTEGER NOT NULL CHECK (mese BETWEEN 0 AND 12), importo REAL NOT NULL, PRIMARY KEY (anno, mese));
    -- Obiettivi sul valore dei beni firmati: categoria '' = totale, altrimenti un settore (CATEGORIE_BENE).
    CREATE TABLE IF NOT EXISTS obiettivi_beni (anno INTEGER NOT NULL, categoria TEXT NOT NULL DEFAULT '', importo REAL NOT NULL, PRIMARY KEY (anno, categoria));
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS eventi (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, pratica_id INTEGER, ts TEXT NOT NULL, tipo TEXT NOT NULL, testo TEXT);
    -- pratica_id valorizzato = file dell'offerta di quella pratica; NULL = documento del cliente.
    CREATE TABLE IF NOT EXISTS allegati (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, pratica_id INTEGER REFERENCES pratiche(id) ON DELETE SET NULL, nome TEXT NOT NULL, mime TEXT, dimensione INTEGER, file TEXT NOT NULL, creato TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ix_eventi_cliente ON eventi(cliente_id, ts);
    CREATE INDEX IF NOT EXISTS ix_allegati_cliente ON allegati(cliente_id);
    CREATE INDEX IF NOT EXISTS ix_pratiche_cliente ON pratiche(cliente_id);
    CREATE INDEX IF NOT EXISTS ix_extra_pratica ON pratica_extra(pratica_id);
    CREATE INDEX IF NOT EXISTS ix_attivita_data ON attivita(data);
    CREATE INDEX IF NOT EXISTS ix_offerte_fornitore ON offerte(fornitore_id);
  `);
  if (!db.prepare('PRAGMA table_info(allegati)').all().some((r) => r.name === 'pratica_id')) {
    db.exec('ALTER TABLE allegati ADD COLUMN pratica_id INTEGER REFERENCES pratiche(id) ON DELETE SET NULL');
  }
  return db;
}

export class ValidationError extends Error {
  constructor(msg) {
    super(msg);
    this.status = 400;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida e normalizza un record secondo la spec. partial=true per gli update. */
export function clean(table, input, partial = false) {
  const spec = TABLES[table];
  if (!spec) throw new ValidationError('Tabella sconosciuta');
  if (!input || typeof input !== 'object') throw new ValidationError('Dati mancanti');
  const out = {};
  for (const [col, rawType] of Object.entries(spec)) {
    const required = rawType.endsWith('!');
    const [type, opts] = rawType.replace('!', '').split(':');
    if (!(col in input)) {
      if (required && !partial) throw new ValidationError(`Campo obbligatorio: ${col}`);
      continue;
    }
    let v = input[col];
    if (v === '' || v === undefined) v = null;
    if (v !== null) {
      if (type === 'num' || type === 'int') {
        v = Number(v);
        if (!Number.isFinite(v)) throw new ValidationError(`Valore numerico non valido: ${col}`);
        if (type === 'int') v = Math.round(v);
      } else if (type === 'bool') {
        v = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
      } else if (type === 'date') {
        if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) throw new ValidationError(`Data non valida: ${col}`);
      } else if (type === 'enum') {
        if (!opts.split(',').includes(v)) throw new ValidationError(`Valore non ammesso per ${col}`);
      } else {
        v = String(v).slice(0, 10000);
      }
    }
    if (v === null && required) throw new ValidationError(`Campo obbligatorio: ${col}`);
    out[col] = v;
  }
  return out;
}

export function insert(db, table, row) {
  const cols = Object.keys(row);
  const sql = cols.length
    ? `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`
    : `INSERT INTO ${table} DEFAULT VALUES`;
  return Number(db.prepare(sql).run(...cols.map((c) => row[c])).lastInsertRowid);
}

export function update(db, table, id, row) {
  const cols = Object.keys(row);
  if (!cols.length) return;
  db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => row[c]), id);
}

export function getSettings(db) {
  const s = { ...DEFAULT_SETTINGS };
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    s[key] = typeof DEFAULT_SETTINGS[key] === 'number' ? Number(value) : value;
  }
  return s;
}

export function setSettings(db, values) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(values)) {
    if (!(k in DEFAULT_SETTINGS)) throw new ValidationError(`Impostazione sconosciuta: ${k}`);
    if (typeof DEFAULT_SETTINGS[k] === 'number' && !Number.isFinite(Number(v))) throw new ValidationError(`Valore non valido: ${k}`);
    stmt.run(k, String(v ?? ''));
  }
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export async function backupTo(db, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await backup(db, file);
  return file;
}

export function loadAll(db) {
  const all = (t, order = 'id') => db.prepare(`SELECT * FROM ${t} ORDER BY ${order}`).all();
  return {
    clienti: all('clienti', 'ragione_sociale COLLATE NOCASE'),
    pratiche: all('pratiche', 'anno DESC, mese DESC, id DESC'),
    extra: all('pratica_extra'),
    incassi: all('incassi', 'data DESC'),
    attivita: all('attivita', 'data, ora'),
    banche: all('banche'),
    tassi: all('tassi'),
    fornitori: all('fornitori', 'ragione_sociale COLLATE NOCASE'),
    offerte: all('offerte', 'data DESC, id DESC'),
    obiettivi: db.prepare('SELECT * FROM obiettivi ORDER BY anno, mese').all(),
    obiettivi_beni: db.prepare('SELECT * FROM obiettivi_beni ORDER BY anno, categoria').all(),
    allegati: db.prepare('SELECT id, cliente_id, pratica_id, nome, mime, dimensione, creato FROM allegati ORDER BY creato DESC').all(),
    settings: getSettings(db),
  };
}

/** Tabelle che arrivano dall'Excel, in ordine di eliminazione (prima i dipendenti). */
const DATA_TABLES = ['pratica_extra', 'incassi', 'attivita', 'eventi', 'allegati', 'pratiche', 'clienti', 'banche', 'tassi', 'obiettivi'];
/** Tabelle che esistono solo nel CRM: l'import le conserva, "elimina tutti i dati" no. */
const SOLO_CRM = ['offerte', 'fornitori', 'obiettivi_beni'];

/** Svuota tutti i dati del CRM (non le impostazioni). */
export function clearAll(db) {
  transaction(db, () => {
    for (const t of [...SOLO_CRM, ...DATA_TABLES]) db.exec(`DELETE FROM ${t}`);
    db.exec('DELETE FROM sqlite_sequence');
  });
}

/**
 * Sostituisce tutti i dati con quelli importati (in un'unica transazione).
 * Allegati, timeline, fornitori e offerte non esistono nell'Excel: vengono conservati e ricollegati al cliente con lo stesso nome.
 */
export function replaceAll(db, data) {
  transaction(db, () => {
    const keep = (t) => db.prepare(`SELECT x.*, c.ragione_sociale AS _nome FROM ${t} x JOIN clienti c ON c.id = x.cliente_id`).all();
    // Offerte e file dell'offerta tornano sulla pratica equivalente (stesso cliente, numero, anno e bene).
    const chiavePratica = (clienteId, p) => (p.numero == null ? null : [clienteId, p.numero, p.anno, p.tipologia_bene].join('|'));
    const vecchiePratiche = new Map(db.prepare('SELECT p.id, p.numero, p.anno, p.tipologia_bene, c.ragione_sociale AS _nome FROM pratiche p JOIN clienti c ON c.id = p.cliente_id').all().map((p) => [p.id, p]));
    const allegati = keep('allegati');
    const eventi = keep('eventi');
    const offerte = keep('offerte');
    for (const t of DATA_TABLES) db.exec(`DELETE FROM ${t}`);
    db.exec('DELETE FROM sqlite_sequence');
    const clienteIds = new Map();
    const byName = new Map();
    for (const c of data.clienti) {
      const id = insert(db, 'clienti', clean('clienti', c));
      clienteIds.set(c._key, id);
      if (!byName.has(c.ragione_sociale.trim().toUpperCase())) byName.set(c.ragione_sociale.trim().toUpperCase(), id);
    }
    const relink = (nome) => {
      const k = nome.trim().toUpperCase();
      if (!byName.has(k)) byName.set(k, insert(db, 'clienti', clean('clienti', { ragione_sociale: nome })));
      return byName.get(k);
    };
    const nuovePratiche = new Map();
    for (const p of data.pratiche) {
      const row = clean('pratiche', { ...p, cliente_id: clienteIds.get(p._cliente) ?? null });
      const id = insert(db, 'pratiche', row);
      const k = chiavePratica(row.cliente_id, row);
      if (k) nuovePratiche.set(k, nuovePratiche.has(k) ? null : id); // chiave ambigua: non ricollego
      for (const e of p.extra || []) insert(db, 'pratica_extra', clean('pratica_extra', { ...e, pratica_id: id }));
    }
    const praticaDi = (clienteId, vecchiaId) => {
      const v = vecchiePratiche.get(vecchiaId);
      return (v && nuovePratiche.get(chiavePratica(clienteId, v))) ?? null;
    };
    const insA = db.prepare('INSERT INTO allegati (cliente_id, pratica_id, nome, mime, dimensione, file, creato) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const a of allegati) {
      const cid = relink(a._nome);
      insA.run(cid, praticaDi(cid, a.pratica_id), a.nome, a.mime, a.dimensione, a.file, a.creato);
    }
    const insE = db.prepare('INSERT INTO eventi (cliente_id, ts, tipo, testo) VALUES (?, ?, ?, ?)');
    for (const e of eventi) insE.run(relink(e._nome), e.ts, e.tipo, e.testo);
    const updO = db.prepare('UPDATE offerte SET cliente_id = ?, pratica_id = ? WHERE id = ?');
    for (const o of offerte) {
      const cid = relink(o._nome);
      updO.run(cid, praticaDi(cid, o.pratica_id), o.id);
    }
    for (const i of data.incassi) insert(db, 'incassi', clean('incassi', i));
    for (const a of data.attivita) insert(db, 'attivita', clean('attivita', a));
    for (const b of data.banche) insert(db, 'banche', clean('banche', b));
    for (const t of data.tassi) insert(db, 'tassi', clean('tassi', t));
    const ob = db.prepare('INSERT OR REPLACE INTO obiettivi (anno, mese, importo) VALUES (?, ?, ?)');
    for (const o of data.obiettivi) ob.run(o.anno, o.mese, o.importo);
    if (Object.keys(data.settings || {}).length) setSettings(db, data.settings);
  });
}
