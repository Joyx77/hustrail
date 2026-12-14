# "Descrivi il problema": dalla frase dell'utente alla correzione verificata

L'utente spesso non sa dove sta il problema nel codice: lo descrive per quello che vede. Il tuo compito è tradurre il sintomo in file e righe, dimostrare la causa e correggerla in modo sicuro.

## 1. Capire il sintomo (al massimo 3 domande, solo quelle che servono)
- **Cosa succede** esattamente e **cosa si aspettava**.
- **Dove**: quale schermata, quale pulsante, quali passi per farlo accadere.
- **Quando**: sempre o a volte? Da quando (dopo un aggiornamento, una modifica)?
Se l'utente ha già dato queste informazioni, non chiederle di nuovo.

## 2. Trovare l'errore vero
- Se c'è un messaggio d'errore o un crash, fallo copiare all'utente, oppure, con il telefono collegato, leggi il log:
  `adb logcat -d -t 400 *:E` (solo lettura). Cerca le righe `FATAL EXCEPTION` e `Caused by`, e il primo file del progetto nello stack.
- Se non c'è errore (risultato sbagliato, schermata vuota), il punto di partenza è la schermata.

## 3. Localizzare il codice con la mappa
1. `costruisci` (se la mappa manca o è vecchia).
2. `schermate` → trova la schermata citata dall'utente: file, ViewModel, regole, dati.
3. `cerca` con le parole del sintomo (nome del pulsante, del dato, del messaggio) e con i nomi presi dallo stack trace.
4. `spiega` sul file sospetto e `percorso` dalla schermata al punto sospetto, per seguire il flusso: schermata → ViewModel → regole → dati.
5. `zona` sul file o sulla schermata sospetta: leggi solo i file che elenca.

## 4. Dimostrare la causa prima di correggere
- Formula un'ipotesi precisa: "il crash avviene perché X è null quando la lista è vuota, riga N".
- Se possibile, scrivi un **test che fallisce** riproducendo il problema (test unitario per la logica; per l'interfaccia, descrivi i passi di riproduzione).
- Se l'ipotesi non è confermata, non correggere a caso: torna al passo 3.
- Spiega all'utente la causa in parole semplici, prima di toccare il codice.

## 5. Correggere in sicurezza
Segui [sicurezza.md](sicurezza.md): copia di sicurezza con `salva`, situazione di partenza, correzione minima, build e test. Il test del passo 4 ora deve passare.

## 6. Chiudere
- Cosa era rotto, perché, cosa hai cambiato (file e righe), come l'hai verificato.
- Come provarlo sul telefono (passi precisi).
- Se lo stesso errore può esistere altrove (`chi-usa`, `cerca`), segnalalo senza correggerlo: chiedi.
- La frase per annullare: «annulla l'ultima correzione».
