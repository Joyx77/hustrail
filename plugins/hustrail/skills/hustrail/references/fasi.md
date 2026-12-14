# Le fasi di un progetto fatto bene

Per ogni fase: cosa ottenere, con cosa controllare, quando si può andare avanti. Adatta al tipo di progetto (`riepilogo`, riga «Che cos'è»). Proponi solo la fase in cui si trova l'utente; non fare tutto insieme.

| Fase | Obiettivo | Controllo | Si passa quando |
|---|---|---|---|
| 1. Organizzazione | strati chiari, requisiti scritti, git | `sottosistemi`, `regole`, `verifica`, `requisiti` | nessun ciclo né regola violata, ogni requisito ha una prova |
| 2. Scrittura | funzioni piccole, errori gestiti, niente copie | `zona` prima, `rischio` dopo ogni modifica | nessuna rottura probabile, build pulita |
| 3. Design | stessi colori, testi e spazi ovunque; stati vuoto, caricamento, errore; accessibilità | `schermate`, `fotografa` (Android) | ogni schermata provata, anche con testo grande e tema scuro |
| 4. Sicurezza | niente segreti, permessi minimi, dati cifrati, niente dati personali nei log | `controlla`, `precisa` (Android) | nessuna criticità alta aperta |
| 5. Test | la logica importante è provata | `controlla` (senza test), `impatto` | i percorsi principali hanno un test che passa |
| 6. Rilascio | versione, privacy, piano per tornare indietro, errori visibili | `pagella`, `controlla --sarif` | pagella senza rossi, prova su un dispositivo vero |

## Differenze per tipo
- **App Android / iPhone / Flutter:** permessi spiegati all'utente, regole del negozio (scheda privacy, età), prova su schermi piccoli.
- **Sito o app web:** pagine veloci, tastiera e lettori di schermo, controlli sugli input anche lato server, cookie.
- **Server / API:** autenticazione e autorizzazione su ogni richiesta, limiti di frequenza, copie dei dati, log senza dati personali.
- **Script:** istruzioni per avviarlo, nessun percorso fisso o password dentro, prova su dati finti prima di quelli veri.

## Limiti da dire
Design, accessibilità, regole dei negozi e obblighi di legge **non** li controlla lo script: sono controlli ragionati o da fare a mano. Per Swift, Dart, C#, Go e PHP la mappa è di base: le proposte di pulizia sono prudenti e quelle «da controllare» vanno verificate a mano.
