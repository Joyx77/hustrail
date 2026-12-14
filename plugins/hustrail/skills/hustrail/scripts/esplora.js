// esplora.js — fotografa automaticamente le schermate di un'app Android su un emulatore.
// Segue i collegamenti tra schermate ricavati dal codice, tocca il pulsante giusto e salva lo screenshot
// in <progetto>/.mappa/immagini/<Schermata>.png. Non usa internet.
// Sicurezza: usa solo un emulatore (mai il telefono vero, salvo --telefono), non tocca pulsanti
// con parole pericolose (elimina, invia, paga, esci…), riparte da zero per ogni schermata.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const DANGER = /\b(elimin|cancell|rimuov|svuot|invia(?!\s*al\s*medico\b)|send|delete|remove|paga|pay|acquist|compra|buy|ordina|esci|logout|log out|disconnett|sign out|reset|ripristin|formatt|conferm|confirm|chiama|call|condividi|share)/i;

function findAdb() {
  const cands = [];
  for (const v of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) if (process.env[v]) cands.push(path.join(process.env[v], "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"));
  if (process.env.LOCALAPPDATA) cands.push(path.join(process.env.LOCALAPPDATA, "Android", "Sdk", "platform-tools", "adb.exe"));
  if (process.env.HOME) cands.push(path.join(process.env.HOME, "Library", "Android", "sdk", "platform-tools", "adb"), path.join(process.env.HOME, "Android", "Sdk", "platform-tools", "adb"));
  return cands.find((c) => fs.existsSync(c)) || "adb";
}

