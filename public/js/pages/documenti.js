import { html, useState } from '/vendor/preact.js';
import { Icon, Select, toast, norm } from '../ui.js';
import { useData, derived } from '../store.js';
import { GRUPPI_SOCIETA, FORME_GIURIDICHE, gruppoSocieta, righeDocumenti, testoDocumenti } from '../calc.js';

/** Copia negli appunti (con ripiego per le pagine aperte da un indirizzo non https). */
export async function copia(testo) {
  try {
    if (navigator.clipboard && isSecureContext) await navigator.clipboard.writeText(testo);
    else {
      const t = Object.assign(document.createElement('textarea'), { value: testo });
      document.body.append(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      if (!ok) throw new Error();
    }
    toast('Elenco copiato: incollalo in email o WhatsApp');
  } catch {
    toast('Copia non riuscita: seleziona il testo a mano', 'err');
  }
}

/** La banca scritta nella pratica ("IFIS") corrisponde alla scheda banca ("BANCA IFIS")? */
const stessaBanca = (a, b) => {
  const x = norm(a).trim(), y = norm(b).trim();
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

/**
 * Sezione della scheda cliente: i documenti che chiede la banca scelta, secondo la tipologia di società.
 * La banca proposta è quella dell'ultima pratica del cliente; gli elenchi si inseriscono nella scheda di ogni banca.
 */
export function DocumentiCliente({ clienteId, forma, email, ragioneSociale }) {
  const data = useData();
  const d = derived();
  const [scelta, setScelta] = useState(null);
  const gruppo = gruppoSocieta(forma);
  const conLista = gruppo ? data.banche.filter((b) => righeDocumenti(b[`documenti_${gruppo}`]).length) : [];
  const pratiche = clienteId ? [...(d.praticheByCliente.get(clienteId) || [])].sort((a, b) => b.id - a.id) : [];
  const proposta = pratiche.map((p) => conLista.find((b) => stessaBanca(b.nome, p.banca))).find(Boolean);
  const banca = conLista.find((b) => b.id === scelta) ?? proposta ?? conLista[0];

  if (!gruppo) {
    return html`<section class="form-section"><h3>Documenti da richiedere</h3>
      <p class="muted">Scegli la <strong>tipologia società</strong> in anagrafica: qui compariranno i documenti che chiede la banca.</p></section>`;
  }
  const tipo = `${FORME_GIURIDICHE[forma]}, ${GRUPPI_SOCIETA[gruppo].titolo.toLowerCase()}`;
  if (!banca) {
    return html`<section class="form-section"><h3>Documenti da richiedere <span class="muted h3-note">· ${tipo}</span></h3>
      <p class="muted">Nessuna banca ha ancora l'elenco dei documenti per le ${GRUPPI_SOCIETA[gruppo].titolo.toLowerCase()}: aggiungilo nella scheda della banca, nella pagina <a class="link" href="#/banche">Banche</a>.</p></section>`;
  }
  const lista = banca[`documenti_${gruppo}`];
  const firma = data.settings.nome_utente || '';
  const corpo = `Buongiorno,\nper procedere con la pratica vi chiedo di inviarmi questi documenti:\n${righeDocumenti(lista).map((r) => `- ${r}`).join('\n')}\n\nGrazie,\n${firma}`;
  const mail = String(email || '').split('\n').map((x) => x.trim()).filter(Boolean)[0];
  return html`<section class="form-section">
    <div class="section-head"><h3>Documenti da richiedere <span class="muted h3-note">· ${tipo}</span></h3>
      <div class="actions">
        <button class="btn sm" onClick=${() => copia(testoDocumenti(gruppo, lista))}><${Icon} name="clip" />Copia elenco</button>
        ${mail && html`<a class="btn sm" href=${`mailto:${mail}?subject=${encodeURIComponent(`Documenti per la pratica${ragioneSociale ? ` · ${ragioneSociale}` : ''}`)}&body=${encodeURIComponent(corpo)}`}><${Icon} name="mail" />Invia per email</a>`}
      </div></div>
    <label class="field doc-banca"><span class="field-label">Banca</span>
      <${Select} value=${String(banca.id)} onInput=${(v) => setScelta(Number(v))} placeholder=${false} options=${conLista.map((b) => [String(b.id), b.nome])} /></label>
    <ol class="doc-list">${righeDocumenti(lista).map((r) => html`<li>${r}</li>`)}</ol>
  </section>`;
}
