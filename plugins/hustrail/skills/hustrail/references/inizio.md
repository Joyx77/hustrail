# Partire da zero (prima di scrivere il codice)

Si usa quando la cartella è vuota o quasi, o l'utente vuole iniziare un progetto. Qui non serve la mappa (`costruisci` si ferma se non c'è codice). Parla semplice: chi inizia da zero spesso non conosce i termini.

## 1. Capire cosa si sta costruendo
Una domanda alla volta (con AskUserQuestion se c'è), saltando ciò che l'utente ha già detto:
1. Che cosa deve fare, e qual è la **prima cosa** che deve saper fare?
2. Per chi è: solo per te, un gruppo di persone, il pubblico?
3. Dove si usa: telefono Android, iPhone, sito, programma per computer, solo un server?
4. Dati delicati (salute, soldi, documenti, minori) o accesso con account?
5. Lavori da solo o in squadra? Cosa sai già programmare?

## 2. Proporre la base (e aspettare un sì)
Scrivi una proposta di una pagina: cosa c'è nella prima versione e **cosa no**, linguaggio e strumenti con il perché in una riga, cartelle, dati, rischi. Proponi una scelta, non un elenco.

| Si costruisce | Base consigliata (salvo preferenze dell'utente) |
|---|---|
| App Android | Kotlin, Jetpack Compose, `ui / domain / data` |
| App iPhone | Swift, SwiftUI |
| App per entrambi | Flutter (Dart), o React Native se conosce già JavaScript |
| Sito o app web | TypeScript; un sito di sole pagine resta HTML e CSS |
| Server / API | il linguaggio che l'utente conosce (Kotlin/Ktor, TypeScript, Python, Go, C#, PHP) |
| Automazione | Python |

Controlla sulla documentazione ufficiale le versioni attuali prima di scriverle. Con dati sanitari o di pagamento, o utenti minorenni, dillo subito: servono obblighi di legge (GDPR) e un parere di un professionista.

## 3. Preparare il progetto (dopo il sì)
- `git init` e `.gitignore` adatto; **nessun segreto nel codice**.
- `README.md` (cosa fa, come si avvia) e `docs/decisioni.md` (scelta, perché, data).
- Cartelle per strati, un test che passa fin dal primo giorno.
- `.mappa/regole.json` con le regole d'architettura, per esempio:
```json
{ "regole": [ { "gruppo": "com.esempio.app.domain", "non_deve_usare": ["com.esempio.app.data", "com.esempio.app.ui"], "perche": "la logica non dipende da database e schermate" } ],
  "max_righe_file": 400, "cicli_vietati": true }
```
  `gruppo` e `non_deve_usare` accettano package o percorsi di cartella.
- In squadra: controllo automatico a ogni modifica con test, `verifica` e `controlla --sarif` (lo script va copiato o installato dove gira).

- Scrivi cosa deve fare in `docs/REQUISITI.md` (`requisiti nuovo`, poi sostituisci gli esempi con le risposte del punto 1) e metti il numero (R1…) nella prova che lo controlla.
- Controlla i programmi sul computer con `ambiente` e, per ciò che manca, chiedi prima di installare.

## 4. Skill che servono
Dal tipo di progetto elenca le **competenze** necessarie (es. design delle schermate, sicurezza dei dati, test, pubblicazione). Per ciascuna indica quale skill tra quelle che hai in contesto la copre, o «nessuna». Per quelle scoperte offri la frase «/hustrail cerca skill per: …» (parte 2 di [cerca-skill.md](cerca-skill.md)): la ricerca parte solo se l'utente la chiede.

## 5. Scrivere a piccoli passi
Una funzione completa alla volta, che si possa provare. Dopo il primo codice: `costruisci`, poi segui [fasi.md](fasi.md). Scrivi il codice solo se l'utente lo chiede; a chi vuole imparare, spiega il passo prima di farlo.
