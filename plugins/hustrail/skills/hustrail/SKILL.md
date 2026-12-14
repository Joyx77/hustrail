---
name: hustrail
argument-hint: "[agente | agente tutto]  (aggiungi tutto per correggere tutto)"
description: Guida un progetto software dall'idea alla pubblicazione, per chi inizia e per professionisti. Prima del codice: capire cosa si costruisce, struttura, regole, skill utili. Sul codice (Kotlin/Android, Java, JS/TS, Python; mappa di base per Swift, Dart, C#, Go, PHP): mappa di file, funzioni, schermate e sottosistemi; impatto e rischio delle modifiche (cosa si rompe); controlli statici di sicurezza, segreti, test mancanti e codice morto, con JSON/SARIF e conferma di compilatore Kotlin e Android Lint; regole d'architettura per CI; pagella; correzioni con backup. Modalità easy per chi non programma. Usare quando l'utente lancia /hustrail; vuole iniziare un progetto o organizzarlo bene; chiede di mappare, analizzare, controllare o riorganizzare codice; descrive un bug della sua app; oppure, se esiste .mappa/grafo.json, per domande su struttura e dipendenze prima di cercare nei file.
---

# Hustrail

Strumento da sviluppatore per capire, controllare e migliorare un progetto spendendo pochi token: il lavoro pesante lo fa uno script locale, senza dipendenze esterne. Per chi non programma c'è la **modalità easy**, un accessorio che si attiva a richiesta.

**Lingua:** rispondi sempre nella lingua dell'utente, qualunque sia. La pagina e le criticità sono in italiano o inglese: alla prima mappa lancia `lingua it` se l'utente scrive in italiano, `lingua en` per qualsiasi altra lingua. Le uscite dei comandi in chat restano in italiano: traducile quando le riporti.

## Stile: pro (predefinito) o easy

Lo stile è salvato nel progetto (`.mappa/impostazioni.json`); leggilo con `easy` senza argomenti.
- **Pro (predefinito):** risposte asciutte e tecniche: file:riga, codici regola (`MP-…`, `LINT-…`, `KOTLIN-WARNING`), diff, niente spiegazioni di base. La pagina si apre sulla Vista esperti e mostra testi tecnici.
- **Easy (`easy on`):** parole semplici, ogni termine tecnico spiegato la prima volta, si parla di schermate più che di file; la pagina si apre sui 🎬 Percorsi animati con la nuvoletta d'aiuto e le criticità sono spiegate con «come sistemarla».
- **Come si attiva:** l'utente scrive «modalità easy» / «easy off», oppure usa l'interruttore 🎓 Easy nella pagina (vale per quel browser). Alla prima creazione della mappa chiedi lo stile insieme al tipo di analisi. **Non cambiare mai stile da solo:** se l'utente sembra non essere un programmatore (descrive i problemi solo per quello che vede sullo schermo), proponi una volta la modalità easy e rispetta la risposta.
- La rete di sicurezza ([references/sicurezza.md](references/sicurezza.md)) vale in **entrambi** gli stili; in pro la riassumi in una riga.

## Guida: un passo alla volta o elenco

`guida passo|lista` (salvata con lo stile). Alla prima mappa chiedi anche questo, insieme a pro/easy: **elenco** (predefinito, tutto insieme) o **un passo alla volta**. In `passo` proponi un solo intervento per volta (il più grave), spiega perché è il prossimo, aspetta il sì, applicalo, lancia `rischio`, poi passa al successivo. Vale in entrambi gli stili.

## Avvertenza prima delle modifiche

La prima volta che in un progetto stai per modificare codice o installare qualcosa, di’ in due righe: Hustrail e l’IA possono sbagliare, si usa a proprio rischio, le condizioni complete sono in `AVVERTENZE.md`; proponi di salvare una copia e aspetta il sì. Vale anche se la scelta è «auto».

## Il comando `/hustrail:agente`

