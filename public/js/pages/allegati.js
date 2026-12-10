import { html, useState, useEffect } from '/vendor/preact.js';
import { Icon, fdate, fsize } from '../ui.js';
import { useData, uploadAllegati, deleteAllegato } from '../store.js';

const anteprima = (a) => /pdf|image\/(png|jpe?g|gif|webp)/i.test(a.mime || '') || /\.(pdf|png|jpe?g|gif|webp)$/i.test(a.nome);

/** Visualizzatore integrato per PDF e immagini, sopra la scheda aperta. */
function Viewer({ allegato, onClose }) {
  useEffect(() => {
    // Esc chiude solo il visualizzatore, non anche la scheda sotto.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);
  const src = `/api/allegati/${allegato.id}?inline=1`;
  const img = /^image\//i.test(allegato.mime || '') || /\.(png|jpe?g|gif|webp)$/i.test(allegato.nome);
  return html`<div class="overlay center viewer-overlay" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div class="viewer" role="dialog" aria-modal="true" aria-label=${allegato.nome}>
      <header class="drawer-head"><div><h2 class="clip-line">${allegato.nome}</h2><p class="muted">${fsize(allegato.dimensione || 0)} · caricato il ${fdate(allegato.creato.slice(0, 10))}</p></div>
        <div class="actions"><a class="btn sm" href=${`/api/allegati/${allegato.id}`} download=${allegato.nome}><${Icon} name="download" />Scarica</a>
        <button class="icon-btn" onClick=${onClose} aria-label="Chiudi"><${Icon} name="x" /></button></div></header>
      <div class="viewer-body">${img ? html`<img src=${src} alt=${allegato.nome} />` : html`<iframe src=${src} title=${allegato.nome}></iframe>`}</div>
    </div>
  </div>`;
}

/** Elenco di file con anteprima, download e (se removable) eliminazione. */
export function ListaAllegati({ list, removable = true }) {
  const [aperto, setAperto] = useState(null);
  const remove = (a) => confirm(`Eliminare il file "${a.nome}"?`) && deleteAllegato(a);
  if (!list.length) return null;
  return html`<div class="list">${list.map((a) => html`<div class="list-row" key=${a.id}>
      <${Icon} name="file" class="muted" /><span>${anteprima(a)
        ? html`<button class="link file-link" onClick=${() => setAperto(a)} title="Apri l'anteprima">${a.nome}</button>`
        : html`<a class="file-link" href=${`/api/allegati/${a.id}`} download=${a.nome}>${a.nome}</a>`} <small class="muted">${fsize(a.dimensione || 0)} · ${fdate(a.creato.slice(0, 10))}</small></span>
      ${anteprima(a) && html`<button class="icon-btn" onClick=${() => setAperto(a)} aria-label=${`Visualizza ${a.nome}`} title="Visualizza"><${Icon} name="eye" /></button>`}
      <a class="icon-btn" href=${`/api/allegati/${a.id}`} download=${a.nome} aria-label=${`Scarica ${a.nome}`}><${Icon} name="download" /></a>
      ${removable && html`<button class="icon-btn" onClick=${() => remove(a)} aria-label=${`Elimina ${a.nome}`}><${Icon} name="trash" /></button>`}
    </div>`)}
    ${aperto && html`<${Viewer} allegato=${aperto} onClose=${() => setAperto(null)} />`}</div>`;
}

/**
 * Zona di caricamento + elenco. Senza praticaId sono i documenti del cliente;
 * con praticaId sono i file dell'offerta di quella pratica (separati dai documenti del cliente).
 */
export function Allegati({ clienteId, praticaId = null, testo, hint }) {
  const data = useData();
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const list = data.allegati.filter((a) => a.cliente_id === clienteId && (a.pratica_id ?? null) === praticaId);
  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true);
    try { await uploadAllegati(clienteId, files, praticaId); } finally { setBusy(false); }
  };
  return html`<div>
    <label class=${`dropzone compact ${drag ? 'drag' : ''}`} onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
      onDrop=${(e) => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}>
      <input type="file" multiple disabled=${busy} onChange=${(e) => { const files = [...e.target.files]; e.target.value = ''; upload(files); }} />
      <${Icon} name="clip" size=${18} />
      <strong>${busy ? 'Caricamento in corso…' : testo}</strong>
      <small class="muted">${hint} (max 25 MB ciascuno)</small>
    </label>
    <${ListaAllegati} list=${list} />
  </div>`;
}
