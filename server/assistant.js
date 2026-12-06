// Assistente AI: modello OpenAI-compatibile con strumenti in sola lettura sui dati del CRM.
// La chiave API resta sul server (variabile AI nel file .env).
import { loadAll } from './db.js';
import { oggiItalia } from './eventi.js';
import {
  calcPratica, competenza, isFirmata, isKO, riepilogoAnno, analisiProvvigioni, daRichiamare,
  rataConAnticipo, rataCostante, STATI_PRATICA, STATI_CLIENTE, MESI, FONTI,
} from '../public/js/calc.js';

const BASE_URL = process.env.AI_BASE_URL || 'https://net.narsill.io/v1';
const MODEL = process.env.AI_MODEL || 'GLM-4.7';
const API_KEY = () => process.env.AI || process.env.AI_API_KEY || '';
const MAX_STEPS = 8;
const MAX_TOOL_CHARS = 14000;

export const assistantConfigured = () => !!API_KEY();
export const assistantModel = MODEL;

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const r2 = (v) => Math.round(v * 100) / 100;

function context(db) {
  const all = loadAll(db);
  const extraBy = new Map();
  for (const e of all.extra) extraBy.set(e.pratica_id, [...(extraBy.get(e.pratica_id) || []), e]);
  const clienti = new Map(all.clienti.map((c) => [c.id, c]));
  return { ...all, extraBy, clientiById: clienti };
}

const praticaBreve = (ctx, p) => {
  const c = calcPratica(p, ctx.extraBy.get(p.id) || []);
  const comp = competenza(p);
  return {
    id: p.id, numero: p.numero, tipo: p.tipo, cliente: ctx.clientiById.get(p.cliente_id)?.ragione_sociale ?? null, cliente_id: p.cliente_id,
    esito: STATI_PRATICA[p.stato], firmata: isFirmata(p), banca: p.banca, bene: p.tipologia_bene, fornitore: p.fornitore, valore_bene: p.valore_bene,
    competenza: comp.mese ? `${MESI[comp.mese - 1]} ${comp.anno}` : comp.anno, data_incarico: p.data_incarico, data_firma: p.data_firma,
    provvigione_agente: r2(c.totaleAgente), provvigione_pagata: p.provv_pagata === 1, commento: p.esito_note,
  };
};

const clienteBreve = (c, oggi) => ({
  id: c.id, ragione_sociale: c.ragione_sociale, stato: STATI_CLIENTE[c.stato] ?? null, settore: c.settore, provincia: c.provincia,
  referente: c.referente, telefono: c.telefono, email: c.email, follow_up: c.follow_up, primo_contatto: c.data_primo_contatto,
  ultima_modifica: c.ultimo_aggiornamento, da_richiamare_dal: daRichiamare(c, oggi), quando_acquistare: c.quando_acquistare,
});

const findCliente = (ctx, { id, nome }) => {
  if (id) return ctx.clientiById.get(Number(id));
  const q = norm(nome);
  return ctx.clienti.find((c) => norm(c.ragione_sociale) === q) || ctx.clienti.find((c) => norm(c.ragione_sociale).includes(q));
};

const page = (items, limit = 40) => ({ totale: items.length, mostrati: Math.min(items.length, limit), risultati: items.slice(0, limit) });

