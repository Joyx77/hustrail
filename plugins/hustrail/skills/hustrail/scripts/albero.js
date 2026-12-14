// albero.js — lettore opzionale tree-sitter per C#, Go e PHP: capisce la grammatica invece di cercare schemi.
// Non fa parte di Hustrail: si installa solo se l'utente lo chiede, fuori dalla skill (~/.hustrail/tree-sitter).
// Se manca o non riesce a leggere un file, si usa la lettura normale.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const DIR = () => path.resolve(process.env.HUSTRAIL_ALBERO || path.join(os.homedir(), ".hustrail", "tree-sitter"));
const PACCHETTI = ["web-tree-sitter@0.27.3", "@vscode/tree-sitter-wasm@0.3.1"];
const GRAMMATICHE = { csharp: "tree-sitter-c-sharp", go: "tree-sitter-go", php: "tree-sitter-php" };
const motore = () => path.join(DIR(), "node_modules", "web-tree-sitter", "web-tree-sitter.js");
const grammatica = (l) => path.join(DIR(), "node_modules", "@vscode", "tree-sitter-wasm", "wasm", GRAMMATICHE[l] + ".wasm");
const installato = () => fs.existsSync(motore()) && Object.keys(GRAMMATICHE).every((l) => fs.existsSync(grammatica(l)));

const TIPI = {
  class_declaration: "classe", interface_declaration: "interfaccia", struct_declaration: "struttura", record_declaration: "record",
  record_struct_declaration: "record", enum_declaration: "enum", trait_declaration: "trait", type_spec: "type", type_alias: "alias",
};
const FUNZIONI = new Set(["method_declaration", "function_declaration", "function_definition"]);

function simboliDaAlbero(radice) {
  const out = [];
  (function visita(n, profondita) {
    const funzione = FUNZIONI.has(n.type), tipo = TIPI[n.type];
    let dentro = profondita;
    if (funzione || tipo) {
      const nome = n.childForFieldName("name");
      if (nome && profondita <= 2) {
        const s = { name: nome.text, kind: funzione ? "funzione" : tipo, line: nome.startPosition.row + 1 };
        if (profondita === 0) s.top = 1;
        // privato solo se scritto: nel dubbio non si propone come «sicuro da togliere»
        if (n.children.some((c) => /^(modifier|visibility_modifier)$/.test(c.type) && c.text === "private")) s.priv = 1;
        out.push(s);
      }
      if (funzione) return; // le dichiarazioni dentro una funzione sono locali
      dentro = profondita + 1;
    }
    for (const c of n.namedChildren) visita(c, dentro);
  })(radice, 0);
  return out.sort((a, b) => a.line - b.line);
}

// processo a parte (tree-sitter è asincrono, la costruzione della mappa no): riceve l'elenco, restituisce i simboli
async function leggiTutti() {
  const lista = JSON.parse(fs.readFileSync(0, "utf8"));
  const { Parser, Language } = await import(pathToFileURL(motore()).href);
  await Parser.init();
  const parser = new Parser(), lingue = {}, out = {};
  for (const { id, file, lang } of lista) {
    try {
      lingue[lang] = lingue[lang] || (await Language.load(grammatica(lang)));
      parser.setLanguage(lingue[lang]);
      const albero = parser.parse(fs.readFileSync(file, "utf8"));
      if (!albero.rootNode.hasError) out[id] = simboliDaAlbero(albero.rootNode);
      albero.delete();
    } catch {}
  }
  process.stdout.write(JSON.stringify(out));
}

// lista: [{id, file, lang}] -> Map(id -> simboli); i file che mancano si leggono nel modo normale
function simboli(lista) {
  if (!lista.length || !installato()) return new Map();
  const r = spawnSync(process.execPath, [__filename, "--leggi"], { input: JSON.stringify(lista), encoding: "utf8", timeout: 180000, maxBuffer: 256 * 1024 * 1024 });
  try { return new Map(Object.entries(JSON.parse(r.stdout))); } catch { return new Map(); }
}

function consiglio(g) {
  const righe = {};
  let totale = 0;
  for (const n of (g ? g.nodes : [])) { totale += n.lines; righe[n.lang] = (righe[n.lang] || 0) + n.lines; }
  const utili = (righe.csharp || 0) + (righe.go || 0) + (righe.php || 0);
  if (!g) return "Prima crea la mappa: così ti dico se nel tuo caso serve.";
  if (!utili) return "NON TI SERVE: nel progetto non ci sono C#, Go o PHP, gli unici linguaggi che questa aggiunta legge." + ((righe.swift || righe.dart) ? " Swift e Dart non sono coperti." : "");
  const quota = Math.round((utili * 100) / totale);
  return quota >= 30
    ? `CONSIGLIATO: il ${quota}% del codice è in C#, Go o PHP. Installalo prima di togliere codice «inutile» o di rinominare cose.`
    : `FACOLTATIVO: solo il ${quota}% del codice è in C#, Go o PHP. Senza, Hustrail funziona lo stesso.`;
}

function comando(azione, g, usa) {
  if (azione === "installa") {
    if (installato()) { console.log("È già installato in " + DIR()); return 0; }
    fs.mkdirSync(DIR(), { recursive: true });
    // nomi e versioni fissi; gli script dei pacchetti non vengono eseguiti
    const argomenti = ["install", "--prefix", DIR(), "--ignore-scripts", "--no-audit", "--no-fund", ...PACCHETTI];
    const r = process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", `"npm ${argomenti.map((a) => `"${a}"`).join(" ")}"`], { stdio: "inherit", windowsVerbatimArguments: true })
      : spawnSync("npm", argomenti, { stdio: "inherit" });
    if (r.status !== 0 || !installato()) { console.log("Installazione non riuscita: serve internet e npm (arriva con Node.js). Hustrail funziona anche senza."); return 1; }
    console.log("Installato in " + DIR() + ". Ricostruisci la mappa con «costruisci».");
    return 0;
  }
  if (azione === "togli") {
    if (!installato()) { console.log("Non è installato."); return 0; }
    fs.rmSync(DIR(), { recursive: true, force: true });
    console.log("Tolto. Ricostruisci la mappa con «costruisci».");
    return 0;
  }
  console.log(`# Lettore tree-sitter: ${installato() ? (usa ? "installato e in uso" : "installato ma spento (impostazioni albero mai)") : "non installato"}

Cos'è: un'aggiunta che fa leggere a Hustrail la GRAMMATICA del codice (capisce cos'è una funzione o una classe) invece di cercare parole.
È indispensabile? No, mai: Hustrail funziona anche senza.
Quando conviene: progetti scritti soprattutto in C#, Go o PHP. Non serve per Kotlin, Java, JavaScript/TypeScript e Python. Non legge Swift né Dart.
Cosa scarica: ${PACCHETTI.join(" e ")} (da npm, licenza MIT, circa 27 MB), in ${DIR()}. Usa internet solo per installarsi.

Per questo progetto → ${consiglio(g)}

Installare: albero <progetto> installa    Togliere: albero <progetto> togli`);
  return 0;
}

if (require.main === module && process.argv[2] === "--leggi") leggiTutti().catch(() => process.exit(1));

module.exports = { comando, simboli, installato, consiglio, DIR, GRAMMATICHE };