module.exports = function esplora({ root, outDir, screens, nav, opts = {} }) {
  const log = (s) => console.log(s);
  const adbPath = findAdb();
  let serial = null;
  const adb = (args, bin = false) => execFileSync(adbPath, serial ? ["-s", serial, ...args] : args, { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], timeout: 30000, encoding: bin ? undefined : "utf8" });

  // 1. dispositivo
  let devs;
  try { devs = adb(["devices"]).split(/\r?\n/).slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p[1] === "device").map((p) => p[0]); }
  catch { log("❌ adb non trovato: serve Android Studio (o gli strumenti platform-tools)."); return { ok: false, motivo: "adb" }; }
  const emus = devs.filter((d) => d.startsWith("emulator-"));
  if (emus.length) serial = emus[0];
  else if (devs.length && opts.telefono) serial = devs[0];
  else {
    log(devs.length
      ? "⚠ È collegato solo un telefono vero: per sicurezza fotografo solo su un emulatore (sul telefono ci sono dati reali). Avvia un emulatore oppure, se sei sicuro, rilancia con --telefono."
      : "❌ Nessun emulatore acceso. Avvialo da Android Studio (Device Manager ▶) e rilancia.");
    return { ok: false, motivo: "dispositivo" };
  }

  // 2. pacchetto dell'app
  let pkg = opts.pacchetto;
  if (!pkg) {
    const gradles = [];
    (function walk(d, depth) {
      if (depth > 3) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith(".") || ["build", "node_modules", ".gradle"].includes(e.name)) continue;
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f, depth + 1);
        else if (/^build\.gradle(\.kts)?$/.test(e.name)) gradles.push(f);
      }
    })(root, 0);
    for (const f of gradles) {
      const t = fs.readFileSync(f, "utf8");
      const m = t.match(/applicationId\s*=?\s*["']([\w.]+)["']/);
      if (!m) continue;
      const dbg = t.match(/debug\s*\{[^}]*applicationIdSuffix\s*=?\s*["']([\w.]+)["']/);
      const installed = adb(["shell", "pm", "list", "packages"]);
      pkg = [m[1] + (dbg ? dbg[1] : ""), m[1]].find((p) => installed.includes("package:" + p + "\n") || installed.includes("package:" + p + "\r")) || null;
      if (!pkg) { log(`❌ L'app ${m[1]} non è installata sull'emulatore. Installala (per esempio con gradlew installDebug) e rilancia.`); return { ok: false, motivo: "installazione" }; }
      break;
    }
  }
  if (!pkg) { log("❌ Non trovo l'applicationId nel build.gradle: rilancia con --pacchetto com.esempio.app"); return { ok: false, motivo: "pacchetto" }; }
  log(`📱 Emulatore ${serial}, app ${pkg}`);

  const dir = path.join(outDir, "immagini");
  fs.mkdirSync(dir, { recursive: true });
  const done = new Set(opts.rifai ? [] : screens.filter((s) => !(opts.vecchie || []).includes(s.name) && fs.existsSync(path.join(dir, s.name + ".png"))).map((s) => s.name));
  const shot = (name) => { const png = adb(["exec-out", "screencap", "-p"], true); if (png.length > 1000 && png[0] === 0x89) { fs.writeFileSync(path.join(dir, name + ".png"), png); done.add(name); return true; } return false; };
  const dump = () => {
    try { adb(["shell", "uiautomator", "dump", "/sdcard/mappa_ui.xml"]); return adb(["shell", "cat", "/sdcard/mappa_ui.xml"]); } catch { return ""; }
  };
  const launch = () => {
    adb(["shell", "am", "force-stop", pkg]);
    adb(["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"]);
    sleep(opts.attesa || 3500);
  };
  const nodes = (xml) => {
    const res = [];
    for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
      const a = (k) => (m[1].match(new RegExp(k + '="([^"]*)"')) || [])[1] || "";
      const b = a("bounds").match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
      if (!b) continue;
      res.push({ text: (a("text") + " " + a("content-desc")).trim(), clickable: a("clickable") === "true", x: (+b[1] + +b[3]) >> 1, y: (+b[2] + +b[4]) >> 1, area: (b[3] - b[1]) * (b[4] - b[2]) });
    }
    return res;
  };
  const words = (s) => s.toLowerCase().replace(/(screen|schermata|page|pagina)$/i, "").split(/[^a-zàèéìòù0-9]+/).filter((w) => w.length > 2);
  const human = (n) => n.replace(/(Screen|Schermata|Page|Pagina)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
  // trova l'elemento da toccare per un collegamento: testo del pulsante simile all'azione o al nome della destinazione
  function pick(xml, edge) {
    const keys = [...new Set([...edge.labels.flatMap(words), ...words(human(edge.to))])];
    let best = null;
    for (const n of nodes(xml)) {
      if (!n.text || DANGER.test(n.text)) continue;
      const t = n.text.toLowerCase();
      const score = keys.reduce((s, k) => s + (t.includes(k) ? (k.length > 4 ? 2 : 1) : 0), 0) - n.text.length / 200;
      if (score >= 1 && (!best || score > best.score)) best = { ...n, score };
    }
    return best;
  }
  const tap = (n) => { adb(["shell", "input", "tap", String(n.x), String(n.y)]); sleep(opts.attesaTocco || 1800); };

  // 3. esplorazione a partire dalla schermata iniziale
  const start = nav.start || screens[0]?.name;
  const paths = new Map([[start, []]]);
  launch();
  if (!done.has(start)) shot(start) && log(`📷 ${start} (schermata iniziale)`);
  const queue = [start];
  const maxScreens = opts.max || 40;
  const t0 = Date.now();
  // collegamenti noti + menu in basso (rotte raggiungibili toccando il loro nome dalla schermata iniziale)
  const edgesFrom = (s) => {
    const e = nav.edges.filter((x) => x.from === s);
    if (s === start) for (const r of nav.routed) if (r !== start && !e.some((x) => x.to === r)) e.push({ from: s, to: r, labels: [], menu: true });
    return e;
  };
  while (queue.length && done.size < maxScreens && Date.now() - t0 < (opts.minuti || 6) * 60000) {
    const s = queue.shift();
    for (const edge of edgesFrom(s)) {
      if (paths.has(edge.to)) continue;
      launch();
      let ok = true;
      for (const step of paths.get(s)) { const x = pick(dump(), step); if (!x) { ok = false; break; } tap(x); }
      if (!ok) break;
      const before = dump();
      const target = pick(before, edge);
      if (!target) continue;
      tap(target);
      const after = dump();
      if (!after || after === before) continue;
      paths.set(edge.to, [...paths.get(s), edge]);
      queue.push(edge.to);
      if (!done.has(edge.to) && shot(edge.to)) log(`📷 ${edge.to}  (da ${s}, tocco «${target.text.slice(0, 40)}»)`);
    }
  }
  try { adb(["shell", "rm", "-f", "/sdcard/mappa_ui.xml"]); } catch {}
  const missing = screens.map((s) => s.name).filter((n) => !done.has(n));
  log(`\nFotografate ${done.size} schermate su ${screens.length}.` + (missing.length ? `\nNon raggiunte automaticamente (servono dati o passaggi particolari): ${missing.slice(0, 20).join(", ")}${missing.length > 20 ? "…" : ""}` : ""));
  return { ok: true, fatte: done.size, mancanti: missing };
};