// ---------- Strumenti ----------
const TOOLS = {
  panoramica: {
    description: 'Panoramica generale del CRM: conteggi, pratiche attive, firmato/incassato dell\'anno corrente, promemoria.',
    parameters: { type: 'object', properties: {} },
    run(ctx) {
      const oggi = oggiItalia();
      const anno = Number(oggi.slice(0, 4));
      const r = riepilogoAnno(anno, ctx.pratiche, ctx.extraBy, ctx.incassi, ctx.obiettivi, ctx.settings.obiettivo_mensile);
      const stati = {};
      for (const p of ctx.pratiche) stati[STATI_PRATICA[p.stato]] = (stati[STATI_PRATICA[p.stato]] || 0) + 1;
      return {
        oggi, clienti: ctx.clienti.length, pratiche: ctx.pratiche.length, pratiche_per_esito: stati,
        anno, obiettivo_annuale: r.obiettivoAnnuale, firmato: r2(r.firmato), aperto: r2(r.aperto), incassato: r2(r.incassato),
        clienti_da_richiamare: ctx.clienti.filter((c) => daRichiamare(c, oggi)).length,
        follow_up_scaduti: ctx.clienti.filter((c) => c.follow_up && c.follow_up < oggi && !['non_interessato', 'chiuso_perso'].includes(c.stato)).length,
        attivita_aperte_scadute: ctx.attivita.filter((a) => !a.completata && a.data < oggi).length,
      };
    },
  },
  cerca_clienti: {
    description: 'Cerca clienti/lead. Tutti i filtri sono opzionali. Restituisce dati anagrafici, stato, follow-up e promemoria.',
    parameters: {
      type: 'object',
      properties: {
        testo: { type: 'string', description: 'Testo libero (nome, referente, telefono, note)' },
        stato: { type: 'string', enum: Object.keys(STATI_CLIENTE) },
        settore: { type: 'string' },
        provincia: { type: 'string', description: 'Sigla provincia, es. VR' },
        da_richiamare: { type: 'boolean', description: 'Solo clienti senza contatti da almeno 3 settimane' },
        follow_up_scaduti: { type: 'boolean' },
        ordina: {
          type: 'string',
          enum: ['nome', 'da_richiamare_recenti', 'ultima_modifica_recente', 'ultima_modifica_vecchia', 'follow_up'],
          description: 'Ordinamento. Con da_richiamare il default è da_richiamare_recenti (promemoria scattati più di recente prima, come in dashboard).',
        },
        limit: { type: 'integer' },
      },
    },
    run(ctx, a) {
      const oggi = oggiItalia();
      const q = norm(a.testo);
      const list = ctx.clienti.filter((c) =>
        (!q || norm(`${c.ragione_sociale} ${c.referente} ${c.telefono} ${c.email} ${c.note} ${c.note_extra}`).includes(q)) &&
        (!a.stato || c.stato === a.stato) &&
        (!a.settore || norm(c.settore).includes(norm(a.settore))) &&
        (!a.provincia || norm(c.provincia) === norm(a.provincia)) &&
        (!a.da_richiamare || daRichiamare(c, oggi)) &&
        (!a.follow_up_scaduti || (c.follow_up && c.follow_up < oggi)));
      const out = list.map((c) => clienteBreve(c, oggi));
      const key = { da_richiamare_recenti: ['da_richiamare_dal', -1], ultima_modifica_recente: ['ultima_modifica', -1], ultima_modifica_vecchia: ['ultima_modifica', 1], follow_up: ['follow_up', 1] }[a.ordina || (a.da_richiamare ? 'da_richiamare_recenti' : 'nome')];
      if (key) out.sort((x, y) => String(x[key[0]] ?? '').localeCompare(String(y[key[0]] ?? '')) * key[1]);
      return page(out, a.limit || 40);
    },
  },
  dettaglio_cliente: {
    description: 'Scheda completa di un cliente: anagrafica, note, pratiche con provvigioni, attività, timeline delle modifiche e allegati.',
    parameters: { type: 'object', properties: { id: { type: 'integer' }, nome: { type: 'string' } } },
    run(ctx, a, db) {
      const c = findCliente(ctx, a);
      if (!c) return { errore: 'Cliente non trovato' };
      return {
        ...clienteBreve(c, oggiItalia()), cosa_mi_ha_detto: c.note, altre_note: c.note_extra, mail_inviata: c.mail_inviata === 1,
        pratiche: ctx.pratiche.filter((p) => p.cliente_id === c.id).map((p) => praticaBreve(ctx, p)),
        attivita: ctx.attivita.filter((x) => x.cliente_id === c.id).map(({ data, titolo, completata }) => ({ data, titolo, completata: !!completata })),
        timeline: db.prepare('SELECT ts, testo FROM eventi WHERE cliente_id = ? ORDER BY ts DESC LIMIT 20').all(c.id),
        allegati: ctx.allegati.filter((x) => x.cliente_id === c.id).map((x) => x.nome),
      };
    },
  },
  cerca_pratiche: {
    description: 'Cerca pratiche leasing/NLT con provvigione agente calcolata. Filtri opzionali.',
    parameters: {
      type: 'object',
      properties: {
        testo: { type: 'string', description: 'Testo libero su cliente, banca, bene, fornitore, commento' },
        cliente: { type: 'string' },
        anno: { type: 'integer', description: 'Anno di competenza' },
        mese: { type: 'integer', description: '1-12' },
        esito: { type: 'string', enum: Object.keys(STATI_PRATICA) },
        banca: { type: 'string' },
        tipo: { type: 'string', enum: ['leasing', 'nlt'] },
        solo_firmate: { type: 'boolean' },
        escludi_perse: { type: 'boolean', description: 'Esclude perse e bocciate' },
        limit: { type: 'integer' },
      },
    },
    run(ctx, a) {
      const q = norm(a.testo);
      const list = ctx.pratiche.filter((p) => {
        const c = competenza(p);
        const cl = ctx.clientiById.get(p.cliente_id)?.ragione_sociale;
        return (!q || norm(`${cl} ${p.banca} ${p.tipologia_bene} ${p.fornitore} ${p.esito_note} ${p.numero}`).includes(q)) &&
          (!a.cliente || norm(cl).includes(norm(a.cliente))) && (!a.anno || c.anno === a.anno) && (!a.mese || c.mese === a.mese) &&
          (!a.esito || p.stato === a.esito) && (!a.banca || norm(p.banca).includes(norm(a.banca))) && (!a.tipo || p.tipo === a.tipo) &&
          (!a.solo_firmate || isFirmata(p)) && (!a.escludi_perse || !isKO(p));
      }).map((p) => praticaBreve(ctx, p));
      const somma = r2(list.reduce((s, p) => s + p.provvigione_agente, 0));
      return { ...page(list, a.limit || 40), somma_provvigioni_agente: somma, somma_valore_beni: r2(list.reduce((s, p) => s + (p.valore_bene || 0), 0)) };
    },
  },
  dettaglio_pratica: {
    description: 'Tutti i campi di una pratica e la catena provvigionale completa (Uninet → Mercurio → agente), polizza ed extra.',
    parameters: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    run(ctx, a) {
      const p = ctx.pratiche.find((x) => x.id === Number(a.id));
      if (!p) return { errore: 'Pratica non trovata' };
      const c = calcPratica(p, ctx.extraBy.get(p.id) || []);
      return {
        ...p, cliente: ctx.clientiById.get(p.cliente_id)?.ragione_sociale, esito: STATI_PRATICA[p.stato],
        calcolo: {
          uninet: r2(c.uninet), mercurio: r2(c.mercurio), agente_provvigione: r2(c.provvAgente), agente_polizza: r2(c.polizzaAgente), agente_premio: r2(c.premioAgente),
          extra: c.extra.map((e) => ({ tipo: e.tipo, importo: e.importo, livello: e.livello, agente: r2(e.agente) })),
          totale_agente: r2(c.totaleAgente), lasciato_a_mercurio: r2(c.nettoMercurio), lasciato_a_uninet: r2(c.uninetLasciato),
        },
      };
    },
  },
  riepilogo_anno: {
    description: 'Obiettivi e risultati mese per mese di un anno: obiettivo, firmato, in lavorazione, aperto, incassato, trimestri.',
    parameters: { type: 'object', properties: { anno: { type: 'integer' } }, required: ['anno'] },
    run(ctx, a) {
      const r = riepilogoAnno(a.anno, ctx.pratiche, ctx.extraBy, ctx.incassi, ctx.obiettivi, ctx.settings.obiettivo_mensile);
      return {
        anno: a.anno, obiettivo_annuale: r.obiettivoAnnuale, firmato: r2(r.firmato), aperto: r2(r.aperto), incassato: r2(r.incassato),
        mesi: r.mesi.map((m) => ({ mese: m.nome, obiettivo: m.obiettivo, firmato: r2(m.firmato), in_lavorazione: r2(m.lavorazione), incassato: r2(m.incassato), pratiche: m.pratiche })),
        trimestri: r.trimestri.map((q) => ({ nome: q.nome, obiettivo: q.obiettivo, firmato: r2(q.firmato), delta: r2(q.delta) })),
      };
    },
  },
  analisi_provvigioni: {
    description: 'Da dove arrivano le provvigioni dell\'agente (leasing, NLT, polizze, Sabatini, iperammortamento, mandati, altro) e quanto è rimasto a Mercurio, Uninet e segnalatore.',
    parameters: { type: 'object', properties: { anno: { type: 'integer' }, base: { type: 'string', enum: ['firmato', 'pipeline'], description: 'firmato = solo pratiche firmate; pipeline = tutte tranne perse/bocciate' } } },
    run(ctx, a) {
      const r = analisiProvvigioni(ctx.pratiche, ctx.extraBy, { anno: a.anno, base: a.base || 'firmato' });
      return {
        anno: a.anno ?? 'tutti', base: a.base || 'firmato', pratiche: r.pratiche, totale_agente: r2(r.tu),
        per_fonte: Object.fromEntries(FONTI.map(([k, l]) => [l, r2(r.tot[k])])),
        lasciato_a_mercurio: r2(r.tot.mercurio), lasciato_a_uninet: r2(r.tot.uninet), segnalatore_nlt: r2(r.tot.segnalatore),
      };
    },
  },
  attivita: {
    description: 'Attività del calendario in un intervallo di date (YYYY-MM-DD) e follow-up dei clienti nello stesso periodo.',
    parameters: { type: 'object', properties: { da: { type: 'string' }, a: { type: 'string' }, solo_aperte: { type: 'boolean' } } },
    run(ctx, a) {
      const da = a.da || '0000', al = a.a || '9999';
      const att = ctx.attivita.filter((x) => x.data >= da && x.data <= al && (!a.solo_aperte || !x.completata))
        .map((x) => ({ data: x.data, ora: x.ora, titolo: x.titolo, completata: !!x.completata, cliente: ctx.clientiById.get(x.cliente_id)?.ragione_sociale ?? null }));
      const fu = ctx.clienti.filter((c) => c.follow_up && c.follow_up >= da && c.follow_up <= al).map((c) => ({ data: c.follow_up, cliente: c.ragione_sociale, stato: STATI_CLIENTE[c.stato] ?? null }));
      return { attivita: page(att, 60), follow_up: page(fu, 60) };
    },
  },
  incassi: {
    description: 'Incassi registrati (eventualmente di un anno) con totale.',
    parameters: { type: 'object', properties: { anno: { type: 'integer' } } },
    run(ctx, a) {
      const list = ctx.incassi.filter((i) => !a.anno || i.data.startsWith(String(a.anno)))
        .map((i) => ({ data: i.data, importo: i.importo, cliente: ctx.clientiById.get(i.cliente_id)?.ragione_sociale ?? null, note: i.note }));
      return { ...page(list, 60), totale: r2(list.reduce((s, i) => s + i.importo, 0)) };
    },
  },
  banche: {
    description: 'Legenda banche: importo minimo, anni usato, anticipo, MCC, tempi di delibera, note; più le note generali.',
    parameters: { type: 'object', properties: {} },
    run: (ctx) => ({ banche: ctx.banche.map(({ id, ...b }) => b), note_generali: ctx.settings.note_banche, tassi_riferimento: ctx.tassi.map(({ id, ...t }) => t), euribor: ctx.settings.euribor, irs: ctx.settings.irs }),
  },
  calcola_rata: {
    description: 'Calcola la rata leasing. tipo "anticipo" (riscatto attualizzato) oppure "costante". Percentuali come numeri decimali (es. 0.0748 = 7,48%).',
    parameters: {
      type: 'object',
      properties: { tipo: { type: 'string', enum: ['anticipo', 'costante'] }, prezzo: { type: 'number' }, anticipo_perc: { type: 'number' }, tan: { type: 'number' }, durata_mesi: { type: 'integer' }, riscatto_perc: { type: 'number' } },
      required: ['tipo', 'prezzo', 'tan', 'durata_mesi'],
    },
    run(ctx, a) {
      const base = { prezzo: a.prezzo, tan: a.tan, durata: a.durata_mesi, riscattoPerc: a.riscatto_perc ?? 0.01 };
      const r = a.tipo === 'costante' ? rataCostante(base) : rataConAnticipo({ ...base, anticipo: a.prezzo * (a.anticipo_perc ?? 0) });
      return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, r2(v * (k === 'tassoMensile' ? 100 : 1))]));
    },
  },
};

