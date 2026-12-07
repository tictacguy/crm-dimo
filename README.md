# DIMO CRM

CRM per pratiche di leasing / finanziamento e noleggio lungo termine. Sostituisce il file Excel "situazione pratiche" e ne importa tutti i dati.

## Avvio su Windows

1. Installa **Docker Desktop**: https://www.docker.com/products/docker-desktop/ (poi riavvia il PC).
2. Copia questa cartella sul PC.
3. Fai doppio click su **`avvia-crm.bat`**.
   - Se serve, avvia Docker Desktop, costruisce il CRM e apre il browser su http://localhost:8080
   - Al primo avvio servono internet e qualche minuto. Dal secondo avvio ci vogliono pochi secondi.
4. Per fermarlo: doppio click su **`ferma-crm.bat`** (i dati restano salvati).

Il CRM si riavvia da solo insieme a Docker Desktop. Se vuoi che parta all'accensione del PC, in Docker Desktop attiva *Settings → General → Start Docker Desktop when you sign in*.

## Primo utilizzo: import dell'Excel

**Impostazioni → Importa da Excel**: trascina il file `.xlsx`. Prima vedi un'anteprima con quello che verrà importato. Nulla viene modificato finché non confermi.

| Foglio Excel | Dove finisce nel CRM |
|---|---|
| RIEPILOGO 26, RIEPILOGO 25 | **Pratiche**: tutti i campi del blocco, le date dell'iter, polizza, provvigioni (Uninet → Mercurio → Agente), extra (mandato, sabatini, iperammortamento, mediazione) e referente. La sezione *Noleggio a lungo termine* diventa pratiche di tipo NLT |
| CRM | **Clienti & Lead**: stato di interesse, follow-up, note, contatti |
| OBIETTIVI 2026 | **Obiettivi**: obiettivo annuale e mensile, incassato mensile, pratiche contate come "firmate" |
| CALENDARIO | **Calendario**: una attività per ogni voce |
| LEGENDA BANCHE | **Banche**: i criteri di ogni banca e le note generali |
| Preventivatori | **Preventivatore rate**: i due calcolatori, i tassi di riferimento, Euribor e IRS |

Le pratiche vengono collegate ai clienti del foglio CRM in base al nome. Se il cliente non c'è nel foglio CRM, viene creato.

Se importi di nuovo, **tutti i dati vengono sostituiti** con quelli del file. Prima di ogni import il CRM salva comunque un backup in automatico.

## Esito delle pratiche

Ogni pratica ha un **esito** (menu colorato in cima alla scheda) e un commento:

| Esito | Colore | Effetto |
|---|---|---|
| In attesa | giallo | in pipeline |
| In elaborazione | azzurro | in pipeline |
| Approvata | verde | in pipeline |
| Conclusa | nero | **firmata**: conta nel firmato |
| Bocciata, Persa | rosso | esce dalla pipeline e dai totali |

Nella scheda di una pratica, i pulsanti **PDF** ed **Excel** scaricano la scheda con i dati principali e gli economics: finanziamento, catena Uninet → Mercurio → agente, polizza, extra e totali. Il PDF è pronto da stampare o da inviare. Entrambi usano l'ultima versione salvata della pratica.

## Calcolo delle provvigioni

È lo stesso dell'Excel. Per ogni pratica dell'import i totali coincidono con quelli del file al centesimo.

- **Uninet** (Sabatini, Iperammortamento e tutte le banche tranne IFIS): 1.000 € → Mercurio 700 € → tu 490 €.
- **Mercurio** (polizze e Banca IFIS): 1.000 € → tu 700 €.
- Quando inserisci la banca in una pratica, il livello si imposta da solo (IFIS → Mercurio, le altre → Uninet). Puoi sempre cambiarlo a mano. Le pratiche importate mantengono il livello che avevano nell'Excel.
- La % può essere a livello **Uninet** (Mercurio = Uninet × quota Mercurio) oppure già a livello **Mercurio**.
- Agente = Mercurio × quota agente. Le quote predefinite (70% / 70%) si cambiano in Impostazioni. Ogni pratica conserva le proprie quote, ad esempio il 50% di MOLINARI SCAVI.
- Gli importi di polizza, premio ed extra seguono la stessa catena.
- NLT: le provvigioni totali si inseriscono come importo oppure come % del valore del veicolo (selettore *Importo / % del valore*). Mercurio = provvigioni totali − quota segnalatore.
- Una pratica conta nel **firmato** quando ha la data di firma, quando è conclusa oppure quando è segnata *Conta nel firmato*. L'import prende questo segno dalla colonna FIRMATO del foglio OBIETTIVI.

