# Rete di sicurezza: prima, durante e dopo ogni modifica

Obiettivo: l'utente, anche se non programma, non deve mai avere paura di rompere l'app. Ogni modifica deve essere annullabile con una frase.

## Prima di modificare
1. **Stato del lavoro.** Se il progetto è un repository git, esegui `git status --short`. Se ci sono modifiche non salvate che non vengono da te, fermati e chiedi all'utente se vuole prima salvarle (commit) o metterle da parte: non mescolare il suo lavoro con il tuo.
2. **Branch.** In un repository git, proponi di lavorare su un branch nuovo (`correzione/<breve-descrizione>`). Crealo solo dopo il sì dell'utente. Non fare commit senza che l'utente lo chieda.
3. **Copia di sicurezza, sempre** (anche con git, e soprattutto senza):
   `node "<cartella di questa skill>/scripts/mappa.js" salva "<progetto>" <file da modificare…> <file da creare…> --nota "<cosa stai per fare>"`
   Includi anche i file che creerai: al ripristino verranno rimossi.
4. **Situazione di partenza.** Se esistono build e test, eseguili prima di toccare il codice e annota cosa fallisce già: così dopo distingui i problemi tuoi da quelli preesistenti. Comandi tipici Android: `gradlew.bat assembleDebug` e `gradlew.bat testDebugUnitTest` su Windows, `./gradlew …` altrove.
5. **Impatto.** Usa `impatto` sulle funzioni (o sui file) che toccherai e di' all'utente, in parole semplici, quali schermate potrebbero risentirne.

## Durante
- Modifiche piccole, una cosa alla volta. Niente "già che ci sono".
- Dopo ogni passo: build e test. Se qualcosa si rompe e non lo risolvi in due tentativi, ripristina e spiega cosa è successo.

## Dopo
- Lancia `rischio`: sistema le rotture probabili e le firme cambiate che segnala, poi lancia i test che indica.
- Esegui di nuovo build e test e confronta con la situazione di partenza.
- Rilancia `costruisci` e `pagella` e mostra i progressi.
- Chiudi sempre con le istruzioni per tornare indietro, in parole semplici:
  > Se qualcosa non ti convince, scrivimi **«annulla l'ultima correzione»** e rimetto i file com'erano.

## Quando l'utente chiede di annullare
1. `ripristina "<progetto>"` per elencare le copie; scegli quella giusta (di solito `ultima`) e dillo all'utente.
2. `ripristina "<progetto>" <id>`.
3. Se avevi creato un branch, chiedi se tornare a quello di prima ed eliminarlo.
4. Riesegui build e test per confermare che tutto è come prima.