Se l’argomento è `agente`, avvia il subagente **Hustrail agent** ([agente/hustrail-agent.md](agente/hustrail-agent.md)) sul progetto corrente, con questo compito: controllare e correggere il progetto; prima di ogni intervento creare il punto di ritorno con `salva` e tenere il diario; alla fine dire cosa ha fatto e come tornare indietro. Se il subagente non è disponibile, segui tu quel file. Valgono le `impostazioni`: se è «chiedi», mostra l’elenco e aspetta il sì. Con `/hustrail:agente tutto` il compito è la modalità «tutto» di quel file: correggere tutto ciò che si può in sicurezza, a giri. Per sapere cosa è successo usa `diario`. (È diverso dal comando `agente` dello script, che mostra le impostazioni.) Se l’utente chiede di tornare indietro, leggi `.mappa/diario.md` e usa `ripristina`.

## La riga sul risparmio, in fondo al report

Quando finisci un lavoro in cui hai usato la mappa per aprire solo una parte del codice, lancia `risparmio <progetto> <file che hai davvero aperto>` e metti in fondo al report la riga che stampa, tale e quale: è una stima. Se non stampa la cifra, non scrivere niente. Non inventare numeri e non arrotondare in su.

## Far conoscere Hustrail agent

Dopo la prima mappa o il primo controllo di un progetto, di’ in una riga (una volta sola) che c’è anche **Hustrail agent**, che controlla e corregge il progetto entro le scelte dell’utente: basta scrivere `/hustrail:agente` (controlla e corregge) oppure `/hustrail:agente tutto` (corregge tutto ciò che può in sicurezza): nominali tutti e due. Nella pagina c’è il tasto «🤖 Agente».

## Le scelte dell’utente
La skill serve a persone diverse: **decide chi la usa**, non chi l’ha scritta. All’inizio leggi `impostazioni "<progetto>"`. Dove queste istruzioni dicono di chiedere o di aspettare un sì, segui la voce corrispondente: `chiedi` = chiedi, `auto` = fai senza chiedere e poi riferisci, `mai` = non farlo. Se l’utente dice come vuole una cosa («correggi senza chiedermelo»), salvala con `impostazioni <progetto> <voce> <valore>`. Di partenza è tutto prudente. Le istruzioni personali dell’utente, quando sono più strette, vincono; non sono scritte nella skill. Restano sempre vietati push, pubblicazione, lettura di segreti e cancellazione di dati dell’utente.
Con **Hustrail agent** ([agente/hustrail-agent.md](agente/hustrail-agent.md)) la correzione procede da sola entro queste scelte: prima di lanciarlo mostrale all’utente e chiedi solo quelle che vuole cambiare.

## Lo script

`node "<cartella di questa skill>/scripts/mappa.js" <comando> "<progetto>" […]`

Legge il codice senza modificarlo, non usa internet, non installa niente. Scrive solo in `<progetto>/.mappa/` (escluso dai commit, tranne `regole.json`). Analizza Kotlin, Java, JS/TS e Python; per Swift, Dart, C#, Go e PHP fa la mappa di base: cerca codice inutile con prudenza (sicuro solo se privato, il resto «da controllare»), senza cancellare file interi né distinguere per tipo. Riconosce anche il tipo di progetto, cartella per cartella. Gli unici comandi che toccano file del progetto sono `ripristina` (rimette i file com'erano) e `foto` (che però scrive in `.mappa/`).