## Selettore dell'anno

In Dashboard, Obiettivi, Analisi provvigioni e Pratiche puoi scegliere un anno oppure **Tutto**. Con *Tutto* i grafici mostrano un valore per anno e l'obiettivo è la somma degli obiettivi annuali, in sola lettura. Le pratiche senza mese contano comunque nel totale dell'anno: in Obiettivi compaiono nella riga *Senza mese*.

## Analisi provvigioni

La pagina **Analisi provvigioni** mostra, per anno, sul firmato oppure su firmato + in lavorazione:

- quanto hai generato da leasing, polizze, Sabatini, Iperammortamento, mandati e altri compensi;
- quanto è rimasto a **Mercurio** e quanto a **Uninet**;
- l'andamento mese per mese (con vista tabella).

## Clienti: promemoria, storico e allegati

- **Da richiamare**: un cliente compare in dashboard (e nel filtro *Da richiamare* della lista clienti) quando da **3 settimane** non c'è nessun contatto: né primo contatto recente, né follow-up, né modifiche. Un follow-up fissato nel futuro lo toglie dall'elenco. Anche *Ho chiamato* lo toglie.
- **Storico**: nella scheda del cliente c'è la timeline di tutte le modifiche (cliente, pratiche, attività, allegati), con le chiamate e le note. La lista clienti ha la colonna e il filtro *Ultima modifica*.
- **Dati fiscali e sede**: partita IVA, codice fiscale, indirizzo, CAP, comune e provincia, più nome e cognome del referente. Servono a compilare i preventivi polizze.
- **Più telefoni ed email**: usa il pulsante **+** nella scheda.
- **Allegati**: puoi trascinare più file insieme nella scheda del cliente (massimo 25 MB ciascuno). PDF e immagini si aprono in un visualizzatore dentro il CRM. Gli altri file si scaricano.
- **Follow-up in rosso**: la data del follow-up è già passata e il cliente non è chiuso. Passa il mouse sulla data per vederlo.

## Dashboard: da fare

Nel riquadro **Da fare** trovi prima le attività e i follow-up di oggi, poi quelli dei prossimi 2 giorni, poi gli scaduti (i più recenti per primi). I filtri *Oggi*, *Prossimi 2 giorni* e *Scaduti* mostrano una sola categoria. Su una card scaduta già fatta, **Ignora** la toglie dall'elenco.

## Preventivatore polizze

La pagina **Preventivatore polizze** calcola i preventivi con i file Excel originali dei broker:

| File | Preventivo |
|---|---|
| B1 | Auto |
| B2 | Veicoli commerciali fino a 35 q.li |
| B3 | Autocarri oltre 35 q.li e camper |
| C4 | Beni strumentali da cantiere |
| C5 | Beni strumentali a impiego fisso |

1. **Carica i file** la prima volta: trascina i 5 file `.xlsx` nella pagina, oppure usa **File tariffe**. Il tipo si riconosce dal nome del file (B1…C5). I file restano solo nella cartella dati del CRM (`/data/polizze`), non nel repository. Per aggiornare le tariffe, carica di nuovo il file.
2. **Compila il modulo**. Con *Compila dal cliente* scegli un cliente del CRM e il modulo si riempie con ragione sociale, partita IVA, codice fiscale (se manca, usa la partita IVA), nome e cognome del referente, indirizzo, CAP, comune, provincia, email e telefono. Se nell'anagrafica manca qualche dato, un avviso dice quale. I campi che non servono restano nascosti: ad esempio la protezione del credito compare solo se la attivi.
3. A destra vedi in tempo reale il **prezzo della polizza** (totale cliente), la rata, TAN e TAEG. Nella parte *Solo per te* ci sono il listino, lo sconto, la provvigione Mercurio (la "provvigione collaboratore" del file) e **la tua provvigione**: la provvigione Mercurio per la quota agente impostata in Impostazioni, come per le polizze nelle pratiche (1.000 → tu 700). Su schermi stretti prezzo e provvigione restano in una barra in basso. Se uno sconto supera il massimo consentito compare un avviso.
4. In basso c'è l'**anteprima dei documenti** con la grafica del file Excel (proposta cliente, modulo di adesione, incarico, privacy, questionari, allegati IVASS e scheda interna). **Stampa / PDF** stampa il documento scelto in formato A4, oppure lo salva come PDF.

