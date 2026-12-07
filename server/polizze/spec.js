// Modulo di ogni preventivatore: quali celle del foglio DATI sono campi, con etichette chiare,
// sezioni e regole di visibilità. Le opzioni dei menu arrivano dalle convalide del file Excel.
//
// correzioni: { 'FOGLIO!A1': formula } sostituisce formule sbagliate dei file originali.
// avvisi: [cella, testo normale] → la cella è un avviso quando il testo è diverso da quello normale.
// Campo: { cella, etichetta, sezione, tipo: text|date|money|number|int|select, obbligatorio, def,
//          fisso (valore imposto, non modificabile), se(lv) visibilità, max (cella del limite), nota, largo }
// lv(cella) = valore attuale del campo, in minuscolo.

const attiva = (cella) => (lv) => !!lv(cella) && !lv(cella).startsWith('non attiv');

// ---------- C4 / C5: beni strumentali (All Risks) ----------
function beniStrumentali({ titolo, riconosci, rigaProposta, icona }) {
  return {
    titolo, riconosci, icona, gruppo: 'Beni strumentali',
    sezioni: [
      { id: 'cliente', titolo: 'Cliente' },
      { id: 'bene', titolo: 'Bene da assicurare' },
      { id: 'ass1', titolo: 'Polizza All Risks' },
      { id: 'ass2', titolo: 'Protezione del credito (facoltativa)' },
      { id: 'pagamento', titolo: 'Pagamento' },
    ],
    campi: [
      { cella: 'D7', etichetta: 'Ragione sociale', sezione: 'cliente', tipo: 'text', largo: true, prefill: 'ragione_sociale' },
      { cella: 'F7', etichetta: 'Partita IVA', sezione: 'cliente', tipo: 'text', prefill: 'partita_iva' },
      { cella: 'H7', etichetta: 'Codice fiscale', sezione: 'cliente', tipo: 'text', prefill: 'codice_fiscale' },
      { cella: 'D8', etichetta: 'Cognome referente', sezione: 'cliente', tipo: 'text', prefill: 'cognome' },
      { cella: 'F8', etichetta: 'Nome referente', sezione: 'cliente', tipo: 'text', prefill: 'nome' },
      { cella: 'D10', etichetta: 'Email', sezione: 'cliente', tipo: 'text', prefill: 'email' },
      { cella: 'F10', etichetta: 'Telefono', sezione: 'cliente', tipo: 'text', prefill: 'telefono' },
      { cella: 'D9', etichetta: 'Indirizzo', sezione: 'cliente', tipo: 'text', largo: true, prefill: 'indirizzo' },
      { cella: 'F9', etichetta: 'Comune', sezione: 'cliente', tipo: 'text', prefill: 'comune' },
      { cella: 'H9', etichetta: 'CAP', sezione: 'cliente', tipo: 'text', prefill: 'cap' },
      { cella: 'H10', etichetta: 'Provincia', sezione: 'cliente', tipo: 'select', obbligatorio: true, prefill: 'provincia', nota: 'Determina la tariffa' },

      { cella: 'D12', etichetta: 'Descrizione del bene', sezione: 'bene', tipo: 'text', largo: true },
      { cella: 'D13', etichetta: 'Valore del bene', sezione: 'bene', tipo: 'money', obbligatorio: true },
      { cella: 'F13', etichetta: 'IVA', sezione: 'bene', tipo: 'select', opzioni: ['iva esclusa', 'iva inclusa'] },
      { cella: 'F12', etichetta: 'Nuovo / usato', sezione: 'bene', tipo: 'select' },
      { cella: 'H12', etichetta: 'Anno', sezione: 'bene', tipo: 'text' },
      { cella: 'H13', etichetta: 'Matricola', sezione: 'bene', tipo: 'text' },
      { cella: 'D14', etichetta: 'Ubicazione del bene (se diversa dalla sede)', sezione: 'bene', tipo: 'text', largo: true },

      { cella: 'D16', etichetta: 'Pacchetto', sezione: 'ass1', tipo: 'select', largo: true },
      { cella: 'F16', etichetta: 'Rischi catastrofali', sezione: 'ass1', fisso: 'SI', nota: 'sempre inclusi dalla tariffa' },
      { cella: 'D17', etichetta: 'Durata (mesi)', sezione: 'ass1', tipo: 'select', se: attiva('D16') },
      { cella: 'D18', etichetta: 'Sconto %', sezione: 'ass1', tipo: 'number', def: 0, max: 'C_AUTO!H10', maxScala: 100, se: attiva('D16'), nota: 'negativo = ricarico' },
      { cella: 'F18', etichetta: 'Sconto sul documento', sezione: 'ass1', tipo: 'select', se: attiva('D16') },
      { cella: 'F17', etichetta: 'Vincolo a favore di', sezione: 'ass1', tipo: 'text', se: attiva('D16') },
      { cella: 'H17', etichetta: 'Durata vincolo (mesi)', sezione: 'ass1', tipo: 'int', se: attiva('D16') },

      { cella: 'D20', etichetta: 'Polizza', sezione: 'ass2', tipo: 'select', largo: true },
      { cella: 'F20', etichetta: 'Importo assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'F21', etichetta: 'Importo da assicurare', sezione: 'ass2', tipo: 'money', se: (lv) => attiva('D20')(lv) && lv('F20') === 'altro importo' },
      { cella: 'D22', etichetta: 'Durata (mesi)', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'D23', etichetta: 'Sconto %', sezione: 'ass2', tipo: 'number', def: 0, max: 'C_AUTO!AJ17', maxScala: 100, se: attiva('D20') },
      { cella: 'F23', etichetta: 'Vincolo', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'H20', etichetta: 'Assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'F22', etichetta: 'Ditta individuale', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'H21', etichetta: 'Nome assicurato', sezione: 'ass2', tipo: 'text', se: attiva('D20') },
      { cella: 'H22', etichetta: 'Cognome assicurato', sezione: 'ass2', tipo: 'text', se: attiva('D20') },
      { cella: 'H23', etichetta: 'Codice fiscale assicurato', sezione: 'ass2', tipo: 'text', se: attiva('D20') },
      { cella: 'D21', etichetta: 'Età assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'H24', etichetta: 'In veste di', sezione: 'ass2', tipo: 'select', se: attiva('D20') },
      { cella: 'H25', etichetta: 'Ruolo key man', sezione: 'ass2', tipo: 'text', se: (lv) => attiva('D20')(lv) && lv('H24') === 'key man' },

      { cella: 'F29', etichetta: 'Anticipo', sezione: 'pagamento', tipo: 'money' },
      { cella: 'D33', etichetta: 'Finanziamento', sezione: 'pagamento', tipo: 'select' },
      { cella: 'F33', etichetta: 'Durata finanziamento (mesi)', sezione: 'pagamento', tipo: 'select', se: (lv) => lv('D33') === 'si' },
      { cella: 'H3', etichetta: 'Data del preventivo', sezione: 'pagamento', tipo: 'date' },
    ],
    risultati: [
      { cella: 'H30', etichetta: 'Prezzo polizza · totale cliente', formato: 'eur', principale: true },
      { cella: 'H33', etichetta: 'Rata mensile', formato: 'eur' },
      { cella: 'F30', etichetta: 'Da finanziare', formato: 'eur' },
      { cella: 'H35', etichetta: 'TAN', formato: 'pct' },
      { cella: 'H36', etichetta: 'TAEG', formato: 'pct' },
      { cella: 'H27', etichetta: 'Prezzo di listino', formato: 'eur', interno: true },
      { cella: 'H29', etichetta: 'Sconto applicato', formato: 'eur', interno: true },
      { cella: 'H34', etichetta: 'Tasso cliente', formato: 'pct', interno: true },
      { cella: 'J3', etichetta: 'Provvigione Mercurio (collaboratore)', formato: 'eur', interno: true, provvigione: true },
    ],
    avvisi: [['E18'], ['E23'], ['E29', 'Anticipo'], ['F35'], ['F36']],
    documenti: [
      { foglio: 'PROPOSTA', titolo: 'Proposta cliente', range: `A1:I${rigaProposta[1]}`, interruzioni: [rigaProposta[0]] },
      { foglio: 'INCARICO', titolo: 'Incarico', range: 'B1:H29' },
      { foglio: 'C_INTERNA', titolo: 'Scheda interna', interno: true },
    ],
  };
}

// ---------- B1 / B2 / B3: veicoli (incendio e furto, cristalli, kasko) ----------
// Righe 1-26 uguali nei tre file; da riga 27 B1 ha anticipo e finanziamento più in basso.
// Errori dei file originali corretti al caricamento (il file caricato resta com'è).
const PRIVACY_NOME = 'CONCATENATE("Cognome: ",DATI!D8,"      Nome: ",DATI!F8)';
const CORREZIONI = {
  // B2 stampava la provvigione del collaboratore al posto della data, su un documento per il cliente.
  B2: { 'PRIVACY!B35': 'CONCATENATE(DAY(DATI!H3),"/",MONTH(DATI!H3),"/",YEAR(DATI!H3))', 'PRIVACY!B38': PRIVACY_NOME },
  // B2 e B3 leggevano il nome del cliente da celle vuote.
  B3: { 'PRIVACY!B38': PRIVACY_NOME },
};

function veicoli({ titolo, riconosci, icona, b1, maxSconto2, clienteFino, tipoVeicolo = {}, correzioni, interruzioniCliente }) {
  const fin = b1 ? { anticipo: 'F35', attiva: 'D38', durata: 'F38', tasso: 'F39' } : { anticipo: 'F30', attiva: 'D33', durata: 'F33', tasso: 'F34' };
  const out = b1
    ? { listino: 'H33', sconto: 'H35', totale: 'H36', finanziare: 'F36', rata: 'H38', tasso: 'H39', tan: 'H40', taeg: 'H41', avvisi: [['E19'], ['E24'], ['F40'], ['F41']] }
    : { listino: 'H28', sconto: 'H30', totale: 'H31', finanziare: 'F31', rata: 'H33', tasso: 'H34', tan: 'H35', taeg: 'H36', avvisi: [['E19'], ['E24'], ['F35'], ['F36']] };
  return {
    titolo, riconosci, icona, gruppo: 'Veicoli', correzioni,
    sezioni: [
      { id: 'cliente', titolo: 'Cliente' },
      { id: 'veicolo', titolo: 'Veicolo' },
      { id: 'ass1', titolo: 'Incendio e furto, cristalli, kasko' },
      { id: 'ass2', titolo: 'Protezione del credito (facoltativa)' },
      { id: 'pagamento', titolo: 'Pagamento' },
    ],
    campi: [
      { cella: 'D7', etichetta: 'Ragione sociale', sezione: 'cliente', tipo: 'text', largo: true, prefill: 'ragione_sociale' },
      { cella: 'F7', etichetta: 'Partita IVA', sezione: 'cliente', tipo: 'text', prefill: 'partita_iva' },
      { cella: 'H7', etichetta: 'Codice fiscale', sezione: 'cliente', tipo: 'text', prefill: 'codice_fiscale' },
      { cella: 'D8', etichetta: 'Cognome referente', sezione: 'cliente', tipo: 'text', prefill: 'cognome' },
      { cella: 'F8', etichetta: 'Nome referente', sezione: 'cliente', tipo: 'text', prefill: 'nome' },
      { cella: 'D10', etichetta: 'Email', sezione: 'cliente', tipo: 'text', prefill: 'email' },
      { cella: 'F10', etichetta: 'Telefono', sezione: 'cliente', tipo: 'text', prefill: 'telefono' },
      { cella: 'D9', etichetta: 'Indirizzo', sezione: 'cliente', tipo: 'text', largo: true, prefill: 'indirizzo' },
      { cella: 'F9', etichetta: 'Comune', sezione: 'cliente', tipo: 'text', prefill: 'comune' },
      { cella: 'H9', etichetta: 'CAP', sezione: 'cliente', tipo: 'text', prefill: 'cap' },
      { cella: 'H10', etichetta: 'Provincia', sezione: 'cliente', tipo: 'select', obbligatorio: true, prefill: 'provincia', nota: 'Determina la tariffa' },

      { cella: 'D12', etichetta: 'Tipo di veicolo', sezione: 'veicolo', tipo: 'select', ...tipoVeicolo },
      { cella: 'D13', etichetta: 'Marca', sezione: 'veicolo', tipo: 'select', def: '' },
      { cella: 'D14', etichetta: 'Modello', sezione: 'veicolo', tipo: 'text' },
      { cella: 'F12', etichetta: 'Targa', sezione: 'veicolo', tipo: 'text' },
      { cella: 'F13', etichetta: 'Telaio', sezione: 'veicolo', tipo: 'text' },
      { cella: 'F15', etichetta: 'Data di immatricolazione', sezione: 'veicolo', tipo: 'date', def: '' },
      { cella: 'D15', etichetta: 'Valore del veicolo', sezione: 'veicolo', tipo: 'money', obbligatorio: true },
      { cella: 'F14', etichetta: 'IVA', sezione: 'veicolo', tipo: 'select', opzioni: ['iva esclusa', 'iva inclusa'] },

      { cella: 'D17', etichetta: 'Copertura', sezione: 'ass1', tipo: 'select', largo: true },
      { cella: 'D18', etichetta: 'Durata (mesi)', sezione: 'ass1', tipo: 'select', se: attiva('D17') },
      { cella: 'F17', etichetta: 'Cristalli', sezione: 'ass1', tipo: 'select', se: attiva('D17') },
      { cella: 'H19', etichetta: 'Numero mezzi (cristalli)', sezione: 'ass1', tipo: 'select', se: (lv) => attiva('D17')(lv) && !!lv('F17') && lv('F17') !== 'no' },
      { cella: 'H17', etichetta: 'Kasko', sezione: 'ass1', tipo: 'select', se: attiva('D17') },
      { cella: 'D19', etichetta: 'Sconto %', sezione: 'ass1', tipo: 'number', def: 0, max: 'C_AUTO!H10', maxScala: 100, se: attiva('D17'), nota: 'negativo = ricarico' },
      { cella: 'F18', etichetta: 'Vincolo a favore di', sezione: 'ass1', tipo: 'text', se: attiva('D17') },
      { cella: 'H18', etichetta: 'Durata vincolo (mesi)', sezione: 'ass1', tipo: 'int', se: attiva('D17') },

      { cella: 'D21', etichetta: 'Polizza', sezione: 'ass2', tipo: 'select', largo: true },
      { cella: 'F21', etichetta: 'Importo assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'F22', etichetta: 'Importo da assicurare', sezione: 'ass2', tipo: 'money', se: (lv) => attiva('D21')(lv) && lv('F21') === 'altro importo' },
      { cella: 'D23', etichetta: 'Durata (mesi)', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'D24', etichetta: 'Sconto %', sezione: 'ass2', tipo: 'number', def: 0, max: maxSconto2, maxScala: 100, se: attiva('D21') },
      { cella: 'F24', etichetta: 'Vincolo', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'H21', etichetta: 'Assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'F23', etichetta: 'Ditta individuale', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'H22', etichetta: 'Nome assicurato', sezione: 'ass2', tipo: 'text', se: attiva('D21') },
      { cella: 'H23', etichetta: 'Cognome assicurato', sezione: 'ass2', tipo: 'text', se: attiva('D21') },
      { cella: 'D22', etichetta: 'Età assicurato', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'H25', etichetta: 'In veste di', sezione: 'ass2', tipo: 'select', se: attiva('D21') },
      { cella: 'H26', etichetta: 'Ruolo key man', sezione: 'ass2', tipo: 'text', se: (lv) => attiva('D21')(lv) && lv('H25') === 'key man' },

      { cella: fin.anticipo, etichetta: 'Anticipo', sezione: 'pagamento', tipo: 'money', def: 0 },
      { cella: fin.attiva, etichetta: 'Finanziamento', sezione: 'pagamento', tipo: 'select' },
      { cella: fin.durata, etichetta: 'Durata finanziamento (mesi)', sezione: 'pagamento', tipo: 'select', se: (lv) => lv(fin.attiva) === 'si' },
      { cella: fin.tasso, etichetta: 'Tasso', sezione: 'pagamento', tipo: 'select', formato: 'pct', se: (lv) => lv(fin.attiva) === 'si' },
      { cella: 'H3', etichetta: 'Data del preventivo', sezione: 'pagamento', tipo: 'date' },
    ],
    risultati: [
      { cella: out.totale, etichetta: 'Prezzo polizza · totale cliente', formato: 'eur', principale: true },
      { cella: out.rata, etichetta: 'Rata mensile', formato: 'eur' },
      { cella: out.finanziare, etichetta: 'Da finanziare', formato: 'eur' },
      { cella: out.tan, etichetta: 'TAN', formato: 'pct' },
      { cella: out.taeg, etichetta: 'TAEG', formato: 'pct' },
      { cella: out.listino, etichetta: 'Prezzo di listino', formato: 'eur', interno: true },
      { cella: out.sconto, etichetta: 'Sconto applicato', formato: 'eur', interno: true },
      { cella: out.tasso, etichetta: 'Tasso cliente', formato: 'pct', interno: true },
      { cella: 'J3', etichetta: 'Provvigione Mercurio (collaboratore)', formato: 'eur', interno: true, provvigione: true },
    ],
    avvisi: out.avvisi,
    documenti: [
      // Le pagine della protezione del credito servono solo se è attiva.
      // Il questionario sanitario inizia su una pagina nuova (nel file l'interruzione era automatica, non salvata).
      { foglio: 'C_CLIENTE', titolo: 'Proposta cliente', range: (lv) => `A1:I${attiva('D21')(lv) ? 190 : clienteFino}`, interruzioni: interruzioniCliente },
      { foglio: 'ADESIONE', titolo: 'Modulo di adesione' },
      { foglio: 'INCARICO', titolo: 'Incarico' },
      { foglio: 'PRIVACY', titolo: 'Privacy' },
      { foglio: 'Q_AZ', titolo: 'Questionario veicoli' },
      { foglio: 'Q_AZ_V', titolo: 'Questionario patrimonio' },
      { foglio: 'AL3', titolo: 'Allegato 3' },
      { foglio: 'AL4', titolo: 'Allegato 4' },
      { foglio: 'C_INTERNA', titolo: 'Scheda interna', interno: true },
    ],
  };
}

export const TIPI = {
  B1: veicoli({ titolo: 'Auto', riconosci: /assicurativo auto/, icona: 'truck', b1: true, interruzioniCliente: [112], tipoVeicolo: { opzioni: ['Automobile', 'Veicolo commerciale < 35 q.li'] }, maxSconto2: 'C_AUTO!AJ17', clienteFino: 57 }),
  B2: veicoli({ titolo: 'Veicoli commerciali fino a 35 q.li', riconosci: /< ?35 ?q/, icona: 'truck', interruzioniCliente: [111], tipoVeicolo: { fisso: 'Veicolo commerciale < 35 q.li' }, correzioni: CORREZIONI.B2, maxSconto2: 'C_AUTO!AJ17', clienteFino: 57 }),
  B3: veicoli({ titolo: 'Autocarri oltre 35 q.li e camper', riconosci: /> ?35 ?q/, icona: 'truck', correzioni: CORREZIONI.B3, maxSconto2: 'C_AUTO!AO17', clienteFino: 55 }),
  C4: beniStrumentali({ titolo: 'Beni strumentali da cantiere', riconosci: /da cantiere/, rigaProposta: [103, 149], icona: 'truck' }),
  C5: beniStrumentali({ titolo: 'Beni strumentali a impiego fisso', riconosci: /impiego fisso/, rigaProposta: [101, 147], icona: 'grid' }),
};
