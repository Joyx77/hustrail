#!/usr/bin/env node
// mappa.js — mappa interrogabile di un progetto (file, simboli, dipendenze).
// Solo lettura del codice: scrive unicamente <progetto>/.mappa/grafo.json e grafo.html.
// Nessuna rete, nessun pacchetto esterno.
//
// Comandi:
//   node mappa.js costruisci <progetto> [--profondita N]   crea/aggiorna il grafo e stampa il riepilogo
//   node mappa.js riepilogo  <progetto>                      ristampa il riepilogo dal grafo salvato
//   node mappa.js cerca      <progetto> "<testo>"            trova file e simboli (classi, funzioni…)
//   node mappa.js spiega     <progetto> "<file o simbolo>"   cosa contiene, da chi dipende, chi lo usa
//   node mappa.js chi-usa    <progetto> "<simbolo>"          file e righe che usano un simbolo
//   node mappa.js percorso   <progetto> "<A>" "<B>"          collegamento più breve tra due file/simboli
//   node mappa.js impatto    <progetto> "<file o simbolo>"   cosa può rompersi se lo modifichi
//   node mappa.js zona       <progetto> "<schermata, file o simbolo>" [--passi N]  solo la parte di mappa su cui lavorare: file vicini, test, criticità
//   (--tutto su schermate e controlla: versione completa senza tagli; controlla --json: criticità in JSON;
//    controlla --sarif: .mappa/controlli.sarif per GitHub code scanning e CI)
//   node mappa.js rischio    <progetto> [--base ref] [--json]  cosa può rompersi con le modifiche in corso (git diff): funzioni, schermate, test
//   node mappa.js sottosistemi <progetto>                  gruppi di file molto collegati tra loro (zone logiche del progetto)
//   (impatto, spiega, zona, percorso accettano anche "File.kt:Simbolo" per scegliere tra nomi uguali)
//   node mappa.js skill      <progetto>                      tipi di problema trovati e skill abbinate (.mappa/skill.json); aggiorna la pagina\n//   node mappa.js centrali   <progetto>                      i file più usati dal resto del progetto
//   node mappa.js controlla  <progetto>                      segreti, problemi Android, file senza test, funzioni lunghe, duplicati, codice inutilizzato
//   node mappa.js pagella    <progetto>                      voti a semaforo per area, con confronto con la volta precedente
//   node mappa.js verifica   <progetto>                      controlla le regole d'architettura in .mappa/regole.json (uscita 1 se violate)
//   node mappa.js schermate  <progetto> ["<nome>"]           elenco corto delle schermate; con un nome: codice, ViewModel, regole, dati
//   node mappa.js foto       <progetto> <Schermata> [png]    salva l'immagine di una schermata (dal telefono via adb, o da un file .png)
//   node mappa.js precisa    <progetto>                      analisi precisa con compilatore Kotlin e Android Lint (3–15 minuti, solo progetti Android/Gradle)
//   node mappa.js fotografa  <progetto> [--rifai] [--pacchetto id] [--telefono]  apre l'app sull'emulatore e fotografa da sola le schermate seguendo i collegamenti
//   node mappa.js easy       <progetto> [on|off]                modalità easy per chi non programma (spiegazioni semplici); di base è spenta (stile pro)
//   node mappa.js salva      <progetto> <file…> [--nota "…"] copia di sicurezza dei file prima di modificarli
//   node mappa.js risparmio  <progetto> [file aperti…]      stima dei token non letti, da mettere in fondo al report
//   node mappa.js diario     <progetto> [id ok|fallito|annullato "nota"]  diario dei passi e del loro esito
//   node mappa.js ripristina <progetto> [id|ultima|da:id]    elenca le copie o riporta i file com'erano (da:id = quella e tutte le successive)
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { pulisci, blocchiPerRiga } = require("./lettore.js");
const LING = require("./linguaggi.js");
const TIPO = require("./tipo.js");

const VERSION = 2;
const IGNORE = new Set([
  ".git", "node_modules", "build", "dist", "out", ".gradle", ".idea", ".kotlin", ".mappa",
  "__pycache__", ".venv", "venv", ".next", "target", "bin", "obj", "coverage", "vendor", "Pods", "DerivedData",
  "graphify-out", ".cxx", "intermediates", "generated",
]);
const EXT = {
  ".kt": "kotlin", ".kts": "kotlin", ".java": "java",
  ".ts": "js", ".tsx": "js", ".js": "js", ".jsx": "js", ".mjs": "js",
  ".py": "python",
  ...LING.EXT,
};
const MAX_FILE_BYTES = 1_000_000;

// ---------------------------------------------------------------- argomenti
const RILASCIO = "1.3.1";
if (process.argv.includes("--version")) { console.log("hustrail " + RILASCIO); process.exit(0); }
const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--profondita") flags.depth = parseInt(argv[++i], 10);
  else if (argv[i] === "--json") flags.json = true;
  else if (argv[i] === "--telefono") flags.telefono = true;
  else if (argv[i] === "--tutto") flags.tutto = true;
  else if (argv[i] === "--sarif") flags.sarif = true;
  else if (argv[i] === "--nuovi") flags.nuovi = true;
  else if (argv[i] === "--passi") flags.passi = parseInt(argv[++i], 10);
  else if (argv[i] === "--base") flags.base = argv[++i];
  else if (argv[i] === "--rifai") flags.rifai = true;
  else if (argv[i] === "--pacchetto") flags.pacchetto = argv[++i];
  else if (argv[i] === "--nota") flags.nota = argv[++i];
  else pos.push(argv[i]);
}
const [cmd, projectArg, ...terms] = pos;
const COMMANDS = ["costruisci", "riepilogo", "cerca", "spiega", "chi-usa", "percorso", "impatto", "centrali",
  "controlla", "pagella", "verifica", "schermate", "zona", "foto", "fotografa", "precisa", "easy", "salva", "ripristina", "diario", "risparmio", "rischio", "sottosistemi", "skill", "guida", "lingua", "scatti", "regole", "requisiti", "gancio", "ambiente", "agente", "impostazioni", "albero"];
if (!COMMANDS.includes(cmd) || !projectArg) {
  console.error("Uso: node mappa.js <" + COMMANDS.join("|") + "> <cartella-progetto> [testo…]");
  process.exit(1);
}
const root = path.resolve(projectArg);
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error(`Cartella non trovata: ${root}`);
  process.exit(1);
}
const outDir = path.join(root, ".mappa");
const graphPath = path.join(outDir, "grafo.json");
// impostazioni del progetto: per ora lo stile delle spiegazioni (esperto di base, guidato a richiesta)
const impPath = path.join(outDir, "impostazioni.json");
const leggiImp = () => { try { return JSON.parse(fs.readFileSync(impPath, "utf8")); } catch { return {}; } };
const modoAttuale = () => (leggiImp().easy ? "easy" : "pro");
const linguaAttuale = () => (leggiImp().lingua === "en" ? "en" : "it");
const guidaAttuale = () => (leggiImp().guida === "passo" ? "passo" : "lista");
const rel = (p) => path.relative(root, p).split(path.sep).join("/");
const X = require("./extra.js")({ root, outDir, rel, groupCycles: (g) => groupCycles(g) });
const I = require("./impatto.js")({ root, outDir, simboliDi: (t, l) => simboliDi(t, l), EXT, X, indexes: (g) => indexes(g) });

