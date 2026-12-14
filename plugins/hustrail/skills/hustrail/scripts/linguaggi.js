// linguaggi.js — Swift, Dart, C#, Go e PHP: mappa di base (file, classi, funzioni, chi usa chi).
// Per questi linguaggi non si propone mai di cancellare codice: framework e riflessione lo richiamano in modi non visibili.
"use strict";

const EXT = { ".swift": "swift", ".dart": "dart", ".cs": "csharp", ".go": "go", ".php": "php" };
const BASE = new Set(Object.values(EXT));

const TIPI = {
  swift: /^[ \t]*(?:(?:public|private|fileprivate|internal|open|final|indirect|@\w+)\s+)*(class|struct|enum|protocol|extension|actor|typealias)\s+([A-Za-z_]\w*)/gm,
  dart: /^[ \t]*(?:(?:abstract|sealed|base|final|interface)\s+)*(class|mixin|enum|extension|typedef)\s+([A-Za-z_]\w*)/gm,
  csharp: /^[ \t]*(?:(?:public|private|protected|internal|static|abstract|sealed|partial|readonly|ref)\s+)*(class|interface|struct|record|enum)\s+([A-Za-z_]\w*)/gm,
  go: /^(type)\s+([A-Za-z_]\w*)/gm,
  php: /^[ \t]*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_]\w*)/gm,
};
const FUNZIONI = {
  swift: /^[ \t]*(?:(?:public|private|fileprivate|internal|open|final|static|class|override|mutating|@\w+)\s+)*(func)\s+([A-Za-z_]\w*)/gm,
  // tipo di ritorno + nome + parentesi
  dart: /^[ \t]*(?:(?:static|external)\s+)?([A-Za-z_][\w.]*)(?:<[^\n;=(){}]{0,80}>)?\??[ \t]+([a-zA-Z_]\w*)[ \t]*(?:<[^<>\n]{0,60}>)?\(/gm,
  csharp: /^[ \t]*(?:(?:public|private|protected|internal|static|virtual|override|abstract|async|sealed|partial|new|extern)[ \t]+)*([A-Za-z_][\w.]*)(?:<[^\n;=(){}]{0,80}>)?(?:\[\])*\??[ \t]+([A-Za-z_]\w*)[ \t]*(?:<[^<>\n]{0,60}>)?\(/gm,
  go: /^(func)[ \t]+(?:\([^()\n]*\)[ \t]*)?([A-Za-z_]\w*)/gm,
  php: /^[ \t]*(?:(?:public|private|protected|static|final|abstract)\s+)*(function)\s+&?([A-Za-z_]\w*)/gm,
};
const NON_TIPO = new Set(["return", "new", "else", "throw", "case", "yield", "await", "public", "private", "protected", "internal", "static", "if", "for", "while", "switch", "catch", "using", "var"]);
const NON_NOME = new Set(["if", "for", "while", "switch", "catch", "return", "function"]);
const KIND = { class: "classe", struct: "struttura", enum: "enum", protocol: "interfaccia", interface: "interfaccia", extension: "estensione", actor: "classe", typealias: "alias", typedef: "alias", mixin: "mixin", record: "record", trait: "trait", type: "tipo" };

function simboli(clean, lang, blocchi, lineOf) {
  const out = [];
  const aggiungi = (re, funzione) => {
    for (const m of clean.matchAll(re)) {
      const name = m[2];
      if (NON_NOME.has(name)) continue;
      // in Dart e C# il primo gruppo è il tipo di ritorno, non la parola chiave
      if (funzione && (lang === "dart" || lang === "csharp") && NON_TIPO.has(m[1])) continue;
      const line = lineOf(clean, m.index);
      const ctx = blocchi[line - 1] || "";
      if (ctx.includes("F") || ctx.length > 2) continue;
      const sym = { name, kind: funzione ? "funzione" : KIND[m[1]] || m[1], line };
      if (ctx === "") sym.top = 1;
      if (/\b(private|fileprivate)\b/.test(m[0]) || (lang === "dart" && name.startsWith("_"))) sym.priv = 1;
      out.push(sym);
    }
  };
  aggiungi(TIPI[lang], false);
  aggiungi(FUNZIONI[lang], true);
  return out.sort((a, b) => a.line - b.line);
}

// Collegamenti: chi nomina un tipo (o una funzione di primo livello) dichiarato in un solo altro file.
function collega(nodes, texts, rawTexts, addEdge, pathOf) {
  const dove = new Map(); // lingua + nome -> file, oppure null se il nome è in più file
  for (const n of nodes) {
    if (!BASE.has(n.lang) || n.test) continue;
    for (const s of n.symbols) {
      if (!s.top || s.priv || s.kind === "estensione" || s.name.length < 3 || s.name === "main") continue;
      const k = n.lang + " " + s.name;
      dove.set(k, dove.has(k) && dove.get(k) !== n.id ? null : n.id);
    }
  }
  const ids = new Set(nodes.map((n) => n.id));
  nodes.forEach((n, i) => {
    if (!BASE.has(n.lang)) return;
    const parole = new Set(texts[i].match(/[A-Za-z_]\w*/g) || []);
    for (const w of parole) { const f = dove.get(n.lang + " " + w); if (f) addEdge(n.id, f, "usa " + w); }
    if (n.lang === "dart" || n.lang === "php") {
      for (const m of rawTexts[i].matchAll(/(?:\bimport\s+|\bexport\s+|\brequire(?:_once)?\s*\(?\s*|\binclude(?:_once)?\s*\(?\s*)(?:__DIR__\s*\.\s*)?["']([^"'\n]+)["']/g)) {
        const spec = m[1];
        let target = null;
        const pkg = spec.match(/^package:[^/]+\/(.+)$/);
        if (pkg) target = [...ids].find((id) => id === "lib/" + pkg[1] || id.endsWith("/lib/" + pkg[1]));
        else if (!spec.includes(":")) target = pathOf(n.id, spec.replace(/^\//, ""));
        if (target && ids.has(target)) addEdge(n.id, target, "import " + spec);
      }
    }
  });
}

module.exports = { EXT, BASE, simboli, collega };

// ---------------------------------------------------------------- pulizie
// Nomi che il linguaggio o il framework richiamano da soli: non sono mai "inutili".
const CHIAMATI = new Set(["main", "init", "deinit", "body", "build", "createState", "initState", "dispose", "didUpdateWidget", "didChangeDependencies",
  "Main", "Dispose", "ToString", "Equals", "GetHashCode", "Configure", "ConfigureServices", "Invoke", "InvokeAsync",
  "Awake", "Start", "Update", "FixedUpdate", "LateUpdate", "OnEnable", "OnDisable", "OnDestroy", "OnValidate", "Reset",
  "OnTriggerEnter", "OnTriggerExit", "OnTriggerStay", "OnCollisionEnter", "OnCollisionExit", "OnCollisionStay", "OnTriggerEnter2D", "OnCollisionEnter2D",
  "String", "Error", "ServeHTTP", "MarshalJSON", "UnmarshalJSON", "handle", "boot", "register", "up", "down"]);
const GENERATO = /\.(g|freezed|mocks|gr|config)\.dart$|\.(Designer|g|g\.i)\.cs$|\.pb\.go$|_gen\.go$|(^|\/)(migrations?|Migrations)\//;

// codice e grezzo: Map(id -> testo); totale: quante volte compare ogni nome nel progetto (testi compresi)
function inutili(nodes, codice, grezzo, totale) {
  const simboli = [], usi = [];
  for (const n of nodes) {
    if (!BASE.has(n.lang) || n.test || GENERATO.test(n.id)) continue;
    const righe = grezzo.get(n.id).split(/\r?\n/);
    for (const s of n.symbols) {
      // privata, oppure dichiarata al primo livello; in Go il nome minuscolo resta dentro il pacchetto
      const privata = !!s.priv || (n.lang === "go" && /^[a-z_]/.test(s.name));
      if (!privata && !s.top) continue;
      if (CHIAMATI.has(s.name) || s.name.length < 3 || /^(__|Test|Benchmark|Example)/.test(s.name) || s.kind === "estensione") continue;
      // annotazioni e attributi: chi le richiama sta nel framework
      let prima = "";
      for (let i = s.line - 2; i >= 0 && i >= s.line - 5 && /^\s*(@|\[|#\[|\/\/|\*|\/\*|$)/.test(righe[i]); i--) prima += righe[i];
      if (/@\w|\[\w|#\[/.test(prima) || /(@\w+|\boverride\b)/.test(righe[s.line - 1] || "")) continue;
      // PHP e C#: i metodi pubblici possono essere chiamati per convenzione (rotte, controller, framework)
      if ((n.lang === "php" || n.lang === "csharp") && !privata && !s.top) continue;
      if (/Controller$/.test(s.name)) continue;
      // Go: un metodo esportato può soddisfare un'interfaccia senza che il nome compaia altrove
      if (n.lang === "go" && !privata && /^\s*func\s*\(/.test(righe[s.line - 1] || "")) continue;
      if ((totale.get(s.name) || 0) <= 1) simboli.push({ file: n.id, riga: s.line, nome: s.name, tipo: s.kind, sicuro: privata });
    }
    if (n.lang === "php") {
      const tutto = grezzo.get(n.id), senza = tutto.replace(/^\s*use\s[^;\n]+;/gm, "");
      righe.forEach((l, i) => {
        const m = l.match(/^use\s+[\w\\]+?\\(\w+)(?:\s+as\s+(\w+))?\s*;/);
        const nome = m && (m[2] || m[1]);
        if (nome && !new RegExp("\\b" + nome + "\\b").test(senza)) usi.push({ file: n.id, riga: i + 1, nome });
      });
    }
  }
  return { simboli, usi };
}
module.exports.inutili = inutili;
