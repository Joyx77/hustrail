// precisa.js — analisi precisa con gli strumenti ufficiali già presenti nel progetto Android:
// il compilatore Kotlin (avvisi: codice mai usato, funzioni vecchie…) e Android Lint (Google).
// Nessun programma di terzi: usa il Gradle del progetto. Non modifica il codice; scrive solo
// nelle cartelle build/ del progetto (come quando premi Build in Android Studio) e in .mappa/precisa.json.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const WIN = process.platform === "win32";

// cartella del progetto Gradle Android (quella con settings.gradle) e modulo dell'app
function trovaProgetto(root) {
  const cand = [];
  (function walk(d, depth) {
    if (depth > 2) return;
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    if (es.some((e) => /^settings\.gradle(\.kts)?$/.test(e.name))) cand.push(d);
    for (const e of es) if (e.isDirectory() && !e.name.startsWith(".") && !["build", "node_modules", "app"].includes(e.name)) walk(path.join(d, e.name), depth + 1);
  })(root, 0);
  for (const dir of cand) {
    const settings = fs.readdirSync(dir).find((f) => /^settings\.gradle(\.kts)?$/.test(f));
    const t = fs.readFileSync(path.join(dir, settings), "utf8");
    const mods = [...t.matchAll(/include\s*\(?\s*["']:?([\w-]+)["']/g)].map((m) => m[1]);
    for (const m of mods.length ? mods : ["app"]) {
      const bf = ["build.gradle.kts", "build.gradle"].map((f) => path.join(dir, m, f)).find((f) => fs.existsSync(f));
      if (bf && /com\.android\.application|android\.application/.test(fs.readFileSync(bf, "utf8"))) return { dir, modulo: m };
    }
  }
  return null;
}

// come lanciare Gradle: gradlew del progetto, altrimenti la versione già scaricata indicata dal wrapper
function trovaGradle(dir) {
  const gw = path.join(dir, WIN ? "gradlew.bat" : "gradlew");
  if (fs.existsSync(gw)) return gw;
  try {
    const props = fs.readFileSync(path.join(dir, "gradle", "wrapper", "gradle-wrapper.properties"), "utf8");
    const url = (props.match(/distributionUrl=(.*)/) || [])[1] || "";
    const nome = url.replace(/\\/g, "").split("/").pop().replace(/\.zip$/, ""); // gradle-9.6.0-bin
    const ver = nome.replace(/-(bin|all)$/, "");
    const base = path.join(os.homedir(), ".gradle", "wrapper", "dists", nome);
    for (const h of fs.readdirSync(base)) {
      const g = path.join(base, h, ver, "bin", WIN ? "gradle.bat" : "gradle");
      if (fs.existsSync(g)) return g;
    }
  } catch {}
  return null;
}

function ambiente() {
  const env = { ...process.env };
  if (!env.JAVA_HOME) {
    const jbr = [
      "C:\\Program Files\\Android\\Android Studio\\jbr",
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Android Studio", "jbr"),
      "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
      "/opt/android-studio/jbr",
    ].find((d) => d && fs.existsSync(path.join(d, "bin", WIN ? "java.exe" : "java")));
    if (jbr) env.JAVA_HOME = jbr;
  }
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
    const sdk = [path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk"), path.join(os.homedir(), "Library", "Android", "sdk"), path.join(os.homedir(), "Android", "Sdk")].find((d) => fs.existsSync(d));
    if (sdk) env.ANDROID_HOME = sdk;
  }
  return env;
}

// avvisi del compilatore Kotlin: "w: file:///C:/x/File.kt:12:5 messaggio" oppure "w: C:\x\File.kt: (12, 5): messaggio"
function leggiAvvisi(out, root) {
  const res = [];
  for (const l of out.split(/\r?\n/)) {
    let m = l.match(/^w: (?:file:\/\/\/?)?(.+?\.kts?):(\d+):\d+ (.+)$/) || l.match(/^w: (.+?\.kts?): \((\d+), \d+\): (.+)$/);
    if (!m) continue;
    let f = decodeURIComponent(m[1]).replace(/\\/g, "/");
    if (WIN && /^\/[A-Za-z]:/.test(f)) f = f.slice(1);
    const r = path.relative(root, f).replace(/\\/g, "/");
    if (r.startsWith("..") || /\/build\//.test(r)) continue;
    res.push({ file: r, riga: +m[2], messaggio: m[3].trim() });
  }
  return res;
}

// report XML di Android Lint
function leggiLint(dir, modulo, root) {
  const rep = path.join(dir, modulo, "build", "reports");
  let files = [];
  try { files = fs.readdirSync(rep).filter((f) => /^lint-results.*\.xml$/.test(f)).map((f) => path.join(rep, f)); } catch {}
  const res = [];
  const attr = (s, k) => ((s.match(new RegExp("\\b" + k + "=\"([^\"]*)\"")) || [])[1] || "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const f of files) {
    const x = fs.readFileSync(f, "utf8");
    for (const m of x.matchAll(/<issue\b([^>]*)>([\s\S]*?)<\/issue>/g)) {
      const loc = (m[2].match(/<location\b([^>]*)\/?>/) || [])[1] || "";
      let file = attr(loc, "file").replace(/\\/g, "/");
      if (file && path.isAbsolute(file)) file = path.relative(root, file).replace(/\\/g, "/");
      // solo i file del progetto: niente librerie esterne (cache di Gradle, jar) né cartelle build
      if (/(^|\/)build\//.test(file) || file.startsWith("..") || /\.(jar|aar|klib)$/.test(file)) continue;
      res.push({ id: attr(m[1], "id"), gravita: attr(m[1], "severity"), categoria: attr(m[1], "category"), messaggio: attr(m[1], "message"), file, riga: +attr(loc, "line") || undefined });
    }
  }
  return { issues: res, reports: files };
}

module.exports = async function precisa({ root, outDir }) {
  const p = trovaProgetto(root);
  if (!p) { console.log("❌ Non trovo un progetto Android con Gradle (settings.gradle e un modulo com.android.application): l'analisi precisa funziona solo lì. Usa l'analisi veloce."); return 2; }
  const gradle = trovaGradle(p.dir);
  if (!gradle) { console.log("❌ Non trovo gradlew né una versione di Gradle già scaricata. Apri il progetto una volta in Android Studio e riprova."); return 2; }
  const env = ambiente();
  if (!env.JAVA_HOME && !/java/i.test(env.PATH || "")) console.log("⚠ Non trovo Java (di solito arriva con Android Studio): Gradle potrebbe non partire.");
  const prec = (() => { try { return JSON.parse(fs.readFileSync(path.join(outDir, "precisa.json"), "utf8")); } catch { return null; } })();
  console.log(`🔬 Analisi precisa di ${path.relative(root, p.dir) || "."} (modulo ${p.modulo}) con il compilatore Kotlin e Android Lint.`);
  console.log(prec ? `   L'ultima volta ha richiesto ${Math.round(prec.durataSecondi / 60 * 10) / 10} minuti.` : "   Di solito 3–15 minuti, secondo la grandezza del progetto (Lint è la parte più lenta).");
  const t0 = Date.now();
  const args = ["--console=plain", `:${p.modulo}:compileDebugKotlin`, "--rerun", `:${p.modulo}:lintDebug`, "--continue"];
  // avanzamento visibile: fase attuale e tempo passato, al massimo una riga ogni 20 secondi
  const FASI = [[/compile.*Kotlin|kapt|ksp/i, "compilazione del codice Kotlin"], [/lint/i, "controlli di Android Lint"], [/merge|process.*Resources|Manifest/i, "preparazione delle risorse"], [/download|resolve/i, "scarico di quello che serve (solo la prima volta)"]];
  const mmss = () => { const s = Math.round((Date.now() - t0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  let out = "", faseAtt = "", ultimo = 0;
  const r = await new Promise((resolve) => {
    // su Windows gradlew è un .bat: va avviato tramite il prompt dei comandi
    const child = WIN
      ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${gradle}" ${args.join(" ")}`], { cwd: p.dir, env, windowsVerbatimArguments: true })
      : spawn(gradle, args, { cwd: p.dir, env });
    const timer = setTimeout(() => { child.kill(); }, 20 * 60 * 1000);
    const onData = (d) => {
      const t = d.toString(); out += t;
      const task = (t.match(/> Task (\S+)/g) || []).pop() || (/Download/i.test(t) ? "download" : "");
      const f = FASI.find(([re]) => re.test(task));
      if (f && (f[1] !== faseAtt || Date.now() - ultimo > 20000)) { faseAtt = f[1]; ultimo = Date.now(); console.log(`⏳ ${mmss()}  ${f[1]}…`); }
      else if (Date.now() - ultimo > 30000) { ultimo = Date.now(); console.log(`⏳ ${mmss()}  sto ancora lavorando…`); }
    };
    child.stdout.on("data", onData); child.stderr.on("data", onData);
    // anche quando Gradle resta in silenzio (Lint può lavorare minuti senza scrivere niente)
    const battito = setInterval(() => { if (Date.now() - ultimo > 60000) { ultimo = Date.now(); console.log(`⏳ ${mmss()}  ${faseAtt || "sto lavorando"}… (ancora in corso)`); } }, 15000);
    child.on("close", () => clearInterval(battito));
    child.on("error", (error) => { clearTimeout(timer); resolve({ error, status: null }); });
    child.on("close", (status) => { clearTimeout(timer); resolve({ status }); });
  });
  const durata = Math.round((Date.now() - t0) / 1000);
  const compilatore = leggiAvvisi(out, root);
  const lint = leggiLint(p.dir, p.modulo, root);
  const relErr = (l) => l.replace(/file:\/\/\/?([^\s:]+(?::[\\/][^\s:]+)?)/, (m, f) => path.relative(root, WIN && /^\/[A-Za-z]:/.test(f) ? f.slice(1) : f).replace(/\\/g, "/"));
  const errori = out.split(/\r?\n/).filter((l) => /^e: |FAILURE:|What went wrong|BUILD FAILED/.test(l)).slice(0, 15).map(relErr);
  // Lint termina con errore quando trova problemi gravi: non è un fallimento della build
  const soloLint = r.status !== 0 && /Lint found/i.test(out) && !out.split(String.fromCharCode(10)).some((l) => l.startsWith("e: "));
  const esito = r.error ? "non partito" : (r.status === 0 || soloLint) ? "ok" : (compilatore.length || lint.issues.length) ? "parziale" : "fallito";
  const res = { data: new Date().toISOString(), durataSecondi: durata, esito, compilatore, lint: lint.issues, errori };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "precisa.json"), JSON.stringify(res, null, 1));

  const L = [`\nFatto in ${durata < 90 ? durata + " secondi" : Math.round(durata / 6) / 10 + " minuti"}. Esito: ${esito}.`];
  if (esito === "fallito" || esito === "non partito") {
    L.push("Il progetto non si compila, quindi non ho risultati confermati. Succede se nel codice c'è un errore o se mancano dei file (per esempio le risorse in res/). Prime righe dell'errore:");
    L.push(...(errori.length ? errori : out.trim().split(/\r?\n/).slice(-12)).map((l) => "  " + l));
    if (r.error) L.push("  " + r.error.message);
  } else {
    const gruppi = (arr, key) => { const m = new Map(); for (const x of arr) m.set(key(x), (m.get(key(x)) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    L.push(`\n## Compilatore Kotlin: ${compilatore.length} avvisi`);
    for (const [k, v] of gruppi(compilatore, (x) => x.messaggio.replace(/'[^']*'/g, "'…'")).slice(0, 8)) L.push(`- ${v}× ${k}`);
    L.push(`\n## Android Lint: ${lint.issues.length} segnalazioni`);
    for (const [k, v] of gruppi(lint.issues, (x) => `${x.id} (${x.gravita}, ${x.categoria})`).slice(0, 10)) L.push(`- ${v}× ${k}`);
    L.push("\nDettagli in .mappa/precisa.json; nella pagina della mappa compaiono come «✔ confermato» nella scheda Da sistemare.");
    if (esito === "parziale") L.push("Nota: la build ha dato anche errori; alcuni risultati potrebbero mancare.");
  }
  console.log(L.join("\n"));
  return esito === "ok" || esito === "parziale" ? 0 : 1;
};
