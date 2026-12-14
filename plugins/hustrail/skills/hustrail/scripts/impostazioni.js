// impostazioni.js — tutte le scelte dell'utente, in un posto solo (.mappa/impostazioni.json).
// Di partenza tutto è prudente («chiedi»): ognuno decide per sé, nessuna abitudine è imposta agli altri.
"use strict";
const fs = require("fs");
const path = require("path");

// [parte, voce, valori ammessi (il primo è quello di partenza), spiegazione]
const SCELTE = [
  ["Mappa", "crea_mappa", ["chiedi", "auto"], "creare la mappa la prima volta"],
  ["Analisi", "analisi_precisa", ["chiedi", "auto", "mai"], "compilatore e Lint, qualche minuto"],
  ["Correzioni", "correzioni", ["chiedi", "sicure", "tutte"], "sicure = import e codice mai usati · tutte = anche le riorganizzazioni, con compilazione e prove"],
  ["Git", "ramo", ["chiedi", "auto", "mai"], "lavorare su un ramo a parte"],
  ["Git", "commit", ["chiedi", "auto", "mai"], "salvare le modifiche nella storia del progetto (il push resta sempre all'utente)"],
  ["Git", "gancio", ["chiedi", "auto", "mai"], "controllo prima del push"],
  ["Regole", "regole", ["chiedi", "auto", "mai"], "scrivere regole di squadra in regole.json"],
  ["Schermate", "scatti", ["mano", "auto"], "auto = foto sull'emulatore acceso delle schermate nuove o cambiate"],
  ["Lettore tree-sitter", "albero", ["chiedi", "mai", "auto"], "aggiunta facoltativa per leggere meglio C#, Go e PHP (comando albero)"],
  ["Programmi", "installa_programmi", ["chiedi", "auto", "mai"], "auto = solo quelli elencati da «ambiente»"],
  ["Skill", "cerca_skill", ["richiesta", "auto", "mai"], "richiesta = cerca solo se lo chiedi · auto = cerca quando serve"],
  ["Skill", "installa_skill", ["chiedi", "mai", "auto"], "auto = installa da sola le skill che superano le soglie e l'analisi (rischioso: è codice di altri)"],
];
const NUMERI = [
  ["Skill", "skill_installazioni", 10000, "installazioni minime su skills.sh"],
  ["Skill", "skill_stelle", 1000, "stelle minime sul repository"],
  ["Correzioni", "file_per_giro", 10, "file cambiati al massimo prima di ricompilare e provare"],
];
const EDITORI = ["android", "google", "anthropics", "vercel-labs", "microsoft"];

const percorso = (outDir) => path.join(outDir, "impostazioni.json");
const grezze = (outDir) => { try { return JSON.parse(fs.readFileSync(percorso(outDir), "utf8")); } catch { return {}; } };

// un valore mancante o non ammesso torna a quello di partenza, il più prudente
function leggi(outDir) {
  const u = grezze(outDir), c = {};
  for (const [, k, valori] of SCELTE) c[k] = valori.includes(u[k]) ? u[k] : valori[0];
  for (const [, k, base] of NUMERI) c[k] = Number.isInteger(u[k]) && u[k] >= 0 ? u[k] : base;
  c.editori_fidati = Array.isArray(u.editori_fidati) && u.editori_fidati.every((e) => /^[\w.-]+$/.test(e)) ? u.editori_fidati : EDITORI;
  return c;
}

function impostazioni(outDir, voce, valore) {
  if (voce) {
    const s = SCELTE.find((x) => x[1] === voce), n = NUMERI.find((x) => x[1] === voce);
    let nuovo;
    if (s && s[2].includes(valore)) nuovo = valore;
    else if (n && /^\d{1,9}$/.test(valore || "")) nuovo = Number(valore);
    else if (voce === "editori_fidati" && /^(nessuno|[\w.-]+(,[\w.-]+)*)$/.test(valore || "")) nuovo = valore === "nessuno" ? [] : valore.split(",");
    else {
      console.log("Uso: impostazioni <progetto> <voce> <valore>\n" + SCELTE.map((x) => `- ${x[1]} ${x[2].join("|")}`).join("\n") + "\n" + NUMERI.map((x) => `- ${x[1]} <numero>`).join("\n") + "\n- editori_fidati <nome,nome|nessuno>");
      return 1;
    }
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(percorso(outDir), JSON.stringify({ ...grezze(outDir), [voce]: nuovo }, null, 1));
    if (voce === "installa_skill" && nuovo === "auto") console.log("⚠️ Le skill sono codice e istruzioni di altri: con «auto» vengono installate senza chiederti. Soglie e analisi riducono il rischio, non lo tolgono.");
  }
  const c = leggi(outDir);
  const parti = [...new Set([...SCELTE, ...NUMERI].map((x) => x[0]))];
  console.log("# Le tue scelte\n" + parti.map((p) => `## ${p}\n` + [
    ...SCELTE.filter((x) => x[0] === p).map((x) => `- ${x[1]}: ${c[x[1]]}  (${x[3]})`),
    ...NUMERI.filter((x) => x[0] === p).map((x) => `- ${x[1]}: ${c[x[1]]}  (${x[3]})`),
  ].join("\n")).join("\n") + `\n- editori_fidati: ${c.editori_fidati.join(",") || "nessuno"}  (passano anche sotto le soglie)` +
    "\n\nSempre vietato: push, pubblicare, leggere o stampare segreti, cancellare dati o file non creati da Hustrail.\nQueste scelte sono istruzioni per Claude: i blocchi veri si mettono nei permessi di Claude Code.");
  return 0;
}

module.exports = { impostazioni, leggi, SCELTE };
