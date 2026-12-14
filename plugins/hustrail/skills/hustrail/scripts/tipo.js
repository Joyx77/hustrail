// tipo.js — che cosa si sta costruendo, cartella per cartella (app Android, sito, server, ...).
"use strict";
const fs = require("fs");
const path = require("path");

const NOMI = {
  "app-android": "app Android", "libreria-android": "libreria Android", "app-ios": "app iPhone/iPad", "app-flutter": "app Flutter",
  "app-mobile-js": "app mobile JavaScript", desktop: "programma per computer", server: "server / API", web: "sito o app web",
  "libreria-js": "libreria o programma Node", "script-python": "programma Python", dotnet: "programma .NET", go: "programma Go",
  php: "sito PHP", dart: "programma Dart", java: "programma Java/Kotlin", swift: "programma Swift",
};
const NOMI_EN = {
  "app-android": "Android app", "libreria-android": "Android library", "app-ios": "iPhone/iPad app", "app-flutter": "Flutter app",
  "app-mobile-js": "JavaScript mobile app", desktop: "desktop program", server: "server / API", web: "website or web app",
  "libreria-js": "Node library or program", "script-python": "Python program", dotnet: ".NET program", go: "Go program",
  php: "PHP site", dart: "Dart program", java: "Java/Kotlin program", swift: "Swift program",
};
const leggi = (f) => { try { return fs.readFileSync(f, "utf8").slice(0, 200000); } catch { return ""; } };

// tipo di una cartella dai suoi file di progetto, oppure null
function daCartella(dir, nomi) {
  if (nomi.includes("pubspec.yaml")) return /\bsdk:\s*flutter\b/.test(leggi(path.join(dir, "pubspec.yaml"))) ? "app-flutter" : "dart";
  const gradle = nomi.filter((n) => /^(build\.gradle(\.kts)?|pom\.xml)$/.test(n)).map((n) => leggi(path.join(dir, n))).join("\n")
    .split("\n").filter((l) => !/apply\s*\(?\s*false/.test(l)).join("\n");
  if (gradle.trim()) {
    if (/com\.android\.application|libs\.plugins\.android\.?[Aa]pplication/.test(gradle)) return "app-android";
    if (/com\.android\.library|libs\.plugins\.android\.?[Ll]ibrary/.test(gradle)) return "libreria-android";
    if (/io\.ktor|ktor[.-]server|libs\.plugins\.ktor|spring[.-]?boot|org\.springframework|micronaut|quarkus/i.test(gradle)) return "server";
    if (/compose\.desktop/.test(gradle)) return "desktop";
    if (fs.existsSync(path.join(dir, "src"))) return "java";
  }
  if (nomi.some((n) => /\.xcodeproj$|\.xcworkspace$/.test(n))) return "app-ios";
  if (nomi.includes("Package.swift")) return /\.iOS\(/.test(leggi(path.join(dir, "Package.swift"))) ? "app-ios" : "swift";
  if (nomi.some((n) => /\.csproj$/.test(n))) return "dotnet";
  if (nomi.includes("go.mod")) return "go";
  if (nomi.includes("composer.json")) return "php";
  if (nomi.includes("package.json")) {
    let p = {};
    try { p = JSON.parse(leggi(path.join(dir, "package.json"))); } catch {}
    const dip = Object.keys({ ...p.dependencies, ...p.devDependencies });
    const ha = (...x) => x.some((y) => dip.includes(y));
    if (ha("react-native", "expo", "@capacitor/core", "@ionic/core")) return "app-mobile-js";
    if (ha("electron", "@tauri-apps/api")) return "desktop";
    if (ha("react", "vue", "svelte", "next", "nuxt", "@angular/core", "vite", "astro", "solid-js")) return "web";
    if (ha("express", "fastify", "koa", "@nestjs/core", "hono")) return "server";
    // solo strumenti di sviluppo (formattatori, hook): non è un programma
    return Object.keys(p.dependencies || {}).length || p.bin || p.main ? "libreria-js" : null;
  }
  const py = nomi.filter((n) => /^(pyproject\.toml|requirements.*\.txt|Pipfile|manage\.py)$/.test(n));
  if (py.length) return /\b(django|flask|fastapi|starlette|aiohttp)\b/i.test(py.map((n) => leggi(path.join(dir, n))).join("\n")) || py.includes("manage.py") ? "server" : "script-python";
  if (nomi.includes("index.html")) return "web";
  return null;
}

// file di codice non coperti da nessun file di progetto: si decide dal linguaggio
const DA_LINGUA = { python: "script-python", kotlin: "java", java: "java", js: "web", swift: "swift", dart: "dart", csharp: "dotnet", go: "go", php: "php" };

function componenti(root, nodes, IGNORE) {
  const trovati = new Map();
  (function visita(dir, prof) {
    let es;
    try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const tipo = daCartella(dir, es.map((e) => e.name));
    const rel = path.relative(root, dir).split(path.sep).join("/") || ".";
    if (tipo) trovati.set(rel, tipo);
    if (prof < 4) for (const e of es) if (e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith(".") && !IGNORE.has(e.name) && e.name !== "src") visita(path.join(dir, e.name), prof + 1);
  })(root, 0);
  const dentro = (id, c) => c === "." || id.startsWith(c + "/");
  const conCodice = new Map([...trovati].filter(([c]) => nodes.some((n) => dentro(n.id, c))));
  for (const n of nodes) {
    if (/\.kts$/.test(n.id) || [...conCodice.keys()].some((c) => dentro(n.id, c))) continue;
    const c = n.id.includes("/") ? n.id.split("/")[0] : ".";
    if (conCodice.has(c) || !DA_LINGUA[n.lang]) continue;
    const android = ["src/main", "app/src/main"].some((p) => fs.existsSync(path.join(root, c, p, "AndroidManifest.xml")));
    conCodice.set(c, android ? "app-android" : DA_LINGUA[n.lang]);
  }
  return [...conCodice].map(([percorso, tipo]) => ({ percorso, tipo })).sort((a, b) => a.percorso.localeCompare(b.percorso));
}

// componente che contiene un file: quello con il percorso più lungo
function tipoDi(lista, id) {
  let best = null;
  for (const c of lista || []) if ((c.percorso === "." || id.startsWith(c.percorso + "/")) && (!best || c.percorso.length > best.percorso.length)) best = c;
  return best ? best.tipo : null;
}
const descrivi = (lista, lingua) => (lista || []).map((c) => ((lingua === "en" ? NOMI_EN : NOMI)[c.tipo] || c.tipo) + (c.percorso === "." ? "" : " (" + c.percorso + ")")).join(", ");

module.exports = { componenti, tipoDi, descrivi, NOMI };
