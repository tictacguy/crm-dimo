import { useState, useEffect } from '/vendor/preact.js';
import { toast } from './ui.js';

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
  derivedCache = { extraBy, clientiById, praticheByCliente, clientiItems };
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
    return saved;
  }, okMsg);

export const deleteRecord = (table, id, okMsg = 'Eliminato') =>
  guard(async () => {
    await api('DELETE', `${table}/${id}`);
    data = { ...data, [table]: data[table].filter((r) => r.id !== id) };
    if (table === 'pratiche') data.extra = data.extra.filter((e) => e.pratica_id !== id);
    if (table === 'pratiche' || table === 'clienti') {
      const key = table === 'pratiche' ? 'pratica_id' : 'cliente_id';
      data.attivita = data.attivita.map((a) => (a[key] === id ? { ...a, [key]: null } : a));
      data.incassi = data.incassi.map((a) => (a[key] === id ? { ...a, [key]: null } : a));
    }
    emit();
  }, okMsg);

export const savePratica = (p, extra) =>
  guard(async () => {
    const { id, ...fields } = p;
    const r = id ? await api('PUT', `pratiche/${id}`, { ...fields, extra }) : await api('POST', 'pratiche', { ...fields, extra });
    data = {
      ...data,
      pratiche: id ? data.pratiche.map((x) => (x.id === id ? r.pratica : x)) : [r.pratica, ...data.pratiche],
      extra: [...data.extra.filter((e) => e.pratica_id !== r.pratica.id), ...r.extra],
    };
    emit();
    return r.pratica;
  }, 'Pratica salvata');

export const saveSettings = (values) =>
  guard(async () => {
    data = { ...data, settings: await api('PUT', 'settings', values) };
    emit();
  }, 'Impostazioni salvate');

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
