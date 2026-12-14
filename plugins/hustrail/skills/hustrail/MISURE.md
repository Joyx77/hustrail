# Misure di Hustrail 1.1.0

Ultimo calcolo: 2026-12-14.

## Falsi allarmi su esempi con risposta nota

24 piccoli casi scritti a mano da chi ha scritto le regole: **0 falsi allarmi, 0 problemi mancati**. Dicono che le regole fanno quello che dichiarano su casi semplici, non quanto sbagliano su un progetto vero.

| Regola | Casi | Giusti | Falsi allarmi | Mancati |
|---|---|---|---|---|
| MP-SECRET | 3 | 3 | 0 | 0 |
| MP-RUNBLOCKING | 3 | 3 | 0 | 0 |
| MP-GLOBALSCOPE | 2 | 2 | 0 | 0 |
| MP-UNUSED-IMPORT | 3 | 3 | 0 | 0 |
| MP-UNUSED-SYMBOL | 2 | 2 | 0 | 0 |
| MP-DEAD-FILE | 2 | 2 | 0 | 0 |
| MP-WEB-SQL | 3 | 3 | 0 | 0 |
| MP-WEB-EVAL | 2 | 2 | 0 | 0 |
| MP-LONG-FUNCTION | 2 | 2 | 0 | 0 |
| MP-DEEP-NESTING | 2 | 2 | 0 | 0 |

## Controllo a campione su un progetto vero

Un'app Android con sito e server (circa 300 file): controllate a mano alcune voci per regola, non tutte.

- `runBlocking` segnalato sulla riga di `import`: falso allarme, corretto.
- Query SQL composta da pezzi fissi: segnalata «da verificare», a giudizio sicura.
- Blocchi duplicati tra app e server: veri, poco utili.
- Import inutili (48 su 48) e funzioni mai usate (2 su 2): veri.
- L'analisi precisa (compilatore e Lint) non è stata lanciata.

## Token (stima: caratteri ÷ 4)

Progetto reale di 293 file (classe di prova con 28 file che la usano), 58.821 righe.

| Domanda | Leggendo i file | Con il comando |
|---|---|---|
| Com'è fatto il progetto | ~741.526 | ~1349 |
| Chi usa la classe più collegata | ~148.284 | ~116 |
| Cosa si rompe se lo cambio | ~148.284 | ~1776 |

È il caso più favorevole: chi lavora bene non legge tutto, cerca con grep e apre solo alcuni file. La risposta del comando è un indice, e prima di correggere i file vanno comunque letti. Il risparmio vero in una sessione non è stato misurato.