// Cicli tra gruppi, considerando solo il codice di produzione (i test possono usare tutto).
function groupCycles(g) {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const adj = new Map();
  for (const e of g.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b || a.test || a.group === b.group) continue;
    if (!adj.has(a.group)) adj.set(a.group, new Set());
    adj.get(a.group).add(b.group);
  }
  const plain = new Map([...adj].map(([k, v]) => [k, [...v]]));
  return scc(plain);
}

// ---------------------------------------------------------------- costruzione
function listFiles() {
  const files = [];
  (function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!IGNORE.has(e.name) && !e.name.startsWith(".")) walk(full);
      } else if (EXT[path.extname(e.name)]) files.push(full);
    }
  })(root);
  return files;
}

const SYMBOL_RE = {
  kotlin: /^[ \t]*(?:(?:public|private|internal|protected|abstract|open|sealed|data|enum|annotation|inline|value|inner|override|suspend|operator|infix|tailrec|external|const|lateinit|expect|actual)\s+)*(class|interface|object|fun|typealias|val|var)\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?(`?[A-Za-z_]\w*`?)/gm,
  java: /^[ \t]*(?:(?:public|private|protected|static|final|abstract|sealed|non-sealed)\s+)*(class|interface|enum|record|@interface)\s+([A-Za-z_]\w*)/gm,
  js: /^[ \t]*(?:export\s+(?:default\s+)?)?(?:async\s+)?(function\*?|class|const|let|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm,
  python: /^(def|class|async def)\s+([A-Za-z_]\w*)/gm,
};
const KIND_IT = {
  class: "classe", interface: "interfaccia", object: "object", fun: "funzione", function: "funzione",
  "function*": "funzione", typealias: "alias", val: "costante", var: "variabile", const: "costante",
  let: "variabile", type: "tipo", enum: "enum", record: "record", "@interface": "annotazione",
  def: "funzione", "async def": "funzione",
};

// metodi Java: tipo di ritorno, nome e parentesi, solo nel corpo di una classe
const JAVA_METODO = /^[ \t]*(?:@\w+(?:\([^()\n]{0,80}\))?[ \t]+)*(?:(?:public|private|protected|static|final|abstract|synchronized|native|default|strictfp)[ \t]+)*(?:<[^<>\n]{0,80}>[ \t]+)?([A-Za-z_][\w.]*)(?:<[^\n;=(){}]{0,80}>)?(?:\[\])*[ \t]+([a-z_]\w*)[ \t]*\(/gm;
const NON_TIPO = new Set(["return", "new", "else", "throw", "case", "yield", "await"]);

function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

// Dichiarazioni di un file (classi, funzioni, costanti di primo livello e membri di classe).
// Il lettore toglie commenti e testi tra virgolette: le dichiarazioni finte non contano.
// priv = dichiarata private: chi la usa sta solo nello stesso file.
function simboliDi(text, lang) {
  const clean = pulisci(text, lang);
  const blocchi = blocchiPerRiga(clean, lang);
  if (LING.BASE.has(lang)) return LING.simboli(clean, lang, blocchi, lineOf);
  const symbols = [];
  for (const m of clean.matchAll(SYMBOL_RE[lang])) {
    const name = m[2].replace(/`/g, "");
    const line = lineOf(clean, m.index);
    const ctxRiga = blocchi[line - 1] || "";
    if (ctxRiga.includes("F")) continue;                                   // dichiarazione locale dentro una funzione
    const indent = (m[0].match(/^[ 	]*/) || [""])[0].length;
    // proprietà interne e parametri del costruttore (val nome: Tipo, dentro le parentesi)
    if ((m[1] === "val" || m[1] === "var" || m[1] === "let") && (ctxRiga.length > 0 || indent > 0)) continue;
    if (ctxRiga.length > 2) continue;
    const sym = { name, kind: KIND_IT[m[1]] || m[1], line };
    if (ctxRiga === "") sym.top = 1; // primo livello del file: importabile da altri file
    if (/\bprivate\b/.test(m[0]) || (lang === "python" && name.startsWith("_") && !name.startsWith("__"))) sym.priv = 1;
    symbols.push(sym);
  }
  if (lang === "java") {
    for (const m of clean.matchAll(JAVA_METODO)) {
      if (NON_TIPO.has(m[1])) continue;
      const line = lineOf(clean, m.index);
      const ctxRiga = blocchi[line - 1] || "";
      if (!ctxRiga.endsWith("C") || ctxRiga.includes("F")) continue;
      const sym = { name: m[2], kind: "metodo", line };
      if (/\bprivate\b/.test(m[0])) sym.priv = 1;
      symbols.push(sym);
    }
    symbols.sort((a, b) => a.line - b.line);
  }
  return symbols;
}

function gitHead() {
  try { return execFileSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); }
  catch { return null; }
}

// Scorciatoie degli import di un progetto web ("@/...") lette da tsconfig/jsconfig risalendo dalla cartella del file.
const cacheAlias = new Map();
function aliasDi(dir) {
  if (cacheAlias.has(dir)) return cacheAlias.get(dir);
  let out = null;
  for (const nome of ["tsconfig.json", "tsconfig.app.json", "jsconfig.json"]) {
    try {
      const testo = pulisci(fs.readFileSync(path.join(dir, nome), "utf8"), "js", { stringhe: false });
      const o = JSON.parse(testo.replace(/,(\s*[}\]])/g, "$1")).compilerOptions || {};
      if (!o.paths && !o.baseUrl) continue;
      out = out || { base: null, paths: [] };
      const base = path.resolve(dir, o.baseUrl || ".");
      if (o.baseUrl) out.base = base;
      for (const [k, v] of Object.entries(o.paths || {})) out.paths.push({ chiave: k, mete: [].concat(v).map((x) => path.resolve(base, String(x))) });
    } catch {}
  }
  if (!out && path.resolve(dir) !== path.resolve(root) && path.dirname(dir) !== dir) out = aliasDi(path.dirname(dir));
  cacheAlias.set(dir, out);
  return out;
}
// percorsi su disco che un import non relativo può indicare
function candidatiAlias(dir, spec) {
  const a = aliasDi(dir);
  if (!a) return [];
  const out = [];
  for (const { chiave, mete } of a.paths) {
    const i = chiave.indexOf("*");
    if (i < 0) { if (spec === chiave) out.push(...mete); continue; }
    const prima = chiave.slice(0, i), dopo = chiave.slice(i + 1);
    if (spec.startsWith(prima) && spec.endsWith(dopo)) { const mezzo = spec.slice(prima.length, spec.length - dopo.length); out.push(...mete.map((m) => m.replace("*", mezzo))); }
  }
  if (a.base) out.push(path.resolve(a.base, spec));
  return out;
}

function build(depth) {
  const files = listFiles();
  if (files.length === 0) {
    console.error(`Nessun file di codice riconosciuto in ${root} (kt, kts, java, ts, tsx, js, jsx, mjs, py, swift, dart, cs, go, php).`);
    process.exit(1);
  }
  const nodes = []; // file
  const texts = [];
  const rawTexts = []; // senza commenti ma con le stringhe: servono per i percorsi degli import JS/Python
  // memoria per file: se data e dimensione non sono cambiate non si rilegge; i collegamenti si ricalcolano sempre tutti
  const memPath = path.join(outDir, "cache.json"), nuova = {};
  let memoria = {};
  try { const c = JSON.parse(fs.readFileSync(memPath, "utf8")); if (c.rilascio === RILASCIO) memoria = c.file || {}; } catch {}
  let riusati = 0;
  // lettore opzionale tree-sitter (C#, Go, PHP): solo se installato e non spento
  const A = require("./albero.js");
  const conAlbero = A.installato() && require("./impostazioni.js").leggi(outDir).albero !== "mai";
  if (!!memoria.__albero !== conAlbero) memoria = {};
  delete memoria.__albero;
  const letti = conAlbero ? A.simboli(files.map((f) => ({ id: rel(f), file: f, lang: EXT[path.extname(f)] })).filter((x) => A.GRAMMATICHE[x.lang] && (() => { try { const st = fs.statSync(x.file), v = memoria[x.id]; return st.size <= MAX_FILE_BYTES && !(v && v.m === st.mtimeMs && v.s === st.size); } catch { return false; } })())) : new Map();
  for (const f of files) {
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    if (st.size > MAX_FILE_BYTES) continue;
    const lang = EXT[path.extname(f)];
    const r = rel(f);
    let v = memoria[r];
    if (v && v.m === st.mtimeMs && v.s === st.size) riusati++;
    else {
      const text = fs.readFileSync(f, "utf8");
      v = {
        m: st.mtimeMs, s: st.size,
        k: (lang === "kotlin" || lang === "java") ? ((text.match(/^\s*package\s+([\w.]+)/m) || [])[1] || "") : "",
        y: letti.get(r) || simboliDi(text, lang), n: text.split(/\r?\n/).length,
        t: pulisci(text, lang), w: pulisci(text, lang, { stringhe: false }),
      };
    }
    nuova[r] = v;
    const dirParts = r.split("/").slice(0, -1);
    const group = v.k ? v.k.split(".").slice(0, depth).join(".") : (dirParts.slice(0, depth).join("/") || ".");
    nodes.push({ id: r, lang, pkg: v.k, group, lines: v.n, mtime: st.mtimeMs, symbols: v.y });
    texts.push(v.t);
    rawTexts.push(v.w);
  }
  fs.mkdirSync(outDir, { recursive: true });
  if (riusati !== nodes.length || Object.keys(memoria).length !== nodes.length || letti.size) fs.writeFileSync(memPath, JSON.stringify({ rilascio: RILASCIO, file: conAlbero ? { ...nuova, __albero: 1 } : nuova }));

  // indici per risolvere gli import
  const byFqn = new Map();      // com.x.Classe -> file
  const byPkg = new Map();      // com.x -> [file]
  const byPkgSym = new Map();   // com.x -> Map(Simbolo -> file)
  const byPath = new Map();     // percorso senza estensione -> file
  const byPyMod = new Map();    // a.b.c -> file
  const isTest = (id) => /(^|\/)(test|androidTest|tests|__tests__)\//.test(id) || /(Test|Tests|\.test|\.spec|_test)\.[^.]+$/.test(id);
  nodes.forEach((n) => {
    if (isTest(n.id)) n.test = 1;
    if (n.pkg) {
      if (!byPkg.has(n.pkg)) { byPkg.set(n.pkg, []); byPkgSym.set(n.pkg, new Map()); }
      byPkg.get(n.pkg).push(n.id);
      // il codice non dipende dai test: i simboli dei test non sono bersagli di collegamenti
      if (!isTest(n.id)) for (const s of n.symbols.filter((x) => x.top)) {
        byFqn.set(n.pkg + "." + s.name, n.id);
        if (!byPkgSym.get(n.pkg).has(s.name)) byPkgSym.get(n.pkg).set(s.name, n.id);
      }
    }
    const noExt = n.id.replace(/\.[^.\/]+$/, "");
    byPath.set(noExt, n.id);
    if (noExt.endsWith("/index")) byPath.set(noExt.slice(0, -6), n.id);
    if (n.lang === "python") byPyMod.set(noExt.split("/").join("."), n.id);
  });

  const edgeSet = new Map(); // "a\u0000b" -> motivo
  const addEdge = (a, b, why) => { if (a !== b) { const k = a + "\u0000" + b; if (!edgeSet.has(k)) edgeSet.set(k, why); } };
  const usesSymbol = (text, name) => new RegExp("\\b" + name.replace(/\$/g, "\\$") + "\\b").test(text);

  nodes.forEach((n, i) => {
    const text = texts[i];
    if (n.lang === "kotlin" || n.lang === "java") {
      for (const m of text.matchAll(/^\s*import\s+(?:static\s+)?([\w.]+)(\.\*)?/gm)) {
        const imp = m[1];
        if (m[2]) { // import com.x.*
          const map = byPkgSym.get(imp);
          if (map) for (const [sym, file] of map) if (usesSymbol(text, sym)) addEdge(n.id, file, "import " + imp + ".*");
          continue;
        }
        if (byFqn.has(imp)) { addEdge(n.id, byFqn.get(imp), "import " + imp); continue; }
        const parts = imp.split(".");
        for (let k = parts.length - 1; k > 0; k--) { // import di un membro: com.x.Classe.Companion
          const fq = parts.slice(0, k).join(".");
          if (byFqn.has(fq)) { addEdge(n.id, byFqn.get(fq), "import " + imp); break; }
        }
      }
      // stesso package: in Kotlin/Java non serve l'import
      const same = n.pkg && byPkgSym.get(n.pkg);
      if (same) for (const [sym, file] of same) if (file !== n.id && sym.length > 2 && usesSymbol(text, sym)) addEdge(n.id, file, "stesso package: " + sym);
    } else if (n.lang === "js") {
      const dir = path.dirname(path.join(root, n.id));
      for (const m of rawTexts[i].matchAll(/(?:from\s+|require\(\s*|import\(\s*|import\s+)["']([^"'\n]+)["']/g)) {
        const prove = /^\.{1,2}(\/|$)/.test(m[1]) ? [path.resolve(dir, m[1])] : candidatiAlias(dir, m[1]);
        for (const p of prove) {
          const target = rel(p).replace(/\.[jt]sx?$|\.mjs$/, "");
          if (byPath.has(target)) { addEdge(n.id, byPath.get(target), "import " + m[1]); break; }
        }
      }
    } else if (n.lang === "python") {
      for (const m of rawTexts[i].matchAll(/^\s*(?:from\s+(\.*[\w.]*)\s+import\s+([\w, ]+)|import\s+([\w.]+))/gm)) {
        const mod = (m[1] || m[3] || "").replace(/^\.+/, "");
        for (const [k, file] of byPyMod) {
          if (mod && (k === mod || k.endsWith("." + mod))) { addEdge(n.id, file, "import " + mod); break; }
        }
      }
    }
  });

  LING.collega(nodes, texts, rawTexts, addEdge, (da, spec) => rel(path.resolve(path.dirname(path.join(root, da)), spec)));

  const edges = [...edgeSet].map(([k, why]) => { const [from, to] = k.split("\u0000"); return { from, to, why }; });
  const graph = { version: VERSION, root: path.basename(root), builtAt: new Date().toISOString(), git: gitHead(), depth, nodes, edges, componenti: TIPO.componenti(root, nodes, IGNORE) };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(graphPath, JSON.stringify(graph));
  writeHtml(graph);
  // tutto .mappa/ resta fuori dai commit, tranne le regole d'architettura (che vanno condivise)
  fs.writeFileSync(path.join(outDir, ".gitignore"), "*\n!.gitignore\n!regole.json\n");
  return graph;
}

function memoriaFoto(screens) {
  const dir = path.join(outDir, "immagini"), file = path.join(dir, "indice.json"), vecchie = new Set();
  let indice = {};
  try { indice = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  let cambiato = false;
  for (const s of screens) {
    let m, sha;
    try {
      m = Math.round(fs.statSync(path.join(dir, s.name + ".png")).mtimeMs);
      sha = require("crypto").createHash("sha1").update(fs.readFileSync(path.join(root, s.file))).digest("hex").slice(0, 12);
    } catch { continue; }
    const v = indice[s.name];
    if (!v || v.m !== m) { indice[s.name] = { m, sha }; cambiato = true; } // foto nuova: vale per il codice di adesso
    else if (v.sha !== sha) vecchie.add(s.name);
  }
  if (cambiato) fs.writeFileSync(file, JSON.stringify(indice));
  return { vecchie };
}

// foto automatiche (solo se attivate con «scatti <progetto> auto» e con un emulatore acceso): quelle mancanti o vecchie
function scattiAutomatici(g) {
  if (leggiImp().scatti !== "auto") return;
  try {
    const screens = X.schermateData(g);
    if (!screens.length || !g.nodes.some((n) => n.lang === "kotlin" || n.lang === "java")) return;
    const { vecchie } = memoriaFoto(screens);
    const manca = screens.some((s) => vecchie.has(s.name) || !fs.existsSync(path.join(outDir, "immagini", s.name + ".png")));
    if (!manca) return;
    require("./esplora.js")({ root, outDir, screens, nav: X.navData(g, screens), opts: { vecchie: [...vecchie] } });
    writeHtml(g);
  } catch (e) { console.log("Foto automatiche non riuscite: " + String(e.message).split("\n")[0]); }
}

// stima dei token non letti: tutto il codice del progetto contro i soli file aperti (4 caratteri ≈ 1 token).
// Senza elenco si usano i file salvati prima delle modifiche. È il confronto più favorevole: lo dice la frase.
function risparmio(g, aperti) {
  const peso = (id) => { try { return fs.statSync(path.join(root, id)).size; } catch { return 0; } };
  const ids = new Set(g.nodes.map((n) => n.id));
  let nomi = aperti.map((f) => rel(path.resolve(root, f)));
  if (!nomi.length) {
    const bk = path.join(outDir, "backup");
    try { nomi = fs.readdirSync(bk).flatMap((d) => JSON.parse(fs.readFileSync(path.join(bk, d, "_manifest.json"), "utf8")).file.map((f) => f.file)); } catch {}
  }
  const letti = [...new Set(nomi)].filter((f) => ids.has(f));
  if (!letti.length) return console.log("Nessuna stima: indica i file del progetto che hai aperto (risparmio <progetto> file1 file2 …).");
  const token = Math.round((g.nodes.reduce((a, n) => a + peso(n.id), 0) - letti.reduce((a, f) => a + peso(f), 0)) / 4);
  // sotto questa cifra non c'è niente di cui vantarsi
  if (token < 2000) return console.log("Nessuna stima: hai aperto quasi tutto il progetto.");
  const tondo = Number(token.toPrecision(2)).toLocaleString("it-IT");
  console.log(`💡 Stima: circa ${tondo} token in meno rispetto a leggere tutto il codice (aperti ${letti.length} file su ${g.nodes.length}).`);
}

function writeHtml(graph) {
  let screens = [];
  try { screens = X.schermateData(graph); } catch {}
  // le immagini vengono incorporate nella pagina, così funziona anche aperta da sola o spostata
  // memoria delle foto: di ognuna si ricorda il codice della schermata com'era; se poi cambia, la foto è segnata «vecchia»
  const ricordate = memoriaFoto(screens);
  let stringhe = null;
  for (const s of screens) {
    const img = path.join(outDir, "immagini", s.name + ".png");
    try { if (fs.statSync(img).size < 5_000_000) { s.img = "data:image/png;base64," + fs.readFileSync(img).toString("base64"); if (ricordate.vecchie.has(s.name)) s.vecchia = 1; } } catch {}
    if (!s.img) {
      const B = require("./bozze.js");
      stringhe = stringhe || B.stringheAndroid(root, IGNORE);
      const d = B.bozza(root, s, stringhe, linguaAttuale());
      if (d) { s.img = d; s.bozza = 1; }
    }
  }
  // criticità evidenziate nella pagina (i controlli leggono il codice, non lo cambiano)
  let crit = { file: [], architettura: [] };
  try { crit = X.criticita(graph, X.controlla(graph)); } catch {}
  fs.writeFileSync(path.join(outDir, "grafo.html"), renderHtml(graph, screens, crit));
}

// ---------------------------------------------------------------- caricamento e indici
function load() {
  if (!fs.existsSync(graphPath)) {
    console.error(`Grafo non trovato. Prima esegui: node mappa.js costruisci "${projectArg}"`);
    process.exit(1);
  }
  const g = JSON.parse(fs.readFileSync(graphPath, "utf8"));
  // avviso se dei file sono cambiati dopo la costruzione
  const built = Date.parse(g.builtAt);
  const changed = [];
  for (const n of g.nodes) {
    try { if (fs.statSync(path.join(root, n.id)).mtimeMs > built) changed.push(n.id); } catch { changed.push(n.id + " (eliminato)"); }
  }
  if (changed.length && cmd !== "rischio") console.error(`⚠ ${changed.length} file cambiati dopo la costruzione del grafo (${g.builtAt.slice(0, 16)}): rilancia "costruisci" per aggiornarlo.\n`);
  return g;
}

function indexes(g) {
  const out = new Map(), inn = new Map(), node = new Map();
  for (const n of g.nodes) { node.set(n.id, n); out.set(n.id, []); inn.set(n.id, []); }
  for (const e of g.edges) { out.get(e.from)?.push(e); inn.get(e.to)?.push(e); }
  return { out, inn, node };
}

// Risolve un testo in uno o più file: percorso, nome file o nome di simbolo.
function resolveTerm(g, term) {
  // "File.kt:Simbolo" o "File.kt#Simbolo": il simbolo dentro quel file
  const fs2 = term.match(/^(.+?)[#:]([A-Za-z_$][\w$]*)$/);
  if (fs2) {
    const files = resolveTerm(g, fs2[1]).map((x) => x.file);
    const hit = [];
    for (const n of g.nodes) if (files.includes(n.id)) for (const s of n.symbols) if (s.name === fs2[2]) { hit.push({ file: n.id, symbol: s }); break; }
    if (hit.length) return hit;
  }
  const t = term.toLowerCase();
  const exactFile = g.nodes.filter((n) => n.id.toLowerCase() === t || n.id.toLowerCase().endsWith("/" + t));
  if (exactFile.length) return exactFile.map((n) => ({ file: n.id }));
  const base = g.nodes.filter((n) => path.basename(n.id).replace(/\.[^.]+$/, "").toLowerCase() === t);
  const sym = [];
  for (const n of g.nodes) for (const s of n.symbols) if (s.name.toLowerCase() === t) sym.push({ file: n.id, symbol: s });
  const all = [...base.map((n) => ({ file: n.id })), ...sym];
  const seen = new Set();
  return all.filter((x) => (seen.has(x.file) ? false : seen.add(x.file)));
}

function pickOne(g, term) {
  const r = resolveTerm(g, term);
  if (r.length === 0) {
    console.log(`Nessun file o simbolo chiamato "${term}". Prova: node mappa.js cerca "${projectArg}" "${term}"`);
    process.exit(0);
  }
  if (r.length > 1) {
    // se uno solo non è un test, è quasi sempre quello giusto
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const prod = r.filter((x) => !byId.get(x.file)?.test);
    if (prod.length === 1) { console.log(`("${term}": uso ${prod[0].file}; ignorati ${r.length - 1} file di test)`); return prod[0]; }
    // altrimenti non indovino: elenco i candidati e chiedo di scegliere
    console.log(`"${term}" è ambiguo: corrisponde a ${r.length} elementi. Rilancia con uno di questi:`);
    r.slice(0, 15).forEach((x) => { const b = x.file.split("/").pop(); console.log(`  - "${b}${x.symbol ? ":" + x.symbol.name : ""}"   ${x.file}${x.symbol ? `:${x.symbol.line} (${x.symbol.kind})` : ""}`); });
    process.exit(3);
  }
  return r[0];
}

// ---------------------------------------------------------------- comandi
function summary(g) {
  const { out, inn } = indexes(g);
  const groups = new Map();
  for (const n of g.nodes) {
    const s = groups.get(n.group) || { files: 0, lines: 0 };
    s.files++; s.lines += n.lines; groups.set(n.group, s);
  }
  // dipendenze tra gruppi: solo codice di produzione (i test possono legittimamente usare tutto)
  const gEdges = new Map();
  const nodeById = new Map(g.nodes.map((n) => [n.id, n]));
  for (const e of g.edges) {
    if (nodeById.get(e.from).test) continue;
    const a = nodeById.get(e.from).group, b = nodeById.get(e.to).group;
    if (a !== b) gEdges.set(a + " -> " + b, (gEdges.get(a + " -> " + b) || 0) + 1);
  }
  const gin = new Map(), gout = new Map(), adj = new Map();
  for (const k of gEdges.keys()) {
    const [a, b] = k.split(" -> ");
    gout.set(a, (gout.get(a) || 0) + 1); gin.set(b, (gin.get(b) || 0) + 1);
    if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b);
  }
  const cycles = scc(adj);
  const byLang = {};
  for (const n of g.nodes) { byLang[n.lang] = byLang[n.lang] || { f: 0, l: 0 }; byLang[n.lang].f++; byLang[n.lang].l += n.lines; }
  const L = [];
  L.push(`# Mappa: ${g.root}  (costruita ${g.builtAt.slice(0, 16).replace("T", " ")}${g.git ? ", commit " + g.git : ""})`);
  L.push(`File: ${g.nodes.length} | ${Object.entries(byLang).map(([l, s]) => `${l} ${s.f} file/${s.l} righe`).join(" | ")} | simboli: ${g.nodes.reduce((a, n) => a + n.symbols.length, 0)} | collegamenti tra file: ${g.edges.length}`);
  if ((g.componenti || []).length) L.push(`Che cos'è: ${TIPO.descrivi(g.componenti)}.`);
  L.push(`Gruppi = primi ${g.depth} livelli di package/cartella.\n`);
  L.push("## Gruppi (righe, file, gruppi da cui dipende / che dipendono da lui)");
  [...groups].sort((a, b) => b[1].lines - a[1].lines).slice(0, 40)
    .forEach(([k, s]) => L.push(`- ${k}: ${s.lines} righe, ${s.files} file, usa ${gout.get(k) || 0}, usato da ${gin.get(k) || 0}`));
  L.push("\n## Cicli tra gruppi");
  L.push(cycles.length ? cycles.map((c) => "- " + c.join(" ↔ ")).join("\n") : "- nessuno");
  L.push("\n## File centrali (usati da più file)");
  [...g.nodes].sort((a, b) => inn.get(b.id).length - inn.get(a.id).length).slice(0, 10)
    .forEach((n) => L.push(`- ${n.id}: usato da ${inn.get(n.id).length}, usa ${out.get(n.id).length}`));
  L.push("\n## File più lunghi");
  [...g.nodes].sort((a, b) => b.lines - a.lines).slice(0, 10).forEach((n) => L.push(`- ${n.id}: ${n.lines} righe`));
  L.push("\n## File isolati (nessun collegamento: codice morto o punti d'ingresso)");
  const iso = g.nodes.filter((n) => !inn.get(n.id).length && !out.get(n.id).length);
  L.push(iso.length ? iso.slice(0, 15).map((n) => "- " + n.id).join("\n") + (iso.length > 15 ? `\n- … altri ${iso.length - 15}` : "") : "- nessuno");
  L.push("\n## Diagramma dei gruppi (Mermaid)");
  const id = (x) => "n_" + x.replace(/[^A-Za-z0-9]/g, "_");
  const short = (x) => x.split(/[./]/).slice(-2).join(".");
  const top = [...gEdges].sort((a, b) => b[1] - a[1]).slice(0, 50);
  L.push("```mermaid\ngraph LR");
  new Set(top.flatMap(([k]) => k.split(" -> "))).forEach((x) => L.push(`  ${id(x)}["${short(x)}"]`));
  top.forEach(([k, c]) => { const [a, b] = k.split(" -> "); L.push(`  ${id(a)} -->|${c}| ${id(b)}`); });
  L.push("```");
  L.push(`\nMappa interattiva: ${rel(path.join(outDir, "grafo.html"))}`);
  console.log(L.join("\n"));
}

function scc(adj) {
  let idx = 0; const st = [], on = new Set(), ix = new Map(), low = new Map(), res = [];
  const strong = (v) => {
    ix.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
    for (const w of adj.get(v) || []) {
      if (!ix.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), ix.get(w)));
    }
    if (low.get(v) === ix.get(v)) {
      const c = []; let w;
      do { w = st.pop(); on.delete(w); c.push(w); } while (w !== v);
      if (c.length > 1) res.push(c);
    }
  };
  for (const v of adj.keys()) if (!ix.has(v)) strong(v);
  return res;
}

function cerca(g, term) {
  const t = term.toLowerCase();
  const res = [];
  for (const n of g.nodes) {
    if (n.id.toLowerCase().includes(t)) res.push(`file    ${n.id} (${n.lines} righe)`);
    for (const s of n.symbols) if (s.name.toLowerCase().includes(t)) res.push(`${s.kind.padEnd(12)}${s.name}  →  ${n.id}:${s.line}`);
  }
  console.log(res.length ? `${res.length} risultati per "${term}":\n` + res.slice(0, 60).join("\n") + (res.length > 60 ? `\n… altri ${res.length - 60}` : "") : `Nessun risultato per "${term}".`);
}

function spiega(g, term) {
  const { out, inn, node } = indexes(g);
  const hit = pickOne(g, term);
  const n = node.get(hit.file);
  const L = [];
  L.push(`# ${n.id}`);
  if (hit.symbol) L.push(`Contiene ${hit.symbol.kind} ${hit.symbol.name} (riga ${hit.symbol.line}).`);
  L.push(`Linguaggio ${n.lang}, ${n.lines} righe, gruppo ${n.group}${n.pkg ? ", package " + n.pkg : ""}.`);
  L.push(`\n## Cosa dichiara (${n.symbols.length})`);
  n.symbols.slice(0, 40).forEach((s) => L.push(`- ${s.kind} ${s.name} (riga ${s.line})`));
  if (n.symbols.length > 40) L.push(`- … altri ${n.symbols.length - 40}`);
  L.push(`\n## Usa (${out.get(n.id).length} file)`);
  out.get(n.id).forEach((e) => L.push(`- ${e.to}  [${e.why}]`));
  L.push(`\n## È usato da (${inn.get(n.id).length} file)`);
  inn.get(n.id).forEach((e) => L.push(`- ${e.from}  [${e.why}]`));
  console.log(L.join("\n"));
}

function chiUsa(g, term) {
  const re = new RegExp("\\b" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b");
  const res = [];
  for (const n of g.nodes) {
    let text;
    try { text = fs.readFileSync(path.join(root, n.id), "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    lines.forEach((l, i) => { if (re.test(l)) res.push(`${n.id}:${i + 1}  ${l.trim().slice(0, 120)}`); });
  }
  console.log(res.length ? `${res.length} righe usano "${term}":\n` + res.slice(0, 80).join("\n") + (res.length > 80 ? `\n… altre ${res.length - 80}` : "")
    : `Nessun uso di "${term}" come nome nel codice.` + (resolveTerm(g, term).length ? ` È il nome di un file: per vedere chi usa quel file prova "spiega" o "impatto".` : ""));
}

function percorso(g, a, b) {
  const { out, inn } = indexes(g);
  const A = pickOne(g, a).file, B = pickOne(g, b).file;
  // BFS non orientata, ricordando la direzione di ogni passo
  const prev = new Map([[A, null]]);
  const q = [A];
  while (q.length) {
    const v = q.shift();
    if (v === B) break;
    for (const e of out.get(v)) if (!prev.has(e.to)) { prev.set(e.to, { from: v, dir: "usa" }); q.push(e.to); }
    for (const e of inn.get(v)) if (!prev.has(e.from)) { prev.set(e.from, { from: v, dir: "è usato da" }); q.push(e.from); }
  }
  if (!prev.has(B)) { console.log(`Nessun collegamento tra ${A} e ${B}.`); return; }
  const steps = [];
  for (let v = B; prev.get(v); v = prev.get(v).from) steps.unshift({ v, ...prev.get(v) });
  console.log(`Percorso (${steps.length} passi):\n${A}`);
  steps.forEach((s) => console.log(`  ${s.dir} → ${s.v}`));
}

function impatto(g, term) {
  const hit = pickOne(g, term);
  if (hit.symbol) return I.impattoSimbolo(g, hit.file, hit.symbol, flags.passi || 2);
  const { inn } = indexes(g);
  const start = hit.file;
  const dist = new Map([[start, 0]]);
  const q = [start];
  while (q.length) {
    const v = q.shift();
    for (const e of inn.get(v)) if (!dist.has(e.from)) { dist.set(e.from, dist.get(v) + 1); q.push(e.from); }
  }
  dist.delete(start);
  const direct = [...dist].filter(([, d]) => d === 1).map(([f]) => f);
  const indirect = [...dist].filter(([, d]) => d > 1).sort((a, b) => a[1] - b[1]);
  console.log(`Modificare ${start} può toccare ${dist.size} file.\n\n## Direttamente (${direct.length})`);
  direct.forEach((f) => console.log("- " + f));
  console.log(`\n## Indirettamente (${indirect.length})`);
  indirect.slice(0, 40).forEach(([f, d]) => console.log(`- ${f} (a ${d} passi)`));
  const tests = [...dist.keys()].filter((f) => /test/i.test(f));
  console.log(`\n## Test che lo coprono (${tests.length})`);
  console.log(tests.length ? tests.map((f) => "- " + f).join("\n") : "- nessuno trovato: modifica con cautela");
}

// Zona di lavoro: il file scelto, ciò che usa e chi lo usa (fino a N passi), i test e le criticità.
// Serve a far lavorare Claude solo su questa parte, leggendo pochi file.
function zona(g, term, passi = 1) {
  const { out, inn } = indexes(g);
  const start = pickOne(g, term);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const walk = (adj, key) => { const d = new Map([[start.file, 0]]); const q = [start.file];
    while (q.length) { const v = q.shift(); if (d.get(v) >= passi) continue; for (const e of adj.get(v) || []) if (!d.has(e[key])) { d.set(e[key], d.get(v) + 1); q.push(e[key]); } }
    d.delete(start.file); return d; };
  const usa = walk(out, "to"), usatoDa = walk(inn, "from");
  let crit = [];
  let abb = {};
  try { const r = JSON.parse(fs.readFileSync(path.join(outDir, "controlli.json"), "utf8")); const x = X.criticita(g, r); crit = x.file; abb = x.skillMap; } catch {}
  const critOf = (f) => crit.filter((c) => c.file === f);
  const line = (f) => { const n = byId.get(f); if (!n) return "- " + f; const c = critOf(f);
    const syms = n.symbols.filter((x) => x.top).slice(0, 4).map((x) => x.name).join(", ");
    return `- ${f} (${n.lines} righe${syms ? "; " + syms : ""})${c.length ? ` ⚠ ${c.length}` : ""}`; };
  const prod = (m) => [...m.keys()].filter((f) => !byId.get(f)?.test);
  const tests = [...new Set([...usatoDa.keys(), ...usa.keys()])].filter((f) => byId.get(f)?.test);
  const L = [`# Zona di lavoro: ${start.file}${start.symbol ? ` (${start.symbol.kind} ${start.symbol.name}, riga ${start.symbol.line})` : ""}`,
    `Raggio: ${passi} passo/i. Lavora e leggi solo questi file; gli altri restano fuori.`, "", "## Centro", line(start.file)];
  for (const c of critOf(start.file).slice(0, 5)) L.push(`  ⚠ [${c.gravita}] ${c.riga ? "riga " + c.riga + ": " : ""}${c.cosa}${c.skill ? " → skill " + c.skill : abb[c.regola] ? " · skill suggerita, solo se l'utente la chiede: " + abb[c.regola] : ""}`);
  L.push(`
## Usa (${prod(usa).length}): ciò da cui dipende`, ...prod(usa).slice(0, 25).map(line));
  L.push(`
## È usato da (${prod(usatoDa).length}): può rompersi se cambi il centro`, ...prod(usatoDa).slice(0, 25).map(line));
  L.push(`
## Test (${tests.length})`, ...(tests.length ? tests.slice(0, 10).map((f) => "- " + f) : ["- nessuno: prima di cambiare, proponi un test"]));
  console.log(L.join(String.fromCharCode(10)));
}

// Tipi di problema presenti nel progetto, con la skill già abbinata: Claude usa questo elenco
// per scegliere tra le skill che conosce e scrive la scelta in .mappa/skill.json.
function elencoSkill(g) {
  const crit = X.criticita(g, X.controlla(g));
  const tipi = new Map();
  for (const c of [...crit.file, ...crit.architettura]) {
    if (!c.regola) continue;
    const t = tipi.get(c.regola) || { n: 0, area: c.area, es: c.tecnico || "", fissa: c.skill };
    t.n++; t.fissa = t.fissa || c.skill; tipi.set(c.regola, t);
  }
  const L = [`# Tipi di problema (${tipi.size}): regola | area | quanti | skill | esempio`];
  for (const [r, t] of [...tipi].sort((a, b) => b[1].n - a[1].n)) {
    const sk = t.fissa ? t.fissa + " (fissa)" : crit.skillMap[r] ? crit.skillMap[r] + " (abbinata)" : "-";
    L.push(`${r} | ${t.area} | ${t.n} | ${sk} | ${t.es.replace(/[\w./-]+\/[\w./-]+(:\d+)?/g, "…").slice(0, 70)}`);
  }
  L.push("", 'Per abbinare: scrivi .mappa/skill.json come {"creato":"AAAA-MM-GG","regole":{"<regola>":"<nome esatto della skill>"}} e rilancia "skill".');
  console.log(L.join(String.fromCharCode(10)));
}

function centrali(g) {
  const { out, inn } = indexes(g);
  console.log("File più usati dal resto del progetto (una modifica qui tocca molto):\n");
  [...g.nodes].sort((a, b) => inn.get(b.id).length - inn.get(a.id).length).slice(0, 20)
    .forEach((n) => console.log(`- ${n.id}: usato da ${inn.get(n.id).length}, usa ${out.get(n.id).length}, ${n.lines} righe`));
}

// ---------------------------------------------------------------- HTML interattivo (autonomo, senza internet)
// Il modello della pagina sta in pagina.html: tre viste (Percorsi animati, Schermate, Vista esperti).
// Compressione senza perdite dei testi delle criticità: i pezzi di frase ripetuti finiscono in una
// tabella (T) e ogni testo diventa una lista di numeri e pezzi unici; il file della voce diventa \u0001.
// La pagina ricompone il testo identico (vedi "up" in pagina.html).
function comprimiCrit(crit) {
  const CAMPI = ["chiedi", "cosa", "consiglio", "tecnico"];
  const F = [], fi = new Map();
  const pezzi = (c, k) => {
    let s = c[k];
    if (c.file) s = s.split(c.file).join("\u0001");
    return s.match(/[^.:]*[.:]\s*|[^.:]+$/g) || [s];
  };
  const conta = new Map();
  for (const c of crit.file) for (const k of CAMPI) if (typeof c[k] === "string")
    for (const p of pezzi(c, k)) conta.set(p, (conta.get(p) || 0) + 1);
  const T = [], ti = new Map();
  const file = crit.file.map((c) => {
    const o = { ...c };
    for (const k of CAMPI) if (typeof c[k] === "string") {
      const out = [];
      for (const p of pezzi(c, k)) {
        if (p.length >= 12 && conta.get(p) > 1) {
          if (!ti.has(p)) { ti.set(p, T.length); T.push(p); }
          out.push(ti.get(p));
        } else if (typeof out[out.length - 1] === "string") out[out.length - 1] += p;
        else out.push(p);
      }
      o[k] = out.length === 1 && typeof out[0] === "string" ? out[0] : out;
    }
    if (c.file) { if (!fi.has(c.file)) { fi.set(c.file, F.length); F.push(c.file); } o.file = fi.get(c.file); }
    return o;
  });
  return { ...crit, file, T, F };
}

function renderHtml(g, screens = [], crit = { file: [], architettura: [] }) {
  let nav = { start: null, edges: [], routed: [] };
  try { nav = X.navData(g, screens); } catch {}
  const data = {
    // la richiesta pro si ricostruisce nella pagina: non serve salvarla due volte
    root: g.root, builtAt: g.builtAt, nav, modo: modoAttuale(), guida: guidaAttuale(), tipo: TIPO.descrivi(g.componenti, linguaAttuale()),
    crit: { ...crit, file: crit.file.map(({ chiediPro, ...c }) => c) },
    nodes: g.nodes.map((n) => ({ id: n.id, group: n.group, lines: n.lines, symbols: n.symbols.map((s) => s.kind + " " + s.name) })),
    edges: [],
    screens,
  };
  data.crit = comprimiCrit(data.crit);
  // sottosistemi: per ogni file l'indice del suo gruppo (-1 = isolato), per colorare la vista esperti
  try { const S = I.comunita(g), di = new Map(); S.forEach((s, i) => s.files.forEach((f) => di.set(f, i))); data.sub = { nomi: S.map((s) => s.nome), di: g.nodes.map((n) => (di.has(n.id) ? di.get(n.id) : -1)) }; } catch {}
  // collegamenti come coppie di numeri (posizione del file in nodes): la pagina pesa molto meno
  const idx = new Map(g.nodes.map((n, i) => [n.id, i]));
  const visti = new Set();
  for (const e of g.edges) {
    const a = idx.get(e.from), b = idx.get(e.to);
    if (a === undefined || b === undefined || visti.has(a + "," + b)) continue;
    visti.add(a + "," + b); data.edges.push(a, b);
  }
  const title = path.basename(g.root).replace(/[<>&"]/g, "");
  let tpl = fs.readFileSync(path.join(__dirname, "pagina.html"), "utf8");
  const en = linguaAttuale() === "en";
  if (en) for (const [it, eng] of require("./pagina_en.js")) tpl = tpl.split(it).join(eng);
  return tpl.split("__TITLE__").join(title)
    .replace("__DATE__", new Date(g.builtAt).toLocaleString(en ? "en-GB" : "it-IT"))
    .replace("__DATA__", () => JSON.stringify(data).replace(/</g, "\\u003c"));
}

// ---------------------------------------------------------------- esecuzione
if (cmd === "lingua") {
  const nuovo = terms[0];
  if (nuovo && !["it", "en"].includes(nuovo)) { console.log("Usa: lingua it | lingua en (per le altre lingue scegli en: Claude traduce in chat)"); process.exit(1); }
  if (nuovo) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(impPath, JSON.stringify({ ...leggiImp(), lingua: nuovo }, null, 1)); }
  console.log("Lingua della pagina e delle criticità: " + (linguaAttuale() === "en" ? "inglese" : "italiano") + ".");
  if (nuovo && fs.existsSync(graphPath)) { writeHtml(JSON.parse(fs.readFileSync(graphPath, "utf8"))); console.log("Pagina aggiornata."); }
} else if (cmd === "scatti") {
  const nuovo = terms[0];
  if (nuovo && !["auto", "mano"].includes(nuovo)) { console.log("Usa: scatti auto | scatti mano"); process.exit(1); }
  if (nuovo) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(impPath, JSON.stringify({ ...leggiImp(), scatti: nuovo }, null, 1)); }
  console.log(leggiImp().scatti === "auto" ? "Foto automatiche attive: quando ricostruisco la mappa e c'è un emulatore acceso, fotografo le schermate nuove o cambiate (tocco solo pulsanti non pericolosi)." : "Foto solo a richiesta (fotografa, foto).");
} else if (cmd === "impostazioni" || cmd === "agente") {
  process.exitCode = require("./impostazioni.js").impostazioni(outDir, terms[0], terms[1]);
} else if (cmd === "albero") {
  let g = null;
  try { g = JSON.parse(fs.readFileSync(graphPath, "utf8")); } catch {}
  process.exitCode = require("./albero.js").comando(terms[0], g, require("./impostazioni.js").leggi(outDir).albero !== "mai");
} else if (cmd === "gancio") {
  process.exitCode = require("./squadra.js").gancio(root, __filename, terms[0]);
} else if (cmd === "guida") {
  const nuovo = terms[0];
  if (nuovo && !["passo", "lista"].includes(nuovo)) { console.log("Usa: guida passo | guida lista"); process.exit(1); }
  if (nuovo) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(impPath, JSON.stringify({ ...leggiImp(), guida: nuovo }, null, 1)); }
  console.log(guidaAttuale() === "passo" ? "Guida: un passo alla volta. La pagina mostra un problema per volta, e Claude ne propone uno solo." : "Guida: elenco completo di tutto quello che c'è da sistemare.");
  if (nuovo && fs.existsSync(graphPath)) { writeHtml(JSON.parse(fs.readFileSync(graphPath, "utf8"))); console.log("Pagina aggiornata."); }
} else if (cmd === "easy") {
  const nuovo = terms[0];
  if (nuovo && !["on", "off"].includes(nuovo)) { console.log("Usa: easy on | easy off"); process.exit(1); }
  if (nuovo) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(impPath, JSON.stringify({ ...leggiImp(), easy: nuovo === "on" }, null, 1)); }
  console.log(modoAttuale() === "easy"
    ? "Modalità easy: ON. Spiegazioni semplici, schermate e percorsi in primo piano, richieste con tutti i passi di sicurezza."
    : "Modalità easy: OFF (stile pro). Testi tecnici con codici regola (MP-…, LINT-…, KOTLIN-WARNING), richieste asciutte, vista esperti in primo piano.");
  if (nuovo && fs.existsSync(graphPath)) { writeHtml(JSON.parse(fs.readFileSync(graphPath, "utf8"))); console.log("Pagina aggiornata."); }
} else if (cmd === "costruisci") {
  let depth = flags.depth;
  if (!depth && fs.existsSync(graphPath)) { try { depth = JSON.parse(fs.readFileSync(graphPath, "utf8")).depth; } catch {} }
  const g = build(depth || 4);
  if (flags.json) console.log(JSON.stringify(g)); else { summary(g); scattiAutomatici(g); }
} else if (["salva", "ripristina", "diario"].includes(cmd)) {
  fs.mkdirSync(outDir, { recursive: true });
  const ignora = path.join(outDir, ".gitignore");
  if (!fs.existsSync(ignora)) fs.writeFileSync(ignora, "*\n!.gitignore\n!regole.json\n");
  if (cmd === "salva") process.exitCode = X.salva(terms, flags.nota);
  else if (cmd === "ripristina") process.exitCode = X.ripristina(terms[0]);
  else process.exitCode = X.diario(terms[0], terms[1], terms.slice(2).join(" "));
} else {
  // «solo problemi nuovi» deve vedere anche i file appena aggiunti: la mappa si aggiorna da sola
  const g = cmd === "controlla" && flags.nuovi ? build((() => { try { return JSON.parse(fs.readFileSync(graphPath, "utf8")).depth; } catch { return 4; } })()) : load();
  if (cmd === "riepilogo") summary(g);
  else if (cmd === "cerca") cerca(g, terms.join(" "));
  else if (cmd === "spiega") spiega(g, terms.join(" "));
  else if (cmd === "chi-usa") chiUsa(g, terms.join(" "));
  else if (cmd === "percorso") percorso(g, terms[0], terms[1]);
  else if (cmd === "impatto") impatto(g, terms.join(" "));
  else if (cmd === "risparmio") risparmio(g, terms);
  else if (cmd === "centrali") centrali(g);
  else if (cmd === "skill") { elencoSkill(g); writeHtml(g); }
  else if (cmd === "rischio") { const R = I.rischio(g, { base: flags.base, passi: flags.passi }); if (flags.json) console.log(JSON.stringify(R)); else I.stampaRischio(R); process.exitCode = R.livello === "alto" ? 2 : 0; }
  else if (cmd === "sottosistemi") I.stampaSottosistemi(g);
  else if (cmd === "controlla") {
    const r = X.controlla(g);
    if (flags.nuovi) {
      let crit;
      try { crit = require("./nuovi.js").soloNuovi(X.criticita(g, r), root, flags.base || "HEAD", __filename); }
      catch (e) { console.error("Non posso confrontare: serve git e un commit di partenza valido (" + String(e.stderr || e.message).trim().split("\n")[0] + ")"); process.exit(2); }
      const voci = [...crit.file, ...crit.architettura];
      if (flags.json) console.log(JSON.stringify(crit));
      else if (flags.sarif) { fs.writeFileSync(path.join(outDir, "controlli.sarif"), JSON.stringify(X.sarif(crit), null, 1)); console.log("SARIF dei soli problemi nuovi scritto in .mappa/controlli.sarif"); }
      else console.log(voci.length ? `# Problemi nuovi rispetto a ${flags.base || "HEAD"}: ${voci.length}\n` + voci.map((c) => `- [${c.gravita}] ${c.regola} ${c.file || ""}${c.riga ? ":" + c.riga : ""} — ${c.tecnico}`).join("\n") : "✅ Nessun problema nuovo.");
      if (voci.some((c) => c.gravita !== "bassa")) process.exitCode = 1;
    }
    else if (flags.json) console.log(JSON.stringify(X.criticita(g, r)));
    else if (flags.sarif) { const f = path.join(outDir, "controlli.sarif"); fs.writeFileSync(f, JSON.stringify(X.sarif(X.criticita(g, r)), null, 1)); console.log(`SARIF 2.1.0 scritto in ${rel(f)} (per GitHub code scanning o altri strumenti di CI).`); }
    else X.stampaControlli(r, flags.tutto);
  }
  else if (cmd === "pagella") X.pagella(g);
  else if (cmd === "verifica") process.exitCode = X.verifica(g);
  else if (cmd === "ambiente") process.exitCode = require("./ambiente.js").ambiente(g, root);
  else if (cmd === "regole") process.exitCode = require("./squadra.js").usaModello(g, outDir, terms[0]);
  else if (cmd === "requisiti") process.exitCode = require("./squadra.js").requisiti(g, root, terms[0]);
  else if (cmd === "schermate") X.schermate(g, terms.join(" "), flags.tutto);
  else if (cmd === "zona") zona(g, terms.join(" "), flags.passi || 1);
  else if (cmd === "foto") { process.exitCode = X.foto(terms[0], terms[1]); writeHtml(g); }
  else if (cmd === "precisa") require("./precisa.js")({ root, outDir }).then((c) => { process.exitCode = c; writeHtml(g); });
  else if (cmd === "fotografa") {
    const screens = X.schermateData(g);
    const r = require("./esplora.js")({ root, outDir, screens, nav: X.navData(g, screens), opts: { telefono: flags.telefono, pacchetto: flags.pacchetto, rifai: flags.rifai } });
    writeHtml(g);
    if (!r.ok) process.exitCode = 2;
  }
}