| Comando | A cosa serve |
|---|---|
| `costruisci [--profondita N]` | Crea o aggiorna la mappa (1–2 secondi) e la pagina `.mappa/grafo.html` |
| `riepilogo` | Gruppi, cicli, file centrali, file lunghi, isolati, diagramma Mermaid |
| `schermate ["Nome"]` | Elenco corto delle schermate; con un nome: codice, ViewModel, regole, dati |
| `zona "Schermata, file o simbolo" [--passi N]` | Solo la parte di mappa su cui lavorare: file vicini, chi li usa, test, criticità |
| `cerca "testo"` | File e simboli con quel nome |
| `spiega "File o Simbolo"` | Cosa dichiara, cosa usa, chi lo usa |
| `chi-usa "Simbolo"` | Righe esatte che usano un nome |
| `percorso "A" "B"` | Come sono collegati due elementi |
| `impatto "File o Simbolo" [--passi N]` | Cosa può rompersi modificandolo. Per una funzione: ogni riga che la usa, chi usa quelle funzioni, schermate coinvolte, test |
| `rischio [--base ref] [--json]` | Cosa può rompersi con le **modifiche in corso** (git diff, o file cambiati dopo la mappa): funzioni tolte ma ancora usate, firme cambiate, schermate coinvolte, test da lanciare, criticità sulle righe toccate. Livello 🟢/🟡/🔴; esce con 2 se alto |
| `sottosistemi` | Gruppi di file molto collegati tra loro (zone logiche calcolate dai collegamenti, non dalle cartelle) |
| `skill` | Tipi di problema trovati e skill abbinate (`.mappa/skill.json`); «cerca skill per: …» → [references/cerca-skill.md](references/cerca-skill.md) |
| `centrali` | File da cui dipende di più il resto |
| `controlla [--tutto\|--json\|--sarif]` | Segreti, problemi Android, file senza test, funzioni lunghe o annidate, duplicati, codice e import mai usati, codice commentato, TODO. `--json`: criticità con codici regola; `--sarif`: `.mappa/controlli.sarif` per GitHub code scanning/CI |
| `easy [on\|off]` | Mostra o cambia lo stile (pro di base, easy per chi non programma) e aggiorna la pagina |
| `guida [passo\|lista]` | Un problema alla volta (pulsante «➡️ Prossimo passo» nella pagina) o elenco completo |
| `controlla --nuovi [--base ref]` | Solo i problemi introdotti rispetto a un commit (di base HEAD); uscita 1 se ce ne sono di medi o gravi. Per GitHub: [references/github.md](references/github.md) |
| `lingua it\|en` | Lingua della pagina e delle criticità |
| `pagella` | Voti a semaforo (stabilità, sicurezza, test, ordine) con confronto con la volta precedente |
| `impostazioni [voce valore]` | Tutte le scelte dell’utente (vedi «Le scelte dell’utente») |
| `albero [installa\|togli]` | Lettore tree-sitter facoltativo per C#, Go e PHP. Senza argomento spiega cos’è e se per questo progetto conviene: se dice CONSIGLIATO proponilo, altrimenti non insistere. `installa` scarica da internet in `~/.hustrail/tree-sitter`: segui la voce `albero` (di partenza chiedi) |
| `ambiente` | Programmi che servono al progetto, presenti, mancanti o vecchi. Non installa niente: per ciò che manca mostra il comando, da lanciare solo dopo il sì dell’utente. Lancialo quando si inizia un progetto o qualcosa non parte |
| `regole [prudente\|strati\|severo]` | Regole di squadra pronte in `.mappa/regole.json` (soglie, strati presi dalle cartelle vere); aggiunge solo ciò che manca. Proponi, scrivi dopo il sì. Su un progetto già avviato consiglia `prudente`: `strati` e `severo` possono segnalare subito molte violazioni e fermare i controlli automatici |
| `requisiti [nuovo]` | `docs/REQUISITI.md` con R1, R2…: dice quali non hanno una prova che li citi. `nuovo` crea il file (dopo il sì) |
| `gancio [installa\|togli]` | Controllo prima di ogni `git push`: ferma i problemi nuovi medi o alti. Modifica i ganci git: installalo solo se l’utente lo chiede o accetta |
| `scatti [auto\|mano]` | Con `auto`, ricostruendo la mappa fotografa sull’emulatore acceso le schermate nuove o cambiate. Di partenza `mano` |
| `verifica` | Controlla le regole in `.mappa/regole.json`; termina con errore se violate (adatto a CI o pre-commit) |
| `precisa` | Analisi precisa con gli strumenti ufficiali già nel progetto (compilatore Kotlin e Android Lint): 3–15 minuti secondo la grandezza del progetto (Lint è la parte più lenta). Solo progetti Android/Gradle. Scrive solo nelle cartelle `build/` e in `.mappa/precisa.json`; Gradle può scaricare dipendenze mancanti |
| `fotografa [--rifai] [--pacchetto id]` | Apre l'app su un emulatore e fotografa da sola le schermate seguendo i collegamenti (mai sul telefono vero, salvo `--telefono` con il consenso dell'utente) |
| `foto <Schermata> [file.png]` | Salva l'immagine di una schermata: dal telefono collegato via adb, o da uno screenshot |
| `risparmio [file aperti…]` | Stima dei token non letti, per il report |
| `salva <file…> [--nota "…"]` | Copia di sicurezza dei file prima di modificarli, annotata in `.mappa/diario.md` |
| `diario [codice ok\\|fallito\\|annullato "nota"]` | Cosa è stato fatto, com’è andato ogni passo e come tornare indietro |
| `ripristina [id\|ultima]` | Elenca le copie o rimette i file com'erano |

