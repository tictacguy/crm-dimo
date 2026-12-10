import { useState, useEffect } from '/vendor/preact.js';
import { toast } from './ui.js';
import { chiaveFornitore } from './calc.js';

// Stato globale: tutti i dati vengono caricati una volta (dataset piccolo) e aggiornati dopo ogni modifica.
let data = null;
let derivedCache = null;
const listeners = new Set();

function emit() {
  derivedCache = null;
  listeners.forEach((l) => l());
}

export function useData() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return data;
}

/** Mappe derivate, ricalcolate solo quando i dati cambiano. */
export function derived() {
  if (derivedCache || !data) return derivedCache;
  const extraBy = new Map();
  for (const e of data.extra) extraBy.set(e.pratica_id, [...(extraBy.get(e.pratica_id) || []), e]);
  const clientiById = new Map(data.clienti.map((c) => [c.id, c]));
  const praticheByCliente = new Map();
  for (const p of data.pratiche) praticheByCliente.set(p.cliente_id, [...(praticheByCliente.get(p.cliente_id) || []), p]);
  const clientiItems = data.clienti.map((c) => ({ id: c.id, label: c.ragione_sociale, sub: [c.provincia, c.referente].filter(Boolean).join(' · ') }));
  // Le pratiche indicano il fornitore per nome: le collego alla scheda con lo stesso nome.
  const praticheByFornitore = new Map();
  for (const p of data.pratiche) {
    const k = chiaveFornitore(p.fornitore);
    if (k) praticheByFornitore.set(k, [...(praticheByFornitore.get(k) || []), p]);
  }
  const offerteByFornitore = new Map();
  for (const o of data.offerte) offerteByFornitore.set(o.fornitore_id, [...(offerteByFornitore.get(o.fornitore_id) || []), o]);
  const fornitoriById = new Map(data.fornitori.map((f) => [f.id, f]));
  const fornitoriItems = data.fornitori.map((f) => ({ id: f.id, label: f.ragione_sociale, sub: f.categoria || '' }));
  derivedCache = { extraBy, clientiById, praticheByCliente, clientiItems, praticheByFornitore, offerteByFornitore, fornitoriById, fornitoriItems };
  return derivedCache;
}