const SYSTEM = (oggi, nome) => `Sei l'assistente del CRM di ${nome || 'un agente'} che segue pratiche di leasing, finanziamento e noleggio a lungo termine (NLT) per aziende.
Oggi è ${oggi}. Rispondi sempre in italiano, in modo conciso e pratico.

Regole:
- Per qualsiasi dato usa gli strumenti: non inventare mai numeri, nomi o date. Se un dato non c'è, dillo.
- Puoi chiamare più strumenti in sequenza. Gli ID restituiti servono per i dettagli.
- Importi in euro con formato italiano (es. 1.234,56 €). Date nel formato gg/mm/aaaa.
- Per elenchi di più elementi usa tabelle markdown brevi; evidenzia in **grassetto** il dato chiave.
- Sei in sola lettura: non puoi modificare dati. Se l'utente chiede di modificare qualcosa, spiega dove farlo nel CRM.

Concetti del CRM:
- Catena provvigionale: con % a livello Uninet (quasi tutte le banche, Sabatini, iperammortamento) 1000 € → Mercurio 700 € → agente 490 €. Con % a livello Mercurio (banca IFIS e polizze) 1000 € → agente 700 €. Le quote possono variare per pratica.
- "Firmato" = pratiche firmate (data firma, esito "Conclusa" o segnate come firmate). "Aperto/pipeline" = tutte tranne perse e bocciate.
- Esiti pratica: in attesa, in elaborazione, approvata, conclusa (firmata), bocciata, persa.
- Un cliente è "da richiamare" se non ha contatti/modifiche da almeno 3 settimane e nessun follow-up futuro.`;

