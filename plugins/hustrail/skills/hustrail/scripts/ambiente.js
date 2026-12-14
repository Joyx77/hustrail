// ambiente.js — quali programmi servono a questo progetto e quali mancano sul computer.
// Guarda solo i programmi che servono al progetto (non fa l'elenco di quelli installati) e non installa niente:
// per ciò che manca stampa il comando, che l'utente decide se lanciare.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

const WIN = process.platform === "win32";

// esegue "<programma> --version" senza passare dalla shell: nessun testo del progetto finisce in un comando
function versione(nome, argomenti) {
  const dirs = (process.env.PATH || "").split(path.delimiter);
  const est = WIN ? [".exe", ".cmd", ".bat"] : [""];
  for (const d of dirs) for (const e of est) {
    const f = d && path.join(d, nome + e);
    if (!f || !fs.existsSync(f)) continue;
    const r = /\.(cmd|bat)$/i.test(f)
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", `""${f}" ${argomenti.join(" ")}"`], { encoding: "utf8", timeout: 20000, windowsVerbatimArguments: true })
      : spawnSync(f, argomenti, { encoding: "utf8", timeout: 20000 });
    const v = ((r.stdout || "") + (r.stderr || "")).match(/(\d+)\.(\d+)(\.\d+)?/);
    if (v) return { v: v[0], grande: +v[1] === 1 && nome === "java" ? +v[2] : +v[1], dove: f };
  }
  return null;
}

// nome, comando, argomenti, perché, come installarlo
const PROGRAMMI = {
  git: ["Git", "git", ["--version"], "salva la storia del progetto e permette di tornare indietro", "Git.Git", "git"],
  node: ["Node.js", "node", ["--version"], "esegue il progetto web/server e Hustrail", "OpenJS.NodeJS.LTS", "node"],
  java: ["Java (JDK)", "java", ["-version"], "serve a compilare Kotlin e Java", "EclipseAdoptium.Temurin.21.JDK", "openjdk@21"],
  python: ["Python", WIN ? "python" : "python3", ["--version"], "esegue il codice Python", "Python.Python.3.12", "python@3.12"],
  flutter: ["Flutter", "flutter", ["--version"], "compila e avvia l'app Flutter", null, "--cask flutter"],
  dart: ["Dart", "dart", ["--version"], "esegue il codice Dart", "Google.DartSDK", "dart-sdk"],
  dotnet: [".NET SDK", "dotnet", ["--version"], "compila ed esegue C#", "Microsoft.DotNet.SDK.8", "--cask dotnet-sdk"],
  go: ["Go", "go", ["version"], "compila ed esegue Go", "GoLang.Go", "go"],
  php: ["PHP", "php", ["--version"], "esegue il sito PHP", "PHP.PHP.8.3", "php"],
  swift: ["Swift / Xcode", "swift", ["--version"], "compila l'app iPhone (Xcode si installa solo su Mac)", null, null],
};
const PER_TIPO = {
  "app-android": ["java"], "libreria-android": ["java"], java: ["java"], web: ["node"], server: [], "libreria-js": ["node"], "app-mobile-js": ["node"],
  desktop: [], "script-python": ["python"], "app-flutter": ["flutter"], dart: ["dart"], dotnet: ["dotnet"], go: ["go"], php: ["php"], "app-ios": ["swift"], swift: ["swift"],
};
const LINGUA = { kotlin: "java", java: "java", js: "node", python: "python", dart: "dart", csharp: "dotnet", go: "go", php: "php", swift: "swift" };

function necessari(g) {
  const s = new Set(["git"]);
  for (const c of g.componenti || []) for (const p of PER_TIPO[c.tipo] || []) s.add(p);
  // server e desktop non dicono il linguaggio: si guarda quello dei file
  for (const c of g.componenti || []) if (c.tipo === "server" || c.tipo === "desktop") for (const n of g.nodes) if (!c.cartella || c.cartella === "." || n.id.startsWith(c.cartella + "/")) if (LINGUA[n.lang]) s.add(LINGUA[n.lang]);
  if (s.size === 1) for (const n of g.nodes) if (LINGUA[n.lang]) s.add(LINGUA[n.lang]);
  if (s.has("flutter")) s.delete("dart");
  return [...s];
}