Se un comando avvisa che dei file sono cambiati dopo la costruzione, rilancia `costruisci`.

**Dati completi, sempre disponibili:** in chat i comandi danno una versione corta per risparmiare token; `--tutto` dà l'elenco completo, `--json` e `--sarif` le uscite per strumenti, `.mappa/grafo.json`, `controlli.json` e `precisa.json` contengono tutto, e la pagina ha sempre la **🧩 Vista esperti**. Per CI: `verifica` (regole d'architettura, uscita 1 se violate) e `controlla --sarif`.

**La mappa resta nel progetto:** `.mappa/grafo.json` sopravvive alla chiusura di Claude. In una nuova sessione non rileggere il progetto: interroga la mappa con i comandi; rilancia `costruisci` (2–3 secondi, nessun token di lettura) solo se lo script avvisa che dei file sono cambiati.

**Lavorare su una parte:** prima di modificare qualcosa usa `zona` sul punto da cambiare e leggi solo i file che elenca (al massimo `--passi 2`). Non leggere file fuori dalla zona senza un motivo preciso.

**Dopo ogni modifica al codice** (tua o dell'utente), prima di dire che hai finito o di proporre un commit: lancia `rischio`. Se segnala rotture probabili o firme cambiate, sistemale o verifica le chiamate elencate; lancia i test indicati; se non ci sono test, di' quali schermate provare a mano. Riporta all'utente solo il livello e i punti da controllare, non l'intero elenco.

**Controprova (facoltativa, solo per i casi con `?`):** se lo strumento LSP è disponibile e ha un server per quel linguaggio, usa `findReferences` sulla dichiarazione; se dà errore, leggi la riga e non insistere.

**Nomi ambigui:** se un nome corrisponde a più elementi, i comandi si rifiutano di indovinare ed elencano i candidati (uscita 3): rilancia con `"File.kt:Simbolo"`. Un `?` accanto a un uso vuol dire che quel file ha una sua funzione omonima: verifica leggendo la riga. In Kotlin e Java due funzioni omonime si distinguono dal tipo dell'oggetto quando è scritto nel codice.

**Due tipi di analisi:**
- **Veloce** (sempre, 2–3 secondi, zero token di lettura): un lettore del codice interno alla skill, senza librerie, che distingue codice, commenti e stringhe e i blocchi `{ }`. I risultati sono indicativi.
- **Precisa** (`precisa`, 3–15 minuti secondo la grandezza del progetto): il compilatore Kotlin e Android Lint confermano i problemi; nella pagina compaiono come «✔ confermato». Usala prima di una pulizia, prima di cancellare codice e prima di pubblicare l'app.

**Limiti** (da dire all'utente quando serve): l'analisi veloce ricava i collegamenti da import e nomi, e conosce i tipi solo quando sono scritti nel codice; i voti e i controlli sono indicativi. Prima di affermare o cambiare qualcosa di importante, verifica con `chi-usa`, leggendo il file o con l'analisi precisa.

## Immagini delle schermate
La pagina mostra la foto vera se c’è; altrimenti un disegno schematico ricavato dal codice, scritto «bozza dal codice»: non presentarlo come il design. **Mentre costruisci o modifichi un’app**, dopo aver avviato una schermata sull’emulatore salvane la foto con `foto <NomeSchermata>`: la mappa la ricorda e la segna «non aggiornata» quando il suo codice cambia. Senza emulatore l’utente può darti uno screenshot: `foto <NomeSchermata> <file.png>`.

## Scegli la modalità

0. **Progetto da iniziare** (cartella vuota o quasi, «voglio fare un'app/un sito») → [references/inizio.md](references/inizio.md). Per «a che punto siamo» o «cosa manca per pubblicare» → [references/fasi.md](references/fasi.md).
1. **Domanda su un progetto già mappato** → usa i comandi di interrogazione e poi leggi solo i file necessari.
2. **L'utente descrive un problema** ("si chiude quando salvo", "il grafico è sbagliato", "dopo l'aggiornamento non parte") → segui [references/problema.md](references/problema.md).
3. **`/hustrail cerca skill per: …`** → segui solo la parte 2 di [references/cerca-skill.md](references/cerca-skill.md), senza la procedura completa.
   **Negli altri casi, `/hustrail` o richiesta di analisi o controllo** → procedura completa qui sotto. **Se `.mappa/grafo.json` non esiste, prima chiedi all'utente se vuole crearla**, spiegando in due righe cosa fa: legge il codice senza modificarlo, crea la cartella `.mappa/` (esclusa da git) e la pagina con schermate, percorsi e cose da sistemare; l'analisi completa costa circa 7.000 token, le domande successive poche centinaia. **Nella stessa domanda fai scegliere il tipo di analisi e, se `.mappa/impostazioni.json` non esiste, lo stile (pro o easy)** (con AskUserQuestion se disponibile), dicendo il tempo:
   - **Veloce**: 2–3 secondi. Va bene per capire l'app e trovare cosa sistemare.
   - **Veloce + precisa**: 3–15 minuti in più secondo la grandezza del progetto (su un’app di circa 55.000 righe circa 12) per confermare i problemi con il compilatore Kotlin e Android Lint. Proponila solo per progetti Android/Gradle. Se esiste `.mappa/precisa.json`, usa la sua `durataSecondi` come stima.
   Salva lo stile scelto con `easy on|off`. Procedi solo dopo il sì. Lancia `precisa` in background se lo strumento lo permette, e intanto prosegui con la procedura; se fallisce (Java o SDK mancanti, build rotta), dillo in parole semplici e continua con i risultati veloci.
4. **"Fai la foto della schermata X"** → `foto X` (il telefono deve essere collegato con il debug USB, o l'emulatore aperto su quella schermata); se adb non funziona, chiedi uno screenshot e usa `foto X <percorso.png>`.
5. **Qualsiasi modifica al codice**, in ogni modalità → prima la rete di sicurezza in [references/sicurezza.md](references/sicurezza.md).

## Procedura completa

Regole: durante l'analisi non modificare il codice; leggi per intero al massimo 8–10 file; niente commit né cambi di branch; se la cartella contiene più progetti o worktree (`wt-*`), chiedi quale analizzare.

1. **Mappa:** `costruisci` (dopo il consenso, vedi sopra), poi `riepilogo`, `sottosistemi`, `schermate`, `centrali`. Se un emulatore Android è acceso e l'app è installata, lancia subito `fotografa` senza chiedere (solo emulatore). Se un gruppo supera ~5.000 righe, rilancia con `--profondita 5`. Per ogni ciclo usa `spiega` sui file coinvolti per trovare l'import che lo crea.
2. **Salute:** `pagella` e `controlla`. I segreti trovati sono la priorità assoluta: non ripeterne mai il valore, indica solo file e riga.
3. **Ricognizione leggera** con Glob e Grep: build e dipendenze, punti d'ingresso, test, convenzioni (`git log --oneline -20`), documentazione esistente.
4. **Lettura mirata:** i file più centrali o più lunghi, quelli dei cicli, i punti d'ingresso. Per Kotlin/Compose: logica nei ViewModel invece che in classi dedicate, `!!`, `GlobalScope`, database o rete sul thread principale, stato mutabile in `StateFlow`, `domain` che importa Android, Room o `data`, dati sensibili nei log.
5. **Guida:** scrivi `docs/MAPPA_PROGETTO.md` (massimo ~150 righe; se esiste, aggiornala segnando cosa è cambiato) con: in due righe; tecnologie; schermate principali e cosa fanno; come è organizzato; diagramma Mermaid; percorso di un'azione tipica dalla schermata al database; "dove guardare per…"; comandi utili non ovvi; punti delicati; pagella attuale; come interrogare la mappa.
6. **Pagina interattiva:** di' all'utente di aprire `.mappa/grafo.html` nel browser. Ha quattro viste: **🎬 Percorsi** (le schermate collegate dai pulsanti, con tour animato), **📱 Schermate** (una scheda per schermata), **🧩 Vista esperti** (mappa dei file, colorabile per cartelle o sottosistemi) e **🚦 Da sistemare** (criticità dalla più urgente, ognuna con cosa significa, come sistemarla e una frase pronta «Chiedi a Claude»; il filtro «🧹 Codice che non serve» raccoglie codice mai usato, file interi mai usati, codice lasciato nei commenti e import inutili, con una proposta di pulizia generale). Le schermate e i file con problemi hanno un bollino ⚠ o un anello colorato.
7. **Consigli:** se `controlla` trova codice che non serve, chiedi all'utente se preferisce toglierlo un pezzo alla volta o fare una pulizia generale (verifica, elenco «sicuro / da controllare», poi rimozione a piccoli gruppi con copia di sicurezza e test). Nel messaggio, al massimo 7 miglioramenti ordinati per beneficio/sforzo, divisi in architettura, codice e organizzazione. Per ognuno: cosa (file e righe), perché conta (in parole semplici), come, sforzo, rischio (usa `impatto`), priorità. Chiudi con una sola raccomandazione su da dove partire e chiedi quale applicare.
8. **Skill utili per le correzioni:** segui la parte 1 di [references/cerca-skill.md](references/cerca-skill.md) per abbinare ai problemi le skill che l'utente ha già. Il campo `skill` di una criticità (abbinamento fisso, già nella frase «Chiedi a Claude») va invocato quando la correggi; le voci in `skillMap` sono solo suggerimenti, da usare se l'utente le nomina. Rispetta le istruzioni dell'utente su quali skill si possono usare senza chiedere. La ricerca di skill nuove (parte 2) parte solo se l'utente la chiede.
9. **Regole:** se trovi dipendenze nella direzione sbagliata, proponi un `.mappa/regole.json` (il comando `verifica` senza file mostra il formato) così il problema non si ripresenta. Crealo solo se l'utente accetta.
10. **Dopo ogni miglioramento applicato:** rilancia `costruisci` e `pagella` e mostra i progressi (▲).

Solo se l'utente lo chiede: aggiungi al `CLAUDE.md` del progetto una riga che rimanda a `docs/MAPPA_PROGETTO.md` e `.mappa/`. Non copiare la guida nel `CLAUDE.md`.
