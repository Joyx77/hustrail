# Hustrail 1.3.1

Guida un progetto software dall'idea alla pubblicazione: mappa del codice, impatto delle modifiche, controlli, pulizie, per chi inizia e per chi lo fa di mestiere. Uso a proprio rischio: leggi le avvertenze.

## Comandi principali

| Scrivi in Claude Code | Cosa fa |
|---|---|
| `/hustrail:hustrail` | Guida il progetto: mappa, controlli, prossimo passo |
| `/hustrail:agente` | L'agente controlla e corregge secondo le tue scelte |
| `/hustrail:agente tutto` | L'agente corregge tutto ciò che può in sicurezza, poi dice cosa resta |

## Installazione

```
/plugin marketplace add Joyx77/hustrail
/plugin install hustrail@hustrail
```

## Hustrail agent

Un aiutante che controlla e corregge il progetto entro le scelte che fai tu (di partenza chiede prima di cambiare). Prima di modificare salva una copia e tiene un diario, così puoi tornare indietro. Per usarlo scrivi in Claude Code: `/hustrail:agente`, oppure `/hustrail:agente tutto` per fargli correggere tutto ciò che può in sicurezza. Lo trovi anche nel tasto «🤖 Agente» della pagina della mappa.

Serve Node.js 18 o successivo. Lo script di analisi non usa internet e non installa niente.

## Avvertenze e condizioni d'uso

**Installando o usando Hustrail accetti quanto segue. Se non sei d'accordo, non installarlo e non usarlo.**

1. **Così com'è.** Hustrail è gratuito ed è fornito "così com'è" e "come disponibile", senza garanzie di alcun tipo, esplicite o implicite: né che funzioni, né che sia privo di errori, sicuro o adatto al tuo scopo.
2. **A tuo rischio.** Lo usi sotto la tua responsabilità. Sei tu a decidere cosa fargli fare e sei responsabile delle modifiche che approvi o che lasci fare in automatico.
3. **Fai sempre una copia.** Prima di ogni modifica salva il progetto (con git o con il comando «salva»), lavora se possibile su una copia e prova tutto prima di pubblicare.
4. **L'intelligenza artificiale sbaglia.** Analisi, spiegazioni, correzioni e codice possono essere errati o incompleti: vanno controllati.
5. **I controlli non trovano tutto.** L'assenza di segnalazioni non vuol dire che il progetto sia sicuro o corretto. Il codice indicato come inutile potrebbe servire.
6. **Non è consulenza.** Non è una consulenza legale, di sicurezza o sulla privacy, e non certifica la conformità a leggi o regole di alcun negozio di app. Per questo rivolgiti a un professionista.
7. **Cose di terzi.** Programmi, pacchetti e skill che scegli di installare hanno le loro licenze e i loro rischi: li installi sotto la tua responsabilità.
8. **Costi e dati.** Eventuali costi (abbonamento, consumo di token, servizi esterni) sono a tuo carico. Il codice che Claude legge è trattato secondo le condizioni di Anthropic.
9. **Nessun obbligo di assistenza.** Gli autori non sono tenuti a correggere, aggiornare o dare supporto.
10. **Nessuna responsabilità.** Nella massima misura consentita dalla legge, gli autori e chi contribuisce non rispondono di danni diretti o indiretti di qualsiasi tipo: perdita o rovina di codice o dati, interruzioni, mancati guadagni, violazioni di sicurezza, costi o richieste di terzi.
11. **Limiti di legge.** Restano salvi i diritti che la legge non permette di escludere e la responsabilità per dolo o colpa grave.
12. **Nomi altrui.** Hustrail non è un prodotto di Anthropic né è approvato da Anthropic o dalle altre aziende citate; i loro nomi e marchi restano dei proprietari.

Licenza: Apache 2.0 (file LICENSE, in particolare i punti 7 e 8).

## Disclaimer and terms of use

**By installing or using Hustrail you accept the following. If you do not agree, do not install or use it.**

1. **As is.** Hustrail is free and provided "as is" and "as available", without warranties of any kind, express or implied, including that it works, is error-free, secure or fit for your purpose.
2. **At your own risk.** You are responsible for what you ask it to do and for the changes you approve or let it make automatically.
3. **Back up first.** Save your project (git or the `salva` command) before any change, work on a copy when possible, and test before releasing.
4. **AI makes mistakes.** Analysis, explanations, fixes and code may be wrong or incomplete: verify them.
5. **Checks do not find everything.** No findings does not mean the project is safe or correct. Code reported as unused may be needed.
6. **Not professional advice.** No legal, security or privacy advice, and no certification of compliance with any law or app store rule.
7. **Third parties.** Programs, packages and skills you choose to install have their own licences and risks.
8. **Costs and data.** Any costs are yours. Code read by Claude is handled under Anthropic's terms.
9. **No support obligation.** Authors are not required to fix, update or support it.
10. **No liability.** To the maximum extent permitted by law, authors and contributors are not liable for any direct or indirect damage, including loss or corruption of code or data, downtime, lost profits, security breaches, costs or third-party claims.
11. **Legal limits.** Rights that cannot be excluded by law, and liability for wilful misconduct or gross negligence, are unaffected.
12. **Names.** Hustrail is not an Anthropic product and is not endorsed by Anthropic or other companies mentioned.

Licence: Apache 2.0 (see LICENSE, sections 7 and 8).

## Licenza

Apache 2.0 — Copyright 2026 SevenCt.
