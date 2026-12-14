// squadra.js — lavoro in gruppo: soglie e regole pronte, requisiti collegati alle prove, controllo prima del push.
"use strict";
const fs = require("fs");
const path = require("path");

const SOGLIE = { righe_file: 500, righe_funzione: 80, annidamento: 5 };
const leggiRegole = (outDir) => { try { return JSON.parse(fs.readFileSync(path.join(outDir, "regole.json"), "utf8")); } catch { return {}; } };
function soglie(outDir) {
  const s = { ...SOGLIE }, u = leggiRegole(outDir).soglie || {};
  for (const k of Object.keys(s)) if (Number.isInteger(u[k]) && u[k] > 0) s[k] = u[k];
  return s;
}

// ---------------------------------------------------------------- modelli di regole
const MODELLI = {
  prudente: { cosa: "solo i cicli tra parti sono vietati; soglie larghe (progetti già avviati)", soglie: { righe_file: 800, righe_funzione: 120, annidamento: 6 }, strati: false },
  strati: { cosa: "schermate → logica → dati, niente cicli; soglie normali", soglie: { ...SOGLIE }, strati: true },
  severo: { cosa: "come «strati», con file e funzioni più corti (progetti nuovi)", soglie: { righe_file: 300, righe_funzione: 50, annidamento: 4 }, strati: true },
};
const STRATI = { dati: /^(data|dati|repository|repositories|persistence|db|database)$/i, logica: /^(domain|dominio|logic|logica|usecase|usecases|core)$/i, schermate: /^(ui|screens?|presentation|views?|pages|components|schermate)$/i };

// le regole di strato nascono dalle cartelle vere del progetto: un nome inventato non colpirebbe nessun file
function strati(g) {
  const trovati = { dati: new Set(), logica: new Set(), schermate: new Set() };
  for (const n of g.nodes) {
    if (n.test) continue;
    const parti = n.pkg ? n.pkg.split(".") : n.id.split("/").slice(0, -1);
    for (let i = 0; i < parti.length; i++) {
      const tipo = Object.keys(STRATI).find((t) => STRATI[t].test(parti[i]));
      if (tipo) { trovati[tipo].add(parti.slice(0, i + 1).join(n.pkg ? "." : "/")); break; }
    }
  }
  const lista = (t) => [...trovati[t]].sort();
  const regole = [];
  for (const g2 of lista("logica")) if (lista("dati").length || lista("schermate").length) regole.push({ gruppo: g2, non_deve_usare: [...lista("dati"), ...lista("schermate")], perche: "la logica resta indipendente da database e schermate" });
  for (const g2 of lista("dati")) if (lista("schermate").length) regole.push({ gruppo: g2, non_deve_usare: lista("schermate"), perche: "i dati non conoscono le schermate" });
  return regole;
}

// scrive regole.json senza mai cambiare quello che l'utente ha già messo: aggiunge solo ciò che manca
function usaModello(g, outDir, nome) {
  const file = path.join(outDir, "regole.json");
  if (!nome || !MODELLI[nome]) {
    console.log("Modelli di regole (scrivi: regole <progetto> <nome>):\n" + Object.entries(MODELLI).map(([k, v]) => `- ${k}: ${v.cosa}`).join("\n"));
    return nome ? 1 : 0;
  }
  let R = {};
  if (fs.existsSync(file)) {
    try { R = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { console.log(`regole.json non è JSON valido, non lo tocco: ${e.message}`); return 2; }
  }
  const m = MODELLI[nome], aggiunto = [], tenuto = [];
  const metti = (k, v) => { if (R[k] === undefined) { R[k] = v; aggiunto.push(k); } else tenuto.push(k); };
  metti("soglie", m.soglie);
  metti("cicli_vietati", true);
  if (m.strati) {
    const s = strati(g);
    if (s.length) metti("regole", s);
    else console.log("Non ho trovato cartelle riconoscibili (ui, domain, data…): le regole tra strati non le scrivo.");
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(R, null, 2));
  console.log(`Modello «${nome}» in .mappa/regole.json. Aggiunto: ${aggiunto.join(", ") || "niente"}.` + (tenuto.length ? ` Già presenti e lasciati com'erano: ${tenuto.join(", ")}.` : ""));
  console.log("Controlla con: verifica <progetto>");
  return 0;
}

// ---------------------------------------------------------------- requisiti collegati alle prove
const MODELLO_REQ = `# Requisiti

Una riga per ogni cosa che il progetto deve fare, con un numero (R1, R2…).
Scrivi lo stesso numero nella prova che la controlla (nel nome o in un commento): \`requisiti\` dice quali restano senza prova.

- R1: (esempio) l'utente può salvare un appunto e ritrovarlo dopo aver chiuso l'app
- R2: (esempio) senza connessione compare un messaggio chiaro
`;
function requisiti(g, root, azione) {
  const file = path.join(root, "docs", "REQUISITI.md");
  if (azione === "nuovo") {
    if (fs.existsSync(file)) { console.log("docs/REQUISITI.md c'è già: non lo tocco."); return 1; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, MODELLO_REQ);
    console.log("Creato docs/REQUISITI.md: sostituisci gli esempi con le funzioni del tuo progetto.");
    return 0;
  }
  if (!fs.existsSync(file)) { console.log("Manca docs/REQUISITI.md. Crealo con: requisiti <progetto> nuovo"); return 0; }
  const req = [...fs.readFileSync(file, "utf8").matchAll(/^\s*[-*]\s*(?:\[[ x]\]\s*)?\**(R\d+)\**\s*[:.)—-]\s*(.+)$/gm)].map((m) => ({ id: m[1], testo: m[2].trim() }));
  if (!req.length) { console.log("Nessun requisito trovato. Formato: «- R1: cosa deve fare»."); return 0; }
  const prove = g.nodes.filter((n) => n.test).map((n) => { try { return { id: n.id, t: fs.readFileSync(path.join(root, n.id), "utf8") }; } catch { return { id: n.id, t: "" }; } });
  let scoperti = 0;
  const righe = req.map((r) => {
    const dove = prove.filter((p) => new RegExp("(^|[^A-Za-z0-9])" + r.id + "(?![0-9])").test(p.t)).map((p) => p.id);
    if (!dove.length) scoperti++;
    return `${dove.length ? "✅" : "❌"} ${r.id}: ${r.testo}${dove.length ? " — " + dove.slice(0, 3).join(", ") : " — nessuna prova"}`;
  });
  console.log(`# Requisiti: ${req.length - scoperti} su ${req.length} hanno una prova\n` + righe.join("\n") + "\nNota: controllo che il numero compaia in un file di prova, non che la prova passi.");
  return scoperti ? 1 : 0;
}

