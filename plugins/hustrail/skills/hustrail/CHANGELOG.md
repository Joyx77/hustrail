# Registro delle modifiche

## 1.3.1 — 14 dicembre 2026
- Il comando «agente tutto» è più visibile: due bottoni nella pagina, suggerimento del comando e tabella dei comandi.
- In fondo al report, la stima dei token risparmiati (comando `risparmio`).

## 1.3.0 — 14 dicembre 2026
- Modalità «tutto»: l’agente corregge a giri tutto ciò che può in sicurezza. Comando `diario` per vedere com’è andato ogni passo.
- Comando per Hustrail agent con punto di ritorno e diario del lavoro; corretto il tasto che non copiava.

## 1.2.0 — 14 dicembre 2026
- Tasto «Agente» nella pagina della mappa: spiega Hustrail agent e copia la frase per usarlo.

## 1.1.1 — 14 dicembre 2026
- Corretto: su Windows l’installazione perdeva l’intestazione della skill (fini riga).

## 1.1.0 — 14 dicembre 2026
- `ambiente`: programmi necessari al progetto, senza installare niente.
- `regole`: tre modelli pronti; soglie cambiabili in `regole.json`.
- `requisiti`: requisiti numerati collegati alle prove.
- `gancio`: controllo prima del push, installabile e rimovibile.
- Schermate: disegno ricavato dal codice se manca la foto; la foto viene ricordata e segnata quando è vecchia; scatti automatici a scelta.
- Si rileggono solo i file cambiati.
- Licenza Apache 2.0 e avvertenza sull’uso nelle istruzioni.
- Lettore tree-sitter facoltativo per C#, Go e PHP (`albero`), installato solo su richiesta.
- `impostazioni`: ogni scelta (chiedi, fai da solo, mai) la decide chi usa la skill.
- Hustrail agent: corregge entro quelle scelte; le skill si installano da sole solo se l’utente lo attiva.
- `MISURE.md`: falsi allarmi su casi noti e stima dei token.
- Corretti: `controlla --nuovi` non vedeva i file appena creati; il file di avvio di un sito era proposto come mai usato.

## 1.0.0 — 14 dicembre 2026
- Partenza da zero (prima del codice) e guida in sei fasi.
- Tipo di progetto riconosciuto cartella per cartella.
- Linguaggi: Kotlin, Java, JS/TS, Python; mappa di base con pulizie prudenti per Swift, Dart, C#, Go, PHP.
- Distinzione delle funzioni omonime in Kotlin e Java; metodi Java; alias `@/` di tsconfig.
- `controlla --nuovi` (solo problemi introdotti) e modello per GitHub.
- Controlli di sicurezza per siti e server.
- «Prossimo passo»: un problema alla volta.
- Pagina e criticità in italiano o inglese.
- Abbinamento delle skill che l'utente ha già; ricerca di nuove solo su richiesta.

Misura dei falsi allarmi su un progetto vero (a campione): `runBlocking` segnalato sulle righe di `import` (corretto); query SQL a pezzi fissi segnalata «da verificare»; duplicati tra app e server veri ma poco utili; codice e import inutili controllati, tutti veri. L'analisi precisa non è stata lanciata.