export async function api(method, path, body, raw) {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { 'X-CRM': '1', ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'application/octet-stream' } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Errore ${res.status}`);
  return json;
}

export async function load() {
  data = await api('GET', 'data');
  emit();
}

/** Sostituisce la riga di un cliente (il server aggiorna "ultima modifica" ad ogni evento). */
function mergeCliente(c) {
  if (c) data = { ...data, clienti: data.clienti.map((x) => (x.id === c.id ? c : x)) };
}
async function refreshCliente(id) {
  if (!id) return;
  try {
    mergeCliente(await api('GET', `clienti/${id}`));
    emit();
  } catch { /* non bloccante */ }
}

const guard = async (fn, okMsg) => {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(e.message, 'err');
    throw e;
  }
};

/** Crea o aggiorna un record di una tabella generica. */
export const saveRecord = (table, rec, okMsg = 'Salvato') =>
  guard(async () => {
    const { id, ...fields } = rec;
    const saved = id ? await api('PUT', `${table}/${id}`, fields) : await api('POST', table, fields);
    data = { ...data, [table]: id ? data[table].map((r) => (r.id === id ? saved : r)) : [...data[table], saved] };
    emit();
    if (table === 'attivita') refreshCliente(saved.cliente_id);
    return saved;
  }, okMsg);

export const deleteRecord = (table, id, okMsg = 'Eliminato') =>
  guard(async () => {
    const clienteId = table === 'clienti' ? null : data[table].find((r) => r.id === id)?.cliente_id;
    await api('DELETE', `${table}/${id}`);
    data = { ...data, [table]: data[table].filter((r) => r.id !== id) };
    if (table === 'clienti') data.allegati = data.allegati.filter((a) => a.cliente_id !== id);
    if (table === 'pratiche') data.extra = data.extra.filter((e) => e.pratica_id !== id);
    if (table === 'fornitori') data.offerte = data.offerte.filter((o) => o.fornitore_id !== id);
    if (table === 'clienti') data.offerte = data.offerte.map((o) => (o.cliente_id === id ? { ...o, cliente_id: null } : o));
    if (table === 'pratiche' || table === 'clienti') {
      const key = table === 'pratiche' ? 'pratica_id' : 'cliente_id';
      data.attivita = data.attivita.map((a) => (a[key] === id ? { ...a, [key]: null } : a));
      data.incassi = data.incassi.map((a) => (a[key] === id ? { ...a, [key]: null } : a));
    }
    // Eliminata la pratica, offerte e file dell'offerta restano al cliente.
    if (table === 'pratiche') {
      data.offerte = data.offerte.map((o) => (o.pratica_id === id ? { ...o, pratica_id: null } : o));
      data.allegati = data.allegati.map((a) => (a.pratica_id === id ? { ...a, pratica_id: null } : a));
    }
    emit();
    refreshCliente(clienteId);
  }, okMsg);

export const savePratica = (p, extra, okMsg = 'Pratica salvata') =>
  guard(async () => {
    const { id, ...fields } = p;
    const r = id ? await api('PUT', `pratiche/${id}`, { ...fields, extra }) : await api('POST', 'pratiche', { ...fields, extra });
    const pid = r.pratica.id;
    const cid = r.pratica.cliente_id;
    data = {
      ...data,
      pratiche: id ? data.pratiche.map((x) => (x.id === id ? r.pratica : x)) : [r.pratica, ...data.pratiche],
      extra: [...data.extra.filter((e) => e.pratica_id !== pid), ...r.extra],
      // Come sul server: i file dell'offerta seguono la pratica se cambia cliente.
      allegati: data.allegati.map((a) => (a.pratica_id !== pid || a.cliente_id === cid ? a : cid ? { ...a, cliente_id: cid } : { ...a, pratica_id: null })),
    };
    mergeCliente(r.cliente);
    emit();
    return r.pratica;
  }, okMsg);

/** Carica uno o più file del cliente, o dell'offerta di una sua pratica (uno per richiesta, max 25 MB ciascuno). */
export async function uploadAllegati(clienteId, files, praticaId) {
  let ok = 0;
  for (const f of files) {
    try {
      const res = await fetch(`/api/allegati?cliente_id=${clienteId}${praticaId ? `&pratica_id=${praticaId}` : ''}`, {
        method: 'POST',
        headers: { 'X-CRM': '1', 'X-Filename': encodeURIComponent(f.name), 'Content-Type': f.type || 'application/octet-stream' },
        body: f,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Errore ${res.status}`);
      data = { ...data, allegati: [json.allegato, ...data.allegati] };
      mergeCliente(json.cliente);
      emit();
      ok++;
    } catch (e) {
      toast(`${f.name}: ${e.message}`, 'err');
    }
  }
  if (ok) toast(ok === 1 ? 'Allegato caricato' : `${ok} allegati caricati`);
}

export const deleteAllegato = (a) =>
  guard(async () => {
    const r = await api('DELETE', `allegati/${a.id}`);
    data = { ...data, allegati: data.allegati.filter((x) => x.id !== a.id) };
    mergeCliente(r.cliente);
    emit();
  }, 'Allegato eliminato');

/** Registra una chiamata o una nota nella timeline del cliente. */
export const logEvento = (clienteId, tipo, testo = '') =>
  guard(async () => {
    const r = await api('POST', 'eventi', { cliente_id: clienteId, tipo, testo });
    mergeCliente(r.cliente);
    emit();
  }, tipo === 'chiamata' ? 'Chiamata registrata' : 'Nota aggiunta');

export const saveSettings = (values) =>
  guard(async () => {
    data = { ...data, settings: await api('PUT', 'settings', values) };
    emit();
  }, 'Impostazioni salvate');

export const saveObiettivoBeni = (anno, categoria, importo) =>
  guard(async () => {
    data = { ...data, obiettivi_beni: await api('PUT', 'obiettivi_beni', { anno, categoria, importo }) };
    emit();
  }, 'Obiettivo salvato');

export const saveObiettivo = (anno, mese, importo) =>
  guard(async () => {
    data = { ...data, obiettivi: await api('PUT', 'obiettivi', { anno, mese, importo }) };
    emit();
  });

// ---------- Router (hash) ----------
let inAppNavigations = 0;
addEventListener('hashchange', () => inAppNavigations++);
/** Chiude un dettaglio tornando alla pagina precedente dell'app (o a fallback se si è arrivati da link diretto). */
export function back(fallback) {
  if (inAppNavigations > 0) {
    inAppNavigations -= 2; // l'history.back genera a sua volta un hashchange
    history.back();
  } else location.hash = fallback;
}
export function useRoute() {
  const [hash, setHash] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => setHash(location.hash || '#/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const [path, query = ''] = hash.slice(1).split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(query) };
}
export const go = (path) => (location.hash = path);