// ---------------------------------------------------------------- controllo prima del push (gancio git)
const SEGNO = "# hustrail-gancio";
const sh = (p) => "'" + p.split(path.sep).join("/").replace(/'/g, "'\\''") + "'";
function gancio(root, mappaJs, azione) {
  const { execFileSync } = require("child_process");
  let dir;
  try { dir = path.resolve(root, execFileSync("git", ["-C", root, "rev-parse", "--git-path", "hooks"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()); }
  catch { console.log("Qui non c'è un repository git: prima serve `git init`."); return 2; }
  const file = path.join(dir, "pre-push"), prima = file + ".prima-di-hustrail";
  const mio = fs.existsSync(file) && fs.readFileSync(file, "utf8").includes(SEGNO);
  if (azione === "togli") {
    if (!mio) { console.log("Il controllo di Hustrail non è installato."); return 0; }
    fs.unlinkSync(file);
    if (fs.existsSync(prima)) fs.renameSync(prima, file);
    console.log("Controllo tolto. Il gancio che c'era prima, se c'era, è tornato al suo posto.");
    return 0;
  }
  if (azione !== "installa") { console.log(mio ? "Il controllo prima del push è installato. Per toglierlo: gancio <progetto> togli" : "Non installato. Per attivarlo: gancio <progetto> installa"); return 0; }
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(file) && !mio) {
    if (fs.existsSync(prima)) { console.log("C'è già un gancio pre-push e anche una sua copia: non tocco niente."); return 1; }
    fs.renameSync(file, prima);
  }
  // la copia nel progetto (.github/hustrail) ha la precedenza, così il gancio vale anche per i colleghi
  fs.writeFileSync(file, `#!/bin/sh
${SEGNO}: ferma il push se ci sono problemi nuovi di gravità media o alta. Per saltarlo una volta: git push --no-verify
righe=$(cat)
dir=$(git rev-parse --show-toplevel) || exit 0
prima="$(dirname "$0")/pre-push.prima-di-hustrail"
if [ -x "$prima" ]; then printf '%s\\n' "$righe" | "$prima" "$@" || exit $?; fi
mappa="$dir/.github/hustrail/mappa.js"
[ -f "$mappa" ] || mappa=${sh(mappaJs)}
if [ ! -f "$mappa" ] || ! command -v node >/dev/null 2>&1; then echo "hustrail: non trovato, push senza controllo" >&2; exit 0; fi
base=$(printf '%s\\n' "$righe" | awk 'NR==1 && $4 !~ /^0+$/ {print $4}')
if [ -z "$base" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then base=$(git rev-parse -q --verify '@{upstream}' || git rev-parse -q --verify origin/HEAD); fi
if [ -z "$base" ]; then echo "hustrail: primo push, niente con cui confrontare" >&2; exit 0; fi
node "$mappa" controlla "$dir" --nuovi --base "$base"
esito=$?
if [ $esito -eq 1 ]; then echo "hustrail: push fermato. Correggi i problemi qui sopra, oppure: git push --no-verify" >&2; exit 1; fi
exit 0
`, { mode: 0o755 });
  console.log("Controllo installato: a ogni `git push` si fermano i problemi nuovi di gravità media o alta." + (fs.existsSync(prima) ? " Il gancio che c'era viene eseguito prima." : ""));
  return 0;
}

module.exports = { SOGLIE, soglie, MODELLI, usaModello, requisiti, gancio };