async function chat(messages, tools) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, tools, tool_choice: 'auto', temperature: 0.2, max_tokens: 2000 }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`Servizio AI non disponibile (${res.status})`);
  const json = await res.json();
  const msg = json.choices?.[0]?.message;
  if (!msg) throw new Error('Risposta AI non valida');
  return msg;
}

/** Esegue una conversazione: messages = [{role:'user'|'assistant', content}] (solo testo). */
export async function ask(db, history) {
  if (!assistantConfigured()) throw Object.assign(new Error('Assistente non configurato: manca la chiave AI nel file .env'), { status: 503 });
  const turns = (Array.isArray(history) ? history : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
  if (!turns.length || turns[turns.length - 1].role !== 'user') throw Object.assign(new Error('Domanda mancante'), { status: 400 });

  const ctx = context(db);
  const tools = Object.entries(TOOLS).map(([name, t]) => ({ type: 'function', function: { name, description: t.description, parameters: t.parameters } }));
  const messages = [{ role: 'system', content: SYSTEM(oggiItalia(), ctx.settings.nome_utente) }, ...turns];
  const usati = [];
  for (let step = 0; step < MAX_STEPS; step++) {
    const msg = await chat(messages, tools);
    if (!msg.tool_calls?.length) return { reply: (msg.content || '').trim() || 'Non ho trovato una risposta.', strumenti: usati };
    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      const tool = TOOLS[call.function?.name];
      let out;
      try {
        const args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        out = tool ? tool.run(ctx, args, db) : { errore: 'Strumento sconosciuto' };
        if (tool) usati.push(call.function.name);
      } catch (e) {
        out = { errore: `Argomenti non validi: ${e.message}` };
      }
      let text = JSON.stringify(out);
      if (text.length > MAX_TOOL_CHARS) text = `${text.slice(0, MAX_TOOL_CHARS)}… [troncato: restringi la ricerca con dei filtri]`;
      messages.push({ role: 'tool', tool_call_id: call.id, content: text });
    }
  }
  return { reply: 'Ho raggiunto il limite di passaggi senza una risposta completa: prova a fare una domanda più specifica.', strumenti: usati };
}