// versione minima chiesta dal progetto, dove è scritta in modo leggibile
function minime(root) {
  const m = {};
  const leggi = (f) => { try { return fs.readFileSync(path.join(root, f), "utf8"); } catch { return ""; } };
  try { const e = JSON.parse(leggi("package.json")).engines; const n = e && String(e.node || "").match(/(\d+)/); if (n) m.node = +n[1]; } catch {}
  const nv = leggi(".nvmrc").match(/(\d+)/); if (nv) m.node = +nv[1];
  const gradle = ["build.gradle", "build.gradle.kts", "app/build.gradle", "app/build.gradle.kts", "android/app/build.gradle.kts"].map(leggi).join("\n");
  const jv = [...gradle.matchAll(/(?:JavaVersion\.VERSION_|jvmToolchain\(\s*|JavaLanguageVersion\.of\(\s*)(?:1_)?(\d+)/g)].map((x) => +x[1]);
  if (jv.length) m.java = Math.max(...jv);
  return m;
}

function sdkAndroid(root) {
  const lp = (() => { for (const d of [root, path.join(root, "android")]) try { return fs.readFileSync(path.join(d, "local.properties"), "utf8").match(/^sdk\.dir=(.+)$/m)[1].trim().replace(/\\:/g, ":").replace(/\\\\/g, "\\"); } catch {} return null; })();
  return [lp, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk"), path.join(os.homedir(), "Library", "Android", "sdk"), path.join(os.homedir(), "Android", "Sdk")].find((p) => p && fs.existsSync(path.join(p, "platform-tools"))) || null;
}

function ambiente(g, root, opts = {}) {
  const trova = opts.versione || versione;
  const comando = (p) => (process.platform === "win32" ? (p[4] ? `winget install --id ${p[4]} -e` : null) : process.platform === "darwin" ? (p[5] ? `brew install ${p[5]}` + "`  (da verificare: `brew info " + p[5].split(" ").pop() + "" : null) : null);
  const min = minime(root), righe = [], mancano = [];
  for (const k of necessari(g)) {
    const p = PROGRAMMI[k];
    let r = trova(p[1], p[2]);
    // Java dentro Android Studio: spesso c'è anche se quello nel PATH è vecchio o manca
    if (k === "java" && (!r || (min.java && r.grande < min.java))) {
      const jbr = WIN ? "C:\\Program Files\\Android\\Android Studio\\jbr" : "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
      if (fs.existsSync(jbr)) { righe.push(`🟡 ${p[0]}: ${r ? "nel PATH c'è la " + r.v + ", vecchia" : "non è nel PATH"}; Android Studio ne ha una sua in ${jbr} (dentro Android Studio va bene così)`); continue; }
    }
    if (!r) { righe.push(`❌ ${p[0]}: manca — ${p[3]}`); mancano.push({ nome: p[0], comando: comando(p) }); }
    else if (min[k] && r.grande < min[k]) { righe.push(`⚠️ ${p[0]} ${r.v}: il progetto chiede almeno la ${min[k]}`); mancano.push({ nome: p[0], comando: comando(p) }); }
    else righe.push(`✅ ${p[0]} ${r.v}`);
  }
  if ((g.componenti || []).some((c) => /-android$|^app-flutter$/.test(c.tipo))) {
    const sdk = sdkAndroid(root);
    if (sdk) righe.push(`✅ Android SDK (${sdk})` + (fs.existsSync(path.join(sdk, "emulator")) ? "" : "\n⚠️ Emulatore Android non installato (Android Studio → SDK Manager → SDK Tools)"));
    if (sdk && fs.existsSync(path.join(sdk, "emulator"))) {
      let avd = [];
      try { avd = fs.readdirSync(process.env.ANDROID_AVD_HOME || path.join(os.homedir(), ".android", "avd")).filter((f) => f.endsWith(".ini")); } catch {}
      if (!avd.length) righe.push("🟡 Nessun telefono virtuale creato: serve solo per provare l\u2019app e per le foto vere delle schermate (Android Studio → Device Manager; scarica circa 1,5 GB)");
    }
    if (sdk) {}
    else { righe.push("❌ Android SDK: manca — serve per compilare e provare l'app"); mancano.push({ nome: "Android Studio", comando: WIN ? "winget install --id Google.AndroidStudio -e" : process.platform === "darwin" ? "brew install --cask android-studio" : null }); }
  }
  console.log("# Programmi per questo progetto\n" + righe.join("\n"));
  if (mancano.length) console.log("\n## Da installare o aggiornare (decidi tu: non installo niente)\n" + mancano.map((m) => `- ${m.nome}: ` + (m.comando ? "`" + m.comando + "`" : "scaricalo dal sito ufficiale")).join("\n") + "\nDopo l'installazione chiudi e riapri il terminale o l'app.");
  else console.log("\nC'è tutto il necessario.");
  return mancano.length ? 1 : 0;
}

module.exports = { ambiente, necessari, minime };
