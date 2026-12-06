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
| Preventivatori | **Preventivatore**: i due calcolatori, i tassi di riferimento, Euribor e IRS |

Le pratiche vengono collegate ai clienti del foglio CRM in base al nome. Se il cliente non c'è nel foglio CRM, viene creato.

Se importi di nuovo, **tutti i dati vengono sostituiti** con quelli del file. Prima di ogni import il CRM salva comunque un backup in automatico.

## Calcolo delle provvigioni

È lo stesso dell'Excel. Per ogni pratica dell'import i totali coincidono con quelli del file al centesimo.

- La % può essere a livello **Uninet** (Mercurio = Uninet × quota Mercurio) oppure già a livello **Mercurio**.
- Agente = Mercurio × quota agente. Le quote predefinite (70% / 70%) si cambiano in Impostazioni. Ogni pratica conserva le proprie quote, ad esempio il 50% di MOLINARI SCAVI.
- Gli importi di polizza, premio ed extra seguono la stessa catena.
- NLT: Mercurio = provvigioni totali − quota segnalatore.
- Una pratica conta nel **firmato** quando ha la data di firma, quando è conclusa oppure quando è segnata *Conta nel firmato*. L'import prende questo segno dalla colonna FIRMATO del foglio OBIETTIVI.

## Backup

- In automatico: ogni giorno (vengono tenuti gli ultimi 14) e prima di ogni import, dentro il volume Docker `crm-data`.
- A mano: in **Impostazioni** trovi *Esporta tutto in Excel* e *Scarica backup database* (file `.sqlite`).

## Dettagli tecnici

- Node.js 24 con SQLite integrato (`node:sqlite`) e un'interfaccia Preact/htm senza build. Le dipendenze sono solo due: `htm` e `xlsx`.
- I dati stanno nel volume Docker `crm-data`, file `/data/crm.sqlite`.
- Per motivi di sicurezza il CRM risponde solo da questo PC (`127.0.0.1:8080`). Per aprirlo da altri PC della rete:
  1. in `docker-compose.yml` cambia la porta in `"8080:3000"`;
  2. aggiungi `environment: [ALLOWED_HOSTS=*]`.

  Fallo solo su una rete fidata, perché il CRM non ha login.
- Sviluppo senza Docker: `npm install && npm start` (porta 3000). Test sull'Excel reale: metti il file `.xlsx` nella cartella e lancia `npm test`.