Il calcolo usa le formule dei file così come sono: i risultati coincidono con quelli del foglio originale. I valori che nei file venivano da altri fogli Google (tariffe, testi) sono quelli salvati nel file al momento dell'esportazione. Per avere tariffe nuove bisogna caricare file nuovi.

## Notifiche

In basso a destra compaiono al massimo 3 notifiche alla volta. Le conferme spariscono dopo 2 secondi, gli avvisi e gli errori dopo 3,5.

## Impostazioni: elimina tutti i dati

**Impostazioni → Elimina tutti i dati** cancella clienti, pratiche, attività, incassi, obiettivi, banche, storico e allegati. Le impostazioni restano. Servono due conferme: la seconda chiede di scrivere `ELIMINA`. Prima di cancellare, il CRM salva comunque un backup del database e degli allegati nella cartella dei backup.

## Assistente AI

Il pulsante **Assistente**, in alto a destra, risponde a domande sui dati del CRM. Per esempio: "quanto ho firmato a marzo?" oppure "chi devo richiamare?". Legge i dati ma non li modifica.

Per attivarlo, crea nella cartella del CRM (accanto ad `avvia-crm.bat`) un file `.env` con questa riga:

```
AI=la-tua-chiave
```

Poi riavvia con `avvia-crm.bat`. Il servizio usato è `net.narsill.io/v1`, compatibile con OpenAI, con il modello `GLM-4.7`. Puoi cambiarli con `AI_BASE_URL` e `AI_MODEL` nello stesso file. La chiave resta sul server: non viene mai inviata al browser e non entra nell'immagine Docker.

## Aggiornamenti automatici

Ogni 6 ore il CRM controlla il branch `main` di https://github.com/tictacguy/crm-dimo. Quando c'è una versione nuova:

1. in dashboard compare un banner con il pulsante **Aggiorna**, che trovi anche in **Impostazioni → Versione e aggiornamenti**;
2. il pulsante salva un backup del database, scarica la nuova versione e riavvia il CRM in pochi secondi;
3. se la nuova versione non parte, il CRM torna da solo alla versione precedente.

L'aggiornamento riguarda il codice dell'app (`server/`, `public/`, dipendenze). Le modifiche a `Dockerfile`, `docker-compose.yml` o ai file `.bat` richiedono invece di scaricare di nuovo la cartella e rilanciare `avvia-crm.bat`. Quando l'immagine viene ricostruita, vince sempre la versione appena installata.

## Backup

- In automatico: ogni giorno (vengono tenuti gli ultimi 14), prima di ogni import e prima di ogni aggiornamento, dentro il volume Docker `crm-data`.
- Gli allegati stanno nel volume, nella cartella `/data/allegati`, e i file dei preventivatori in `/data/polizze`. Nessuno dei due è compreso nel file `.sqlite` di backup.
- A mano: in **Impostazioni** trovi *Esporta tutto in Excel* e *Scarica backup database* (file `.sqlite`).

## Dettagli tecnici

- Node.js 24 con SQLite integrato (`node:sqlite`) e un'interfaccia Preact/htm senza build. Le dipendenze sono solo due: `htm` e `xlsx`.
- I dati stanno nel volume Docker `crm-data`, file `/data/crm.sqlite`.
- Per motivi di sicurezza il CRM risponde solo da questo PC (`127.0.0.1:8080`). Per aprirlo da altri PC della rete:
  1. in `docker-compose.yml` cambia la porta in `"8080:3000"`;
  2. aggiungi `environment: [ALLOWED_HOSTS=*]`.

  Fallo solo su una rete fidata, perché il CRM non ha login.
- Sviluppo senza Docker: `npm install && npm start` (porta 3000). `npm start` avvia `server/launcher.js`, che gestisce riavvii e aggiornamenti. Test: `npm test`. I test sui file reali (import e preventivatori) partono solo se i file `.xlsx` sono nella cartella `sources/`, che è esclusa da git.
- Il preventivatore polizze (`server/polizze/`) ricalcola i file Excel con un motore di formule interno (`formula.js`) e disegna i fogli come pagine HTML (`layout.js`). In `spec.js` ci sono, per ogni tipo, i campi del modulo, i risultati e i documenti.

## Licenza

Tutti i diritti riservati. Il codice è consultabile e si può usare solo a scopo personale e non commerciale. Vendita, rivendita, uso in attività commerciali o professionali e offerta come servizio richiedono l'autorizzazione scritta del titolare. Le violazioni comportano le penali previste. Il testo completo è nel file [LICENSE](LICENSE).
