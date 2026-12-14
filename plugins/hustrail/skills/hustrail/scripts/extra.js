// extra.js — controlli, regole, pagella, schermate, backup. Usato da mappa.js.
// Solo lettura del codice; scrive unicamente dentro <progetto>/.mappa/.
"use strict";
const fs = require("fs");
const os = require("os");
const LING = require("./linguaggi.js");
const SQ = require("./squadra.js");
const { BASE } = LING;
const WEB = require("./sicurezza_web.js");
const crypto = require("crypto");
const TIPO = require("./tipo.js");
const path = require("path");
const { pulisci } = require("./lettore.js");

module.exports = function extra(ctx) {
  const { root, outDir, rel } = ctx;
  const read = (id) => { try { return fs.readFileSync(path.join(root, id), "utf8"); } catch { return ""; } };
  const isTestId = (id) => /(^|\/)(test|androidTest|tests|__tests__)\//.test(id) || /(Test|Tests|\.test|\.spec|_test)\.[^.]+$/.test(id);
  const mask = (s) => s.length <= 6 ? "***" : s.slice(0, 4) + "…(" + s.length + " caratteri)";

  // ------------------------------------------------------------ utilità sul codice
  // Trova la fine del corpo di una funzione a partire dalla riga di dichiarazione (indice 0-based).
  function functionSpan(lines, start, lang) {
    if (lang === "python") {
      const ind = lines[start].match(/^\s*/)[0].length;
      let end = start;
      for (let i = start + 1; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        if (lines[i].match(/^\s*/)[0].length <= ind) break;
        end = i;
      }
      return { end, depth: 0 };
    }
    let depth = 0, max = 0, opened = false;
    for (let i = start; i < lines.length && i < start + 2000; i++) {
      const l = lines[i].replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*$/g, "");
      if (!opened && i > start + 6) return null;             // nessun corpo con graffe: funzione a espressione
      if (!opened && /=\s*[^{=]*$/.test(l) && !l.includes("{")) return null;
      for (const ch of l) {
        if (ch === "{") { depth++; opened = true; if (depth > max) max = depth; }
        else if (ch === "}") { depth--; if (opened && depth === 0) return { end: i, depth: max - 1 }; }
      }
    }
    return null;
  }

  // ------------------------------------------------------------ controlli
  // Avvisi ignorati per questo progetto: .mappa/regole.json -> "ignora": [{ "regola": "MP-RUNBLOCKING", "file": "percorso/File.kt", "perche": "..." }]
  function ignorati() {
    try { return (JSON.parse(fs.readFileSync(path.join(outDir, "regole.json"), "utf8")).ignora || []); } catch (e) { return []; }
  }
  const isIgnorato = (lista, regola, file) => lista.some((x) => x.regola === regola && (!x.file || x.file === file));
  function controlla(g) {
    const texts = new Map(g.nodes.map((n) => [n.id, read(n.id)]));
    // il lettore toglie i commenti (codice: stringhe comprese) o anche le stringhe (pulito: solo codice vero)
    const codice = new Map(g.nodes.map((n) => [n.id, pulisci(texts.get(n.id), n.lang, { stringhe: false })]));
    const pulito = new Map(g.nodes.map((n) => [n.id, pulisci(texts.get(n.id), n.lang)]));
    // conteggi globali degli identificatori (codice + XML/risorse, per le classi citate nel manifest)
    const total = new Map();
    const perFile = new Map();
    const countInto = (text, map) => { for (const m of text.matchAll(/[A-Za-z_]\w*/g)) map.set(m[0], (map.get(m[0]) || 0) + 1); };
    for (const [id, t] of codice) { const m = new Map(); countInto(t, m); perFile.set(id, m); for (const [k, v] of m) total.set(k, (total.get(k) || 0) + v); }
    const extraFiles = [];
    (function walk(dir, depth) {
      if (depth > 12) return;
      let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of es) {
        if (e.isSymbolicLink() || e.name.startsWith(".") || ["node_modules", "build", "dist", ".gradle", "target", "out"].includes(e.name)) continue;
        const f = path.join(dir, e.name);
        if (e.isDirectory()) walk(f, depth + 1);
        else if (/\.(xml|properties|json|ya?ml|env|gradle|toml|html|cfg|ini|storyboard|xib|xaml|plist|csproj)$/i.test(e.name) || e.name === ".env") extraFiles.push(f);
      }
    })(root, 0);
    const extraTexts = new Map();
    for (const f of extraFiles) { try { const st = fs.statSync(f); if (st.size < 500000) extraTexts.set(rel(f), fs.readFileSync(f, "utf8")); } catch {} }
    for (const t of extraTexts.values()) countInto(t, total);

    const res = { inutilizzati: [], fileInutili: [], commentato: [], importInutili: [], duplicati: [], funzioniLunghe: [], annidamenti: [], segreti: [], android: [], web: [], senzaTest: [], todo: [], cicli: 0 };

    // 1. codice probabilmente inutilizzato
    const SKIP = new Set(["main", "onCreate", "invoke", "toString", "equals", "hashCode", "setUp", "tearDown"]);
    for (const n of g.nodes) {
      if (n.test || BASE.has(n.lang)) continue; // linguaggi con mappa di base: niente proposte di cancellazione
      const lines = texts.get(n.id).split(/\r?\n/);
      for (const s of n.symbols) {
        if (!s.top || SKIP.has(s.name) || s.name.length < 3) continue;
        const prev = lines.slice(Math.max(0, s.line - 4), s.line).join(" ");
        // usati dal framework tramite annotazioni, non dal codice: non sono codice morto
        if (/@(Preview|Test|HiltAndroidApp|AndroidEntryPoint|HiltViewModel|Module|Provides|Binds|InstallIn|Keep|JvmStatic|Database|Entity|Dao|TypeConverter|Serializable)\b|@Suppress\("unused"\)/.test(prev)) continue;
        if (/\boverride\b/.test(lines[s.line - 1] || "")) continue;
        const own = perFile.get(n.id).get(s.name) || 0;
        const all = total.get(s.name) || 0;
        if (all - own === 0 && own <= 1) res.inutilizzati.push({ file: n.id, riga: s.line, nome: s.name, tipo: s.kind });
      }
    }

    // 1a. nuovi linguaggi: solo simboli che il framework non richiama da solo
    const ling = LING.inutili(g.nodes, codice, texts, total);
    res.inutilizzati.push(...ling.simboli);
    res.importInutili.push(...ling.usi);

    // 1b. file interi mai usati: nessuno li importa e tutto quello che dichiarano risulta inutilizzato
    const testIds = new Set(g.nodes.filter((n) => n.test).map((n) => n.id));
    const inbound = new Map(g.nodes.map((n) => [n.id, 0]));
    for (const e of g.edges) if (!testIds.has(e.from)) inbound.set(e.to, (inbound.get(e.to) || 0) + 1);
    // punti di partenza: li avvia il browser, il server o lo strumento, quindi è normale che nessuno li importi
    const AVVIO = /(^|\/)((main|index|entry([-.][\w]+)?|server|app|worker|sw|service-worker|__main__|manage|wsgi|asgi|setup|conftest)\.(mjs|cjs|jsx?|tsx?|py)|[\w.-]+\.config\.(mjs|cjs|js|ts))$|(^|\/)pages\/api\//i;
    for (const n of g.nodes) {
      if (n.test || BASE.has(n.lang) || /\.kts$/.test(n.id) || AVVIO.test(n.id) || inbound.get(n.id)) continue;
      const tops = n.symbols.filter((x) => x.top);
      const dead = res.inutilizzati.filter((x) => x.file === n.id).length;
      if (tops.length && dead === tops.length) res.fileInutili.push({ file: n.id, righe: n.lines, simboli: tops.map((x) => x.name) });
    }
    // 1c. codice lasciato nei commenti (5+ righe di commento che sembrano codice) e import mai usati
    const COMMENTO = /^\s*(\/\/|#)/;
    const SEMBRA_CODICE = /^\s*(\/\/|#)\s*((val|var|fun|if|for|while|return|import|def|const|let|class|private)\b.*|.*[;{}]\s*$|.*\w\(.*\)\s*$)/;
    for (const n of g.nodes) {
      if (n.test) continue;
      const lines = texts.get(n.id).split(/\r?\n/);
      let start = -1, cnt = 0;
      const flush = () => { if (cnt >= 5) res.commentato.push({ file: n.id, riga: start + 1, righe: cnt }); start = -1; cnt = 0; };
      lines.forEach((l, i) => { if (SEMBRA_CODICE.test(l)) { if (start < 0) start = i; cnt++; } else if (!COMMENTO.test(l)) flush(); });
      flush();
      if (n.lang === "kotlin" || n.lang === "java") {
        const body = lines.filter((l) => !/^\s*import\s/.test(l)).join("\n");
        lines.forEach((l, i) => {
          const m = l.match(/^\s*import\s+(?:static\s+)?[\w.]+\.(\w+)(?:\s+as\s+(\w+))?\s*;?\s*$/);
          if (!m) return;
          const name = m[2] || m[1];
          // operatori e delegati (getValue, plus…) sono usati senza scriverne il nome
          if (/^(getValue|setValue|provideDelegate|invoke|plus|minus|times|div|rem|contains|compareTo|component\d+|iterator|get|set)$/.test(name)) return;
          if (!new RegExp("\\b" + name + "\\b").test(body)) res.importInutili.push({ file: n.id, riga: i + 1, nome: name });
        });
      }
    }

    // 2. codice duplicato (blocchi di 8 righe significative uguali)
    const W = 8, seen = new Map();
    for (const n of g.nodes) {
      const raw = texts.get(n.id).split(/\r?\n/);
      const sig = [];
      raw.forEach((l, i) => {
        const t = l.trim();
        if (!t || /^(import|package|from\s+\S+\s+import|#|\/\/|\*|\/\*)/.test(t) || /^[{}()\[\];,]+$/.test(t)) return;
        sig.push({ t: t.replace(/\s+/g, " "), i: i + 1 });
      });
      for (let k = 0; k + W <= sig.length; k++) {
        const block = sig.slice(k, k + W);
        const txt = block.map((b) => b.t).join("\n");
        if (txt.length < 250) continue;
        if (!seen.has(txt)) seen.set(txt, []);
        seen.get(txt).push({ file: n.id, riga: block[0].i });
      }
    }
    // blocchi sovrapposti (la stessa duplicazione vista con la finestra spostata) contano una volta sola
    const reported = [], covered = [];
    const isCovered = (l) => covered.some((c) => c.file === l.file && Math.abs(c.riga - l.riga) < W * 2);
    for (const locs of seen.values()) {
      if (locs.length < 2 || locs.every(isCovered)) continue;
      reported.push(locs);
      covered.push(...locs);
    }
    res.duplicati = reported.slice(0, 20);

    // 3. funzioni lunghe e troppo annidate (soglie cambiabili in regole.json)
    const SG = SQ.soglie(outDir);
    res.soglie = SG;
    for (const n of g.nodes) {
      if (n.test) continue;
      const lines = pulito.get(n.id).split(/\r?\n/);
      for (const s of n.symbols) {
        if (s.kind !== "funzione") continue;
        const sp = functionSpan(lines, s.line - 1, n.lang);
        if (!sp) continue;
        const len = sp.end - (s.line - 1) + 1;
        if (len > SG.righe_funzione) res.funzioniLunghe.push({ file: n.id, riga: s.line, nome: s.name, righe: len });
        const compose = /@Composable/.test(lines.slice(Math.max(0, s.line - 4), s.line).join(" "));
        // le schermate Compose sono annidate per natura (Column { Row { … } }): soglia più alta
        if (sp.depth >= SG.annidamento + (compose ? 4 : 0)) res.annidamenti.push({ file: n.id, riga: s.line, nome: s.name, livelli: sp.depth });
      }
    }
    res.funzioniLunghe.sort((a, b) => b.righe - a.righe);
    res.annidamenti.sort((a, b) => b.livelli - a.livelli);

    // 4. segreti scritti nel codice o nei file di configurazione (i valori non vengono mai stampati)
    const SECRET = [
      [/AIza[0-9A-Za-z_\-]{35}/g, "chiave Google API"],
      [/AKIA[0-9A-Z]{16}/g, "chiave AWS"],
      [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{20,}/g, "chiave API (OpenAI/Anthropic)"],
      [/gh[pousr]_[A-Za-z0-9]{30,}/g, "token GitHub"],
      [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, "chiave privata"],
      [/(?:password|passwd|pwd|secret|api[_-]?key|apikey|token|client[_-]?secret)["']?\s*[:=]\s*["']([^"'\s$]{8,})["']/gi, "password o chiave in chiaro"],
    ];
    const scanSecrets = (id, text) => {
      if (/\.mappa\//.test(id)) return;
      const lines = text.split(/\r?\n/);
      lines.forEach((l, i) => {
        for (const [re, what] of SECRET) {
          re.lastIndex = 0;
          const m = re.exec(l);
          if (m) {
            const val = m[1] || m[0];
            if (/example|esempio|placeholder|your[_-]?|xxx|\*\*\*|changeme|dummy|fake|test/i.test(val)) continue;
            res.segreti.push({ file: id, riga: i + 1, tipo: what, valore: mask(val), neiTest: isTestId(id) });
          }
        }
      });
    };
    for (const [id, t] of texts) scanSecrets(id, t);
    for (const [id, t] of extraTexts) scanSecrets(id, t);

    // 4b. errori di sicurezza di siti e server
    for (const n of g.nodes) {
      if (n.test) continue;
      for (const h of WEB.trova(n.lang, codice.get(n.id), pulito.get(n.id))) res.web.push({ file: n.id, ...h });
    }

    // 5. controlli specifici Android/Kotlin
    for (const [id, t] of extraTexts) {
      if (/AndroidManifest\.xml$/.test(id) && /usesCleartextTraffic\s*=\s*"true"/.test(t)) res.android.push({ file: id, problema: "traffico non cifrato (http) consentito", gravita: "alta" });
      if (/AndroidManifest\.xml$/.test(id)) {
        for (const m of t.matchAll(/<(activity|service|receiver|provider)[^>]*android:exported\s*=\s*"true"[^>]*>/g)) {
          if (!/MAIN|LAUNCHER/.test(t.slice(m.index, m.index + 600)) && !/android:permission/.test(m[0])) res.android.push({ file: id, problema: `${m[1]} esportato senza permesso: altre app possono avviarlo`, gravita: "media" });
        }
        if (/android:allowBackup\s*=\s*"true"/.test(t)) res.android.push({ file: id, problema: "backup automatico attivo: i dati possono finire nel backup di Google senza cifratura dedicata", gravita: "media" });
      }
    }
    for (const n of g.nodes) {
      if (n.test || (n.lang !== "kotlin" && n.lang !== "java")) continue;
      const lines = codice.get(n.id).split(/\r?\n/);
      let bang = 0;
      lines.forEach((l, i) => {
        if (/\bGlobalScope\b/.test(l)) res.android.push({ file: n.id, riga: i + 1, problema: "GlobalScope: lavoro che non si ferma mai, rischio di perdite e crash", gravita: "media" });
        if (/\brunBlocking\b/.test(l) && !/^\s*import\b/.test(l)) res.android.push({ file: n.id, riga: i + 1, problema: "runBlocking: blocca il thread finché finisce (app congelata o server lento)", gravita: "media" });
        if (/Log\.[dviwe]\(.*\b(password|token|email|codice ?fiscale|cf|paziente|referto|diagnos)/i.test(l)) res.android.push({ file: n.id, riga: i + 1, problema: "possibili dati sensibili scritti nei log", gravita: "alta" });
        if (/WebView/.test(l) && /setJavaScriptEnabled\(true\)|javaScriptEnabled\s*=\s*true/.test(l)) res.android.push({ file: n.id, riga: i + 1, problema: "WebView con JavaScript attivo: controlla che carichi solo contenuti fidati", gravita: "media" });
        bang += (l.match(/!!/g) || []).length;
      });
      if (bang >= 5) res.android.push({ file: n.id, problema: `${bang} usi di "!!": ognuno è un possibile crash se il valore manca`, gravita: "bassa" });
    }

    // 6. file senza test
    const inn = new Map(g.nodes.map((n) => [n.id, []]));
    for (const e of g.edges) inn.get(e.to)?.push(e.from);
    const testBases = new Set(g.nodes.filter((n) => n.test).map((n) => path.basename(n.id).replace(/(Test|Tests|\.test|\.spec|_test)?\.[^.]+$/, "").toLowerCase()));
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    for (const n of g.nodes) {
      if (n.test || n.lines < 40 || /\.(kts)$|config|gradle|Theme|Color|Type\.kt|Dimens|R\.java/i.test(n.id)) continue;
      const hasDirect = inn.get(n.id).some((f) => byId.get(f)?.test);
      const base = path.basename(n.id).replace(/\.[^.]+$/, "").toLowerCase();
      if (!hasDirect && !testBases.has(base)) res.senzaTest.push({ file: n.id, righe: n.lines, usatoDa: inn.get(n.id).length });
    }
    res.senzaTest.sort((a, b) => b.usatoDa - a.usatoDa || b.righe - a.righe);
    res.copertura = { coperti: g.nodes.filter((n) => !n.test && n.lines >= 40).length - res.senzaTest.length, totali: g.nodes.filter((n) => !n.test && n.lines >= 40).length };

    // 7. TODO e FIXME
    for (const [id, t] of texts) t.split(/\r?\n/).forEach((l, i) => { const m = l.match(/\b(TODO|FIXME|HACK|XXX)\b[:\s]*(.{0,80})/); if (m) res.todo.push({ file: id, riga: i + 1, tipo: m[1], testo: m[2].trim() }); });

    res.cicli = ctx.groupCycles(g).length;
    res.fileEnormi = g.nodes.filter((n) => !n.test && n.lines > SQ.soglie(outDir).righe_file).map((n) => ({ file: n.id, righe: n.lines })).sort((a, b) => b.righe - a.righe);
    { const ign = ignorati(); if (ign.length) res.android = res.android.filter((a) => !(/^runBlocking/.test(a.problema) && isIgnorato(ign, "MP-RUNBLOCKING", a.file))); }
    res.dataControlli = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, "controlli.json"), JSON.stringify(res, null, 1));
    return res;
  }

  function stampaControlli(r, tutto) {
    const L = [];
    const sec = (titolo, arr, fmt, max = 6) => {
      if (tutto) max = Infinity;
      L.push(`\n## ${titolo} (${arr.length})`);
      if (!arr.length) { L.push("- nessuno"); return; }
      arr.slice(0, max).forEach((x) => L.push("- " + fmt(x)));
      if (arr.length > max) L.push(`- … altri ${arr.length - max} (vedi .mappa/controlli.json)`);
    };
    L.push("# Controlli automatici");
    L.push("Risultati indicativi, ricavati dal testo del codice: verifica sempre prima di cambiare qualcosa.");
    sec("🔐 Segreti scritti nel codice o nei file di configurazione", r.segreti, (x) => `${x.file}:${x.riga} — ${x.tipo} ${x.valore}${x.neiTest ? " (nei test)" : ""}`);
    sec("📱 Problemi Android e Kotlin", r.android, (x) => `[${x.gravita}] ${x.file}${x.riga ? ":" + x.riga : ""} — ${x.problema}`);
    sec("🧪 File importanti senza test", r.senzaTest, (x) => `${x.file} (${x.righe} righe, usato da ${x.usatoDa} file)`, 6);
    sec(`📏 Funzioni troppo lunghe (oltre ${SQ.soglie(outDir).righe_funzione} righe)`, r.funzioniLunghe, (x) => `${x.file}:${x.riga} ${x.nome} — ${x.righe} righe`);
    sec("🪆 Funzioni troppo annidate (5 o più livelli)", r.annidamenti, (x) => `${x.file}:${x.riga} ${x.nome} — ${x.livelli} livelli`, 5);
    sec(`📄 File enormi (oltre ${SQ.soglie(outDir).righe_file} righe)`, r.fileEnormi, (x) => `${x.file} — ${x.righe} righe`, 5);
    sec("♻️ Codice duplicato (blocchi di 8+ righe uguali)", r.duplicati, (locs) => locs.map((l) => `${l.file}:${l.riga}`).join("  =  "), 5);
    sec("🗑️ Codice probabilmente mai usato", r.inutilizzati, (x) => `${x.file}:${x.riga} ${x.tipo} ${x.nome}`);
    sec("🗑️ File interi mai usati", r.fileInutili, (x) => `${x.file} (${x.righe} righe)`, 5);
    sec("💬 Codice lasciato nei commenti", r.commentato, (x) => `${x.file}:${x.riga} — ${x.righe} righe`, 5);
    L.push(`
## 📦 Import mai usati (${r.importInutili.length})${r.importInutili.length ? " — elenco in .mappa/controlli.json" : ""}`);
    sec("📝 TODO / FIXME dimenticati", r.todo, (x) => `${x.file}:${x.riga} ${x.tipo} ${x.testo}`, 5);
    L.push(`\nCopertura indicativa: ${r.copertura.coperti} file su ${r.copertura.totali} hanno un test che li usa direttamente.`);
    console.log(L.join("\n"));
  }

  // Abbinamenti "tipo di problema → skill" scelti da Claude in base alle skill che l'utente ha (.mappa/skill.json).
  // Sono solo suggerimenti: un file assente o scritto male non deve mai bloccare niente.
  function abbinamenti() {
    const out = {};
    try {
      const j = JSON.parse(fs.readFileSync(path.join(outDir, "skill.json"), "utf8"));
      const nome = /^[A-Za-z0-9][\w.-]{0,60}(:[A-Za-z0-9][\w.-]{0,60})?$/;
      for (const [k, v] of Object.entries((j && j.regole) || {}))
        if (/^[A-Z]+-[\w-]+$/.test(k) && typeof v === "string" && nome.test(v)) out[k] = v;
    } catch {}
    return out;
  }

  // ------------------------------------------------------------ criticità da mostrare nella mappa
  // Ogni voce: file, riga, gravità (alta/media/bassa), cosa (in parole semplici), consiglio (come sistemarla),
  // chiedi (frase pronta da scrivere a Claude), area (per suggerire eventuali skill).
  function criticita(g, r, forza) {
    const out = [];
    let en = false;
    if (!forza) try { en = JSON.parse(fs.readFileSync(path.join(outDir, "impostazioni.json"), "utf8")).lingua === "en"; } catch {}
    const L = (it, eng) => (en ? eng : it);
    const TIPI = { classe: "class", funzione: "function", costante: "constant", variabile: "variable", interfaccia: "interface", tipo: "type", struttura: "struct", annotazione: "annotation", metodo: "method", alias: "alias" };
    const tipo = (k) => (en ? TIPI[k] || k : k);
    // ogni voce ha anche: regola (codice stabile, utile per filtri e CI), tecnico (descrizione da sviluppatore)
    // e chiediPro (richiesta asciutta per chi programma); "cosa", "consiglio" e "chiedi" sono la versione guidata
    const proAsk = (o) => en ? `/hustrail [${o.regola}] ${o.file ? o.file + (o.riga ? ":" + o.riga : "") : ""} — ${o.tecnico}. Check it; if confirmed, make a minimal fix (backup, build, test) and report the diff.` : `/hustrail [${o.regola}] ${o.file ? o.file + (o.riga ? ":" + o.riga : "") : ""} — ${o.tecnico}. Verifica; se confermato, correggi in modo minimo (salva, build, test) e riporta il diff.`;
    const ign = ignorati();
    // dove sta il file: il consiglio e il modo di provare cambiano tra app Android, server e test
    const isServer = (f) => /(^|\/)(server|backend|api)\//i.test(f) || /\/(routes?|rotte)\//i.test(f);
    // prima il tipo riconosciuto dai file di progetto; il percorso serve solo quando non c'è
    const isAndroid = (f) => {
      const t = TIPO.tipoDi(g.componenti, f);
      if (t && t !== "java") return /-android$/.test(t);
      return !isServer(f) && /(^|\/)(android|app)\/|src\/(main|debug|release)\/(java|kotlin)|AndroidManifest\.xml$/i.test(f);
    };
    // collega la criticità alla skill giusta, solo se già installata (utente o progetto): non si propone mai di installarne
    const haSkill = new Map();
    const installata = (n) => {
      if (!haSkill.has(n)) haSkill.set(n, [os.homedir(), root].some((b) => fs.existsSync(path.join(b, ".claude", "skills", n, "SKILL.md"))));
      return haSkill.get(n);
    };
    const pochiTest = !!(r.copertura && r.copertura.totali && r.copertura.coperti / r.copertura.totali < 0.15);
    const skillPer = (o) => {
      const reg = o.regola || "";
      if (!isAndroid(o.file || "")) return null; // le skill collegate sono tutte per app Android
      let n = null;
      if (reg === "MP-EXPORTED" || (/^LINT-/.test(reg) && /Exported|Receiver|Intent/.test(reg))) n = "android-intent-security";
      else if (/^LINT-.*Permission/.test(reg)) n = "android-permissions-security";
      else if (reg === "MP-RUNBLOCKING") n = "anr-audit-and-fix";
      else if (reg === "MP-NO-TEST" && pochiTest) n = "testing-setup";
      return n && installata(n) ? n : null;
    };
    const add = (o) => {
      if (o.regola && isIgnorato(ign, o.regola, o.file)) return;
      if (!o.regola) return out.push(o);
      // impronta stabile: resta uguale se il problema si sposta di riga (serve a "solo problemi nuovi" e a "salta")
      const rigaTesto = o.riga && o.regola !== "MP-UNUSED-IMPORT" ? (read(o.file).split(/\r?\n/)[o.riga - 1] || "").trim() : "";
      const impronta = crypto.createHash("sha1").update([o.regola, o.file || "", rigaTesto, String(o.tecnico).replace(/\d+/g, "")].join("|")).digest("hex").slice(0, 10);
      const skill = skillPer(o);
      const coda = skill ? L(` Usa la skill ${skill} per verificare e correggere.`, ` Use the ${skill} skill to check and fix it.`) : "";
      out.push({ ...o, impronta, ...(skill ? { skill } : {}), chiedi: o.chiedi + coda, chiediPro: proAsk(o) + coda });
    };
    const dove = (f, riga) => "`" + f + "`" + (riga ? L(" riga ", " line ") + riga : "");
    const prova = (f) => isServer(f) ? L("dimmi come verificare che il server funzioni ancora", "tell me how to check the server still works")
      : isAndroid(f) ? L("dimmi come provarlo sul telefono, passo per passo", "tell me how to try it on the phone, step by step") : L("dimmi come verificare che funzioni ancora", "tell me how to check it still works");
    // schema unico: comando della skill, dove, problema, verifica prima, correzione minima e sicura, come provarla
    const frase = (f, problema, verifica, correzione, extra = "") =>
      L(`/hustrail ${problema} ${verifica} Se è un problema vero, ${correzione}: fallo con copia di sicurezza, senza cambiare altro, poi esegui build e test${extra} e ${prova(f)}. Se invece va bene così, spiegami perché e non toccare niente.`, `/hustrail ${problema} ${verifica} If it is a real problem, ${correzione}: back up first, change nothing else, then run build and tests${extra} and ${prova(f)}. If it is fine as it is, explain why and do not touch anything.`);

    for (const x of r.segreti) add({ file: x.file, riga: x.riga, gravita: x.neiTest ? "bassa" : "alta", area: "sicurezza",
      regola: "MP-SECRET", tecnico: `${x.tipo} hard-coded${x.neiTest ? L(" in un test", " in a test") : ""} ${L("(valore mascherato)", "(value masked)")}`,
      cosa: L(`Una chiave o password (${x.tipo}) è scritta nel codice${x.neiTest ? " dei test" : ""}: chi vede il codice può usarla.`, `A key or password (${x.tipo}) is written in the ${x.neiTest ? "test " : ""}code: anyone who sees the code can use it.`),
      consiglio: x.neiTest ? L("Se è una chiave vera, sostituiscila con un valore finto.", "If it is a real key, replace it with a fake value.") : L("Spostala fuori dal codice (local.properties o variabili d'ambiente, esclusi da git) e, se è già finita online, rigenerala.", "Move it out of the code (local.properties or environment variables, ignored by git) and, if it already went online, rotate it."),
      chiedi: en ? `/hustrail In ${dove(x.file, x.riga)} there is a key or password (${x.tipo}). Never repeat its value in the chat. Check whether it is real. If it is, propose where to move it outside the code, apply it after my yes with a backup, build and tests, and tell me whether it must be rotated.` : x.neiTest
        ? `/hustrail In ${dove(x.file, x.riga)} c'è una chiave o password (${x.tipo}) dentro un test. Non ripetere il valore in chat. Verifica se è una chiave vera o un valore finto: se è vera, sostituiscila con un valore finto con copia di sicurezza ed esegui i test; se è finta, dimmelo e non toccare niente.`
        : `/hustrail In ${dove(x.file, x.riga)} c'è una chiave o password (${x.tipo}) scritta nel codice. Non ripetere mai il valore in chat. Verifica se è una chiave vera. Se lo è, proponimi dove spostarla fuori dal codice (local.properties o variabili d'ambiente, esclusi da git) e applicalo dopo il mio sì, con copia di sicurezza, build e test. Dimmi anche se è già finita in un commit o online e se va rigenerata.` });

    for (const x of r.web.slice(0, 80)) {
      const [g2, cosa, consiglio, tecnico] = en ? [WEB.TESTI[x.id][0], ...WEB.TESTI_EN[x.id]] : WEB.TESTI[x.id];
      add({ file: x.file, riga: x.riga, gravita: x.grave ? "alta" : g2, area: "sicurezza", regola: "MP-WEB-" + x.id, tecnico, cosa, consiglio,
        chiedi: frase(x.file, `In ${dove(x.file, x.riga)}: ${cosa}`, L("Verifica da dove arriva il valore e se è davvero un rischio.", "Check where the value comes from and whether it is a real risk."), consiglio.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())) });
    }

    // problemi Android/Kotlin: testo semplice, consiglio e richiesta adatti al posto in cui stanno
    const AND = [
      { id: "CLEARTEXT", re: /cifrato/, g: "alta", area: "sicurezza", cosa: () => "Il traffico http non cifrato è permesso: i dati possono essere letti da chi è sulla stessa rete.",
        cons: () => "Usa solo https, oppure consenti http solo per indirizzi precisi con la configurazione di sicurezza di rete.",
        ver: "Verifica quali indirizzi http usa davvero l'app.", corr: "togli usesCleartextTraffic e usa https, oppure consenti http solo per gli indirizzi necessari" },
      { id: "EXPORTED", re: /esportato/, g: "media", area: "sicurezza", cosa: () => "Una parte dell'app può essere aperta da altre app installate sul telefono.",
        cons: () => "Metti android:exported=\"false\" se non serve, oppure proteggila con un permesso.",
        ver: "Verifica se questo componente deve davvero poter essere aperto da altre app.", corr: "metti android:exported=\"false\", oppure proteggilo con un permesso se deve restare aperto" },
      { id: "ALLOW-BACKUP", re: /backup/, g: "media", area: "sicurezza", cosa: () => "Il backup automatico può copiare i dati dell'app nel cloud di Google.",
        cons: () => "Escludi i dati sensibili con le regole di backup, oppure disattiva allowBackup.",
        ver: "Verifica quali dati verrebbero copiati nel backup e spiegami cosa cambia per chi cambia telefono.", corr: "escludi i dati sensibili con le regole di backup o disattiva allowBackup" },
      { id: "GLOBALSCOPE", re: /GlobalScope/, g: "media", area: "kotlin",
        cosa: (f) => isServer(f) ? "Un lavoro in background che il server non ferma quando si spegne." : "Un lavoro in background che non si ferma mai, anche quando chiudi la schermata.",
        cons: (f) => isServer(f) ? "Usa uno scope legato all'applicazione del server, che si chiude allo spegnimento." : "Usa viewModelScope o lifecycleScope, che si fermano da soli.",
        ver: "Verifica cosa fa quel lavoro e quando dovrebbe fermarsi.",
        corr: (f) => isServer(f) ? "sostituisci GlobalScope con uno scope legato all'applicazione del server" : "sostituisci GlobalScope con viewModelScope o lifecycleScope" },
      { id: "RUNBLOCKING", re: /runBlocking/, g: "media", area: "kotlin",
        cosa: (f) => isServer(f) ? "Una richiesta al server resta bloccata finché un'operazione finisce: con più utenti il server rallenta." : "Blocca l'app finché un'operazione finisce: l'app può sembrare congelata.",
        cons: (f) => isServer(f) ? "Nelle rotte del server il codice è già sospendibile: di solito basta togliere runBlocking. Nella funzione main di avvio può andare bene." : "Trasforma la funzione in suspend e chiamala da una coroutine.",
        ver: (f) => isServer(f) ? "Verifica se è dentro una rotta (allora blocca le richieste) o nella funzione main di avvio (dove di solito va bene)." : "Verifica se gira sul thread principale dell'app.",
        corr: (f) => isServer(f) ? "togli runBlocking e usa direttamente le funzioni suspend" : "trasforma la funzione in suspend e chiamala da una coroutine" },
      { id: "LOG-PII", re: /log/, g: "alta", area: "sicurezza", cosa: (f) => isServer(f) ? "Dati personali o sensibili finiscono nei log del server." : "Dati personali o sensibili finiscono nei log del telefono.",
        cons: () => "Togli i dati personali dai log, o limita quei log alle versioni di debug.",
        ver: "Verifica quali dati finiscono davvero nel log.", corr: "togli i dati personali dal log o limitalo alle versioni di debug" },
      { id: "WEBVIEW-JS", re: /WebView/, g: "media", area: "sicurezza", cosa: () => "Una pagina web dentro l'app può eseguire codice.",
        cons: () => "Carica solo pagine tue o fidate, oppure disattiva JavaScript.",
        ver: "Verifica quali pagine carica la WebView: se sono solo tue o locali va bene.", corr: "disattiva JavaScript o limita gli indirizzi che la WebView può aprire" },
      { id: "NOTNULL-ASSERT", re: /!!/, g: "bassa", area: "kotlin", cosa: () => "Ci sono punti dove l'app si chiude se un valore manca.",
        cons: () => "Gestisci il caso del valore mancante (?:, ?.let o un messaggio) dove può succedere davvero.",
        ver: "Trova quali di questi \"!!\" possono davvero incontrare un valore mancante.", corr: "gestisci il valore mancante solo in quei punti (con ?:, ?.let o un messaggio all'utente), lasciando gli altri" },
    ];
    // inglese: [cosa, consiglio, verifica, correzione, tecnico]
    const AND_EN = {
      CLEARTEXT: ["Unencrypted http traffic is allowed: data can be read by anyone on the same network.", "Use https only, or allow http just for specific hosts with a network security config.", "Check which http addresses the app really uses.", "remove usesCleartextTraffic and use https, or allow http only for the hosts that need it", "unencrypted (http) traffic allowed"],
      EXPORTED: ["Part of the app can be opened by other apps installed on the phone.", "Set android:exported=\"false\" if not needed, or protect it with a permission.", "Check whether this component really must be reachable by other apps.", "set android:exported=\"false\", or protect it with a permission if it must stay open", "exported component without permission: other apps can start it"],
      "ALLOW-BACKUP": ["Automatic backup can copy the app data to Google's cloud.", "Exclude sensitive data with backup rules, or turn allowBackup off.", "Check which data would be copied and explain what changes for someone switching phones.", "exclude sensitive data with backup rules or turn allowBackup off", "allowBackup enabled"],
      GLOBALSCOPE: ["A background job that never stops, even after you close the screen.", "Use viewModelScope or lifecycleScope, which stop by themselves.", "Check what that job does and when it should stop.", "replace GlobalScope with viewModelScope or lifecycleScope", "GlobalScope: coroutine with no lifecycle"],
      RUNBLOCKING: ["It freezes the app until an operation ends: the app can look stuck.", "Make the function suspend and call it from a coroutine.", "Check whether it runs on the app's main thread.", "make the function suspend and call it from a coroutine", "runBlocking: blocks the thread until it ends"],
      "LOG-PII": ["Personal or sensitive data ends up in the logs.", "Remove personal data from logs, or keep those logs in debug builds only.", "Check which data really ends up in the log.", "remove personal data from the log or limit it to debug builds", "possible personal data in logs"],
      "WEBVIEW-JS": ["A web page inside the app can run code.", "Load only your own or trusted pages, or disable JavaScript.", "Check which pages the WebView loads: if only local or yours, it is fine.", "disable JavaScript or limit the addresses the WebView can open", "WebView with JavaScript enabled"],
      "NOTNULL-ASSERT": ["There are places where the app closes if a value is missing.", "Handle the missing value (?:, ?.let or a message) where it can really happen.", "Find which of these \"!!\" can really meet a missing value.", "handle the missing value only there (with ?:, ?.let or a message to the user)", "!! assertions"],
    };
    const AND_SERVER = {
      GLOBALSCOPE: ["A background job the server does not stop when shutting down.", "Use a scope tied to the server application, closed on shutdown.", "Check what that job does and when it should stop.", "replace GlobalScope with a scope tied to the server application"],
      RUNBLOCKING: ["A server request stays blocked until an operation ends: with more users the server slows down.", "In server routes the code is already suspending: usually removing runBlocking is enough. In the startup main it can be fine.", "Check whether it is inside a route (then it blocks requests) or in the startup main (usually fine).", "remove runBlocking and call the suspend functions directly"],
    };
    const val = (v, f) => (typeof v === "function" ? v(f) : v);
    for (const x of r.android) {
      const a = AND.find((d) => d.re.test(x.problema));
      if (!a) { add({ file: x.file, riga: x.riga, gravita: x.gravita || "media", area: "kotlin", regola: "MP-ANDROID", tecnico: x.problema, cosa: x.problema, consiglio: L("Verifica e correggi.", "Check and fix."),
        chiedi: frase(x.file, `In ${dove(x.file, x.riga)} ${L("la mappa segnala", "the map reports")}: ${x.problema}.`, L("Verifica se è davvero un problema e spiegamelo in parole semplici.", "Check whether it is really a problem and explain it in plain words."), L("correggilo nel modo più piccolo possibile", "fix it with the smallest possible change")) }); continue; }
      if (en) {
        const e = AND_EN[a.id], v = (isServer(x.file) && AND_SERVER[a.id]) || e;
        add({ file: x.file, riga: x.riga, gravita: x.gravita || a.g, area: a.area, regola: "MP-" + a.id, tecnico: e[4] + (isServer(x.file) ? " [server]" : ""), cosa: v[0], consiglio: v[1],
          chiedi: frase(x.file, `In ${dove(x.file, x.riga)}: ${v[0].replace(/\.$/, "")}.`, v[2], v[3]) });
        continue;
      }
      add({ file: x.file, riga: x.riga, gravita: x.gravita || a.g, area: a.area, regola: "MP-" + a.id, tecnico: x.problema + (isServer(x.file) ? " [server]" : ""), cosa: val(a.cosa, x.file), consiglio: val(a.cons, x.file),
        chiedi: frase(x.file, `In ${dove(x.file, x.riga)}: ${val(a.cosa, x.file).replace(/\.$/, "")}.`, val(a.ver, x.file), val(a.corr, x.file)) });
    }

    for (const x of r.funzioniLunghe.slice(0, 40)) add({ file: x.file, riga: x.riga, gravita: x.righe > 150 ? "media" : "bassa", area: /Screen|Schermata|Composable/.test(x.nome + x.file) ? "compose" : "refactoring",
      regola: "MP-LONG-FUNCTION", tecnico: x.nome + "(): " + x.righe + L(` righe (soglia ${SQ.soglie(outDir).righe_funzione})`, ` lines (limit ${SQ.soglie(outDir).righe_funzione})`),
      cosa: L(`La funzione ${x.nome} è lunga ${x.righe} righe: difficile da capire e facile da rompere.`, `Function ${x.nome} is ${x.righe} lines long: hard to understand and easy to break.`),
      consiglio: L("Dividila in funzioni più piccole, ognuna con un nome che dica cosa fa.", "Split it into smaller functions, each with a name that says what it does."),
      chiedi: frase(x.file, L(`In ${dove(x.file, x.riga)} la funzione \`${x.nome}\` è lunga ${x.righe} righe.`, `In ${dove(x.file, x.riga)} function \`${x.nome}\` is ${x.righe} lines long.`), L("Verifica se conviene dividerla e spiegami perché.", "Check whether it is worth splitting and explain why."),
        L("prima scrivi un test che fissi cosa fa oggi (se manca), poi dividila in funzioni più piccole con nomi chiari senza cambiare il comportamento", "first write a test pinning what it does today (if missing), then split it into smaller, clearly named functions without changing behaviour")) });
    for (const x of r.annidamenti.slice(0, 20)) add({ file: x.file, riga: x.riga, gravita: "bassa", area: "refactoring",
      regola: "MP-DEEP-NESTING", tecnico: x.nome + "(): " + x.livelli + L(" livelli di annidamento", " levels of nesting"),
      cosa: L(`In ${x.nome} ci sono ${x.livelli} livelli di blocchi uno dentro l'altro.`, `${x.nome} has ${x.livelli} blocks nested inside each other.`), consiglio: L("Esci prima dai casi semplici (return anticipato) ed estrai i blocchi interni in funzioni.", "Return early for simple cases and move inner blocks into functions."),
      chiedi: frase(x.file, L(`In ${dove(x.file, x.riga)} la funzione \`${x.nome}\` ha ${x.livelli} livelli di blocchi uno dentro l'altro.`, `In ${dove(x.file, x.riga)} function \`${x.nome}\` has ${x.livelli} levels of nested blocks.`),
        L("Verifica se si può rendere più leggibile con uscite anticipate (return) o estraendo i blocchi interni in funzioni con nomi chiari.", "Check whether early returns or clearly named helper functions would make it easier to read."),
        L("prima scrivi un test che fissi cosa fa oggi (se manca), poi semplificala senza cambiare il comportamento", "first write a test pinning what it does today (if missing), then simplify it without changing behaviour")) });
    for (const x of r.fileEnormi.slice(0, 15)) add({ file: x.file, gravita: x.righe > 1000 ? "media" : "bassa", area: "architettura",
      regola: "MP-LARGE-FILE", tecnico: x.righe + L(` righe (soglia ${SQ.soglie(outDir).righe_file})`, ` lines (limit ${SQ.soglie(outDir).righe_file})`),
      cosa: L(`Il file ha ${x.righe} righe: fa troppe cose insieme.`, `The file has ${x.righe} lines: it does too many things.`), consiglio: L("Dividilo per responsabilità: una schermata, una classe o un argomento per file.", "Split it by responsibility: one screen, class or topic per file."),
      chiedi: en ? `/hustrail File ${dove(x.file)} has ${x.righe} lines. Use \`zona\` to see who uses it and propose how to split it by topic. Show me the plan before touching code. After my yes, apply it one file at a time with a backup, build and tests after each step, and ${prova(x.file)}.` : `/hustrail Il file ${dove(x.file)} ha ${x.righe} righe. Usa \`zona\` per vedere chi lo usa e proponimi come dividerlo in file più piccoli, uno per argomento. Mostrami il piano prima di toccare il codice. Dopo il mio sì, applicalo un file alla volta con copia di sicurezza, build e test dopo ogni passo, e ${prova(x.file)}.` });
    for (const locs of r.duplicati.slice(0, 20)) {
      const elenco = locs.map((o) => dove(o.file, o.riga)).join(", ");
      for (const l of locs) add({ file: l.file, riga: l.riga, gravita: "bassa", area: "refactoring",
        regola: "MP-DUPLICATE", tecnico: L("blocco di 8+ righe duplicato in ", "8+ line block duplicated in ") + locs.filter((o) => o !== l).map((o) => o.file + ":" + o.riga).join(", "),
        cosa: L("Questo blocco è copiato anche altrove: se correggi un errore qui, resta nell'altra copia.", "This block is copied elsewhere too: fix a bug here and it stays in the other copy."),
        consiglio: L("Unisci le copie in una funzione comune. Altre copie: ", "Merge the copies into one shared function. Other copies: ") + locs.filter((o) => o !== l).map((o) => o.file + ":" + o.riga).join(", "),
        chiedi: frase(l.file, L(`Lo stesso blocco di codice (almeno 8 righe) è copiato in: ${elenco}.`, `The same block of code (8+ lines) is copied in: ${elenco}.`), L("Verifica che le copie facciano davvero la stessa cosa.", "Check the copies really do the same thing."),
          L("uniscile in una funzione comune usata da tutti questi punti", "merge them into one function used by all those places")) });
    }
    for (const x of r.inutilizzati.slice(0, 30)) add({ file: x.file, riga: x.riga, gravita: "bassa", area: "pulizia",
      regola: "MP-UNUSED-SYMBOL", tecnico: tipo(x.tipo) + " " + x.nome + L(" senza riferimenti (analisi testuale, commenti esclusi)", " has no references (text analysis, comments excluded)"),
      cosa: L(`${x.tipo} ${x.nome} sembra non essere mai usato.${x.sicuro === false ? " Da controllare: è visibile da fuori e può essere richiamato in modi che la mappa non vede." : ""}`, `${tipo(x.tipo)} ${x.nome} seems never used.${x.sicuro === false ? " Check first: it is visible from outside and may be called in ways the map cannot see." : ""}`), consiglio: L("Controlla con chi-usa e, se è davvero inutile, toglilo (con copia di sicurezza).", "Check with chi-usa and, if really unused, remove it (with a backup)."),
      chiedi: frase(x.file, L(`In ${dove(x.file, x.riga)} ${x.tipo} \`${x.nome}\` sembra non essere mai usato.`, `In ${dove(x.file, x.riga)} ${tipo(x.tipo)} \`${x.nome}\` seems never used.`),
        L("Verifica con `chi-usa` e cercando anche nei file xml, nelle risorse e nei test.", "Check with `chi-usa` and also search xml files, resources and tests."), L("toglilo", "remove it")) });
    for (const x of r.senzaTest.filter((t) => t.usatoDa >= 3).slice(0, 15)) add({ file: x.file, gravita: "bassa", area: "test",
      regola: "MP-NO-TEST", tecnico: L("nessun test diretto, fan-in ", "no direct test, fan-in ") + x.usatoDa + ", " + x.righe + L(" righe", " lines"),
      cosa: L(`Questo file è usato da ${x.usatoDa} parti dell'app ma nessun test lo controlla.`, `This file is used by ${x.usatoDa} parts of the project but no test checks it.`), consiglio: L("Aggiungi un test sul comportamento principale: ti avvisa se una modifica futura lo rompe.", "Add a test for its main behaviour: it warns you if a future change breaks it."),
      chiedi: en ? `/hustrail File ${dove(x.file)} is used by ${x.usatoDa} parts of the project but no test checks it. Read it and tell me in plain words the 2 or 3 most important behaviours to protect. Then write a test for each without changing the file, run them and report. If a test finds a bug, explain it and do not fix it without my yes.` : `/hustrail Il file ${dove(x.file)} è usato da ${x.usatoDa} parti dell'app ma nessun test lo controlla. Leggilo e dimmi in parole semplici i 2 o 3 comportamenti più importanti da proteggere. Poi scrivi un test per ciascuno senza modificare il file, esegui i test e dimmi il risultato. Se un test trova un errore, spiegamelo e non correggerlo senza il mio sì.` });

    // risultati dell'analisi precisa (compilatore Kotlin e Android Lint), se è stata fatta dopo l'ultima modifica
    let pr = null;
    try { pr = JSON.parse(fs.readFileSync(path.join(outDir, "precisa.json"), "utf8")); } catch {}
    if (pr && (pr.compilatore || pr.lint)) {
      const tr = (m) => m.replace(/'([^']*)'/g, "«$1»");
      for (const x of (pr.compilatore || []).filter((x) => !x.file.startsWith("..")).slice(0, 150)) {
        const msg = x.messaggio;
        let o;
        if (/is never used|is unused|never been used/i.test(msg)) o = { gravita: "bassa", area: "pulizia", cosa: L("Codice mai usato: ", "Unused code: ") + tr(msg) + ".", consiglio: L("Toglilo: il compilatore conferma che non serve.", "Remove it: the compiler confirms it is not needed.") };
        else if (/deprecat/i.test(msg)) o = { gravita: "media", area: "kotlin", cosa: L("Usa qualcosa di vecchio, che in futuro potrebbe smettere di funzionare: ", "Uses something old that may stop working: ") + tr(msg) + ".", consiglio: L("Passa alla versione nuova indicata da Android Studio (di solito c'è una sostituzione suggerita).", "Move to the replacement Android Studio suggests.") };
        else if (/unnecessary|always (true|false|null)|no cast needed|redundant|useless/i.test(msg)) o = { gravita: "bassa", area: "pulizia", cosa: L("Codice superfluo: ", "Redundant code: ") + tr(msg) + ".", consiglio: L("Semplificalo: il compilatore sa già il risultato.", "Simplify it: the compiler already knows the result.") };
        else if (/unchecked cast|might be null|nullable/i.test(msg)) o = { gravita: "media", area: "kotlin", cosa: L("Possibile crash: ", "Possible crash: ") + tr(msg) + ".", consiglio: L("Gestisci il caso in cui il valore manca o è di un altro tipo.", "Handle the case where the value is missing or of another type.") };
        else o = { gravita: "bassa", area: "kotlin", cosa: L("Il compilatore segnala: ", "The compiler reports: ") + tr(msg) + ".", consiglio: L("Leggi l'avviso in Android Studio e correggilo se è facile.", "Read the warning in Android Studio and fix it if easy.") };
        add({ file: x.file, riga: x.riga, ...o, confermato: L("compilatore Kotlin", "Kotlin compiler"), regola: "KOTLIN-WARNING", tecnico: msg,
          chiedi: frase(x.file, L(`In ${dove(x.file, x.riga)} il compilatore Kotlin avvisa: "${msg}".`, `In ${dove(x.file, x.riga)} the Kotlin compiler warns: "${msg}".`), L("Spiegami in parole semplici cosa vuol dire.", "Explain in plain words what it means."), L("correggilo nel modo più piccolo possibile", "fix it with the smallest possible change")) });
      }
      const CAT = { Security: ["sicurezza", "Sicurezza"], Correctness: ["kotlin", "Possibile errore"], Performance: ["kotlin", "Lentezza"], Usability: ["compose", "Usabilità"], Accessibility: ["compose", "Accessibilità"], Internationalization: ["compose", "Traduzioni"], "Correctness:Messages": ["compose", "Testi"], Interoperability: ["kotlin", "Compatibilità"], Productivity: ["kotlin", "Codice"] };
      // solo file del progetto: le segnalazioni dentro librerie esterne non si possono correggere qui
      const lint = (pr.lint || []).filter((x) => !(x.file || "").startsWith("..") && !/\.(jar|aar|klib)$/.test(x.file || "") && !/^(Typos|GradleDependency|NewerVersionAvailable|AndroidGradlePluginVersion)$/.test(x.id));
      for (const x of lint.slice(0, 150)) {
        const cat = CAT[x.categoria] || ["kotlin", x.categoria || "Lint"];
        const unused = /^Unused/.test(x.id);
        const CAT_EN = { Sicurezza: "Security", "Possibile errore": "Possible error", Lentezza: "Performance", "Usabilità": "Usability", "Accessibilità": "Accessibility", Traduzioni: "Translations", Testi: "Texts", "Compatibilità": "Compatibility", Codice: "Code" };
        const gravita = /Fatal|Error/.test(x.gravita) ? (x.categoria === "Security" ? "alta" : "media") : x.categoria === "Security" ? "media" : "bassa";
        add({ file: x.file || "", riga: x.riga, gravita, area: unused ? "pulizia" : cat[0], confermato: "Android Lint",
          regola: "LINT-" + x.id, tecnico: x.id + " (" + x.gravita + ", " + x.categoria + "): " + x.messaggio,
          cosa: `${unused ? L("Risorsa mai usata", "Unused resource") : (en && CAT_EN[cat[1]]) || cat[1]} (${x.id}): ${x.messaggio}`,
          consiglio: unused ? L("Toglila: Android Lint conferma che non viene usata.", "Remove it: Android Lint confirms it is unused.") : L("Android Studio mostra la spiegazione completa: passa il mouse sul punto segnalato.", "Android Studio shows the full explanation: hover over the highlighted spot."),
          chiedi: frase(x.file || "", L(`Android Lint segnala ${x.id} in ${dove(x.file || "progetto", x.riga)}: "${x.messaggio}".`, `Android Lint reports ${x.id} in ${dove(x.file || "project", x.riga)}: "${x.messaggio}".`), L("Spiegami in parole semplici cosa vuol dire e se è importante per la mia app.", "Explain in plain words what it means and whether it matters for my app."), unused ? L("toglila", "remove it") : L("correggilo nel modo più piccolo possibile", "fix it with the smallest possible change")) });
      }
    }

    // codice che non serve: file interi, codice nei commenti, import inutili
    for (const x of r.fileInutili || []) add({ file: x.file, gravita: "bassa", area: "pulizia",
      regola: "MP-DEAD-FILE", tecnico: L("nessun import in ingresso e tutti i simboli senza riferimenti (", "no incoming imports and no symbol is referenced (") + x.righe + L(" righe)", " lines)"),
      cosa: L(`Tutto il file (${x.righe} righe) sembra non essere mai usato: nessuna parte dell'app lo richiama.`, `The whole file (${x.righe} lines) seems never used: nothing in the project calls it.`),
      consiglio: L("Verifica che non serva (anche da risorse, manifest o riflessione) e, se è così, eliminalo con copia di sicurezza.", "Check it is not needed (also by resources, manifest or reflection), then delete it with a backup."),
      chiedi: frase(x.file, L(`Il file ${dove(x.file)} (${x.righe} righe: ${x.simboli.slice(0, 5).join(", ")}) sembra non essere mai usato.`, `File ${dove(x.file)} (${x.righe} lines: ${x.simboli.slice(0, 5).join(", ")}) seems never used.`),
        L("Verifica con `chi-usa` su ognuno dei suoi nomi e cercando nel manifest, nelle risorse e nei file di configurazione.", "Check with `chi-usa` on each of its names and search the manifest, resources and config files."), L("elimina il file", "delete the file")) });
    for (const x of r.commentato || []) add({ file: x.file, riga: x.riga, gravita: "bassa", area: "pulizia",
      regola: "MP-COMMENTED-CODE", tecnico: x.righe + L(" righe di codice commentato", " lines of commented-out code"),
      cosa: L(`${x.righe} righe di codice lasciate dentro un commento: non vengono eseguite e confondono chi legge.`, `${x.righe} lines of code left inside a comment: they never run and confuse readers.`),
      consiglio: L("Se non servono più, toglile: se un giorno servissero, git le conserva nella storia.", "If no longer needed, remove them: git keeps them in history."),
      chiedi: frase(x.file, L(`In ${dove(x.file, x.riga)} ci sono ${x.righe} righe di codice lasciate dentro un commento.`, `In ${dove(x.file, x.riga)} there are ${x.righe} lines of code inside a comment.`),
        L("Verifica se sono appunti utili o codice vecchio.", "Check whether they are useful notes or old code."), L("togli il codice commentato (se sono appunti utili, lasciali)", "remove the commented-out code (keep useful notes)")) });
    const impPerFile = new Map();
    for (const x of r.importInutili || []) { if (!impPerFile.has(x.file)) impPerFile.set(x.file, []); impPerFile.get(x.file).push(x); }
    for (const [f, list] of impPerFile) add({ file: f, riga: list[0].riga, gravita: "bassa", area: "pulizia",
      regola: "MP-UNUSED-IMPORT", tecnico: L("import inutilizzati: ", "unused imports: ") + list.map((x) => x.nome + ":" + x.riga).join(", "),
      cosa: `${list.length} ${L("import non usati", "unused imports")} (${list.map((x) => x.nome).slice(0, 4).join(", ")}${list.length > 4 ? "…" : ""}).`,
      consiglio: L("Toglili: non cambiano il funzionamento, rendono il file più pulito. Android Studio lo fa con Code → Optimize Imports.", "Remove them: behaviour does not change and the file gets cleaner. Your editor can do it (Optimize/Organize Imports)."),
      chiedi: frase(f, `In ${dove(f)} ${L("ci sono import non usati", "there are unused imports")}: ${list.map((x) => x.nome + L(" (riga ", " (line ") + x.riga + ")").join(", ")}.`,
        L("Verifica che non siano usati davvero.", "Check they are really unused."), L("toglili", "remove them")) });

    // proposta di pulizia generale
    const pz = { simboli: r.inutilizzati.length, file: (r.fileInutili || []).length, commentati: (r.commentato || []).length,
      importInutili: (r.importInutili || []).length, duplicati: r.duplicati.length };
    pz.righe = (r.fileInutili || []).reduce((s, x) => s + x.righe, 0) + (r.commentato || []).reduce((s, x) => s + x.righe, 0) + pz.importInutili;
    pz.totale = pz.simboli + pz.file + pz.commentati + pz.importInutili;
    pz.chiedi = en ? `/hustrail Clean up unused code, starting from the results of \`controlla\` (unused code, unused files, commented-out code, unused imports). First check each item and show me the list split into "safe" and "to check", without touching anything. After my yes, remove in small groups with a backup, build and tests after each group; if something breaks, restore that group and tell me. Do not merge duplicates or change behaviour. At the end run \`pagella\` and tell me how many lines we removed.` : `/hustrail Fai una pulizia del codice che non serve, partendo dai risultati di \`controlla\` (codice mai usato, file interi mai usati, codice lasciato nei commenti, import inutili). Prima verifica ogni elemento e mostrami l'elenco di cosa togliere, diviso in "sicuro" e "da controllare", senza toccare niente. Dopo il mio sì, togli a piccoli gruppi (un gruppo per argomento) con copia di sicurezza, build e test dopo ogni gruppo; se qualcosa si rompe, ripristina quel gruppo e dimmelo. Non unire codice duplicato e non cambiare il comportamento: solo togliere ciò che non serve. Alla fine rilancia \`pagella\` e dimmi quante righe abbiamo tolto.`;

    // problemi di architettura (riguardano tutta l'app)
    const arch = [];
    for (const c of ctx.groupCycles(g)) arch.push({ gravita: "media", area: "architettura", gruppi: c,
      regola: "MP-CYCLE", tecnico: L("ciclo di dipendenze tra package: ", "dependency cycle between packages: ") + c.join(" ↔ "),
      chiediPro: en ? "/hustrail [MP-CYCLE] " + c.join(" ↔ ") + ": list the imports closing the cycle, propose the smallest inversion, apply after approval with backup/build/test and add the rule to regole.json." : "/hustrail [MP-CYCLE] " + c.join(" ↔ ") + ": elenca gli import che chiudono il ciclo (spiega/percorso), proponi l'inversione minima (interfacce nel layer inferiore o spostamento di classi), applica dopo approvazione con salva/build/test e aggiungi la regola in regole.json.",
      cosa: L(`Le parti ${c.join(", ")} si usano a vicenda in cerchio: cambiarne una può rompere le altre.`, `Parts ${c.join(", ")} use each other in a circle: changing one can break the others.`),
      consiglio: L("Decidi una direzione (schermate → logica → dati) e sposta le classi che la contraddicono; poi fissala in regole.json.", "Pick a direction (screens → logic → data), move the classes that break it, then lock it in regole.json."),
      chiedi: en ? `/hustrail Parts ${c.join(", ")} use each other in a circle. Show me which imports create the cycle and propose a plan to break it step by step, screens → logic → data. Do not touch code until I approve; then apply one step at a time with backup, build and tests, and finally propose the regole.json rules.` : `/hustrail Le parti ${c.join(", ")} si usano a vicenda in cerchio. Mostrami quali import creano il ciclo e proponimi un piano per romperlo, un passo alla volta, nella direzione schermate → logica → dati. Non toccare il codice finché non approvo il piano; poi applica un passo alla volta con copia di sicurezza, build e test dopo ognuno, e alla fine proponimi le regole in regole.json perché non si ripresenti.` });
    const ord = { alta: 0, media: 1, bassa: 2 };
    out.sort((a, b) => ord[a.gravita] - ord[b.gravita]);
    // le impronte si calcolano sempre sul testo italiano: cambiando lingua restano le stesse ("solo nuovi", "Fatto/Salta")
    if (en) { const base = criticita(g, r, "it"); out.forEach((o, i) => { if (o.impronta) o.impronta = base.file[i].impronta; }); }
    return { file: out, architettura: arch, pulizia: pz, skillMap: abbinamenti() };
  }

  // ------------------------------------------------------------ SARIF 2.1.0 (GitHub code scanning, CI)
  function sarif(crit) {
    const level = { alta: "error", media: "warning", bassa: "note" };
    const items = [...crit.file, ...crit.architettura].filter((c) => c.regola);
    const rules = new Map();
    for (const c of items) if (!rules.has(c.regola)) rules.set(c.regola, {
      id: c.regola, name: c.regola.replace(/[^A-Za-z0-9]/g, ""),
      shortDescription: { text: c.regola },
      fullDescription: { text: c.consiglio || c.tecnico },
      defaultConfiguration: { level: level[c.gravita] || "note" },
      properties: { area: c.area },
    });
    return {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [{
        tool: { driver: { name: "hustrail", rules: [...rules.values()] } },
        results: items.map((c) => ({
          ruleId: c.regola,
          level: level[c.gravita] || "note",
          message: { text: c.tecnico + (c.confermato ? ` (confermato da ${c.confermato})` : "") },
          ...(c.file ? { locations: [{ physicalLocation: { artifactLocation: { uri: c.file }, ...(c.riga ? { region: { startLine: c.riga } } : {}) } }] } : {}),
          properties: { gravita: c.gravita, area: c.area, consiglio: c.consiglio },
        })),
      }],
    };
  }

  // ------------------------------------------------------------ regole d'architettura
  const RULES_PATH = path.join(outDir, "regole.json");
  const RULES_EXAMPLE = {
    regole: [
      { gruppo: "com.esempio.app.domain", non_deve_usare: ["com.esempio.app.data", "com.esempio.app.ui"], perche: "la logica deve restare indipendente da database e schermate" },
      { gruppo: "com.esempio.app.data", non_deve_usare: ["com.esempio.app.ui"], perche: "i dati non devono conoscere le schermate" },
    ],
    max_righe_file: 800,
    cicli_vietati: true,
  };
  function verifica(g) {
    if (!fs.existsSync(RULES_PATH)) {
      console.log(`Nessun file di regole. Crealo in ${rel(RULES_PATH)} con questo formato (i nomi sono package o percorsi):\n\n${JSON.stringify(RULES_EXAMPLE, null, 2)}`);
      return 0;
    }
    let R;
    try { R = JSON.parse(fs.readFileSync(RULES_PATH, "utf8")); } catch (e) { console.log(`regole.json non è JSON valido: ${e.message}`); return 2; }
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const match = (n, p) => (n.pkg && (n.pkg === p || n.pkg.startsWith(p + "."))) || n.id === p || n.id.startsWith(p.replace(/\/?$/, "/"));
    const viol = [];
    for (const r of R.regole || []) {
      if (!g.nodes.some((n) => match(n, r.gruppo))) console.log(`⚠️ La regola per «${r.gruppo}» non corrisponde a nessun file: controlla il nome.`);
      for (const e of g.edges) {
        const a = byId.get(e.from), b = byId.get(e.to);
        if (a.test || !match(a, r.gruppo)) continue;
        for (const vietato of r.non_deve_usare || []) if (match(b, vietato) && !match(b, r.gruppo)) viol.push(`${e.from} usa ${e.to} [${e.why}] — vietato: ${r.gruppo} → ${vietato}${r.perche ? " (" + r.perche + ")" : ""}`);
      }
    }
    if (R.max_righe_file) for (const n of g.nodes) if (!n.test && n.lines > R.max_righe_file) viol.push(`${n.id} ha ${n.lines} righe (massimo ${R.max_righe_file})`);
    if (R.cicli_vietati) for (const c of ctx.groupCycles(g)) viol.push(`ciclo tra gruppi: ${c.join(" ↔ ")}`);
    if (!viol.length) { console.log("✅ Tutte le regole sono rispettate."); return 0; }
    console.log(`❌ ${viol.length} regole non rispettate:\n` + viol.slice(0, 80).map((v) => "- " + v).join("\n") + (viol.length > 80 ? `\n- … altre ${viol.length - 80}` : ""));
    return 1;
  }

  // ------------------------------------------------------------ pagella
  function pagella(g) {
    const r = controlla(g);
    const cap = (x, m) => Math.min(x, m);
    const clamp = (x) => Math.max(0, Math.min(100, Math.round(x)));
    const lungh = r.funzioniLunghe.filter((f) => f.righe > 150).length * 2 + r.funzioniLunghe.filter((f) => f.righe <= 150).length;
    const voti = {
      stabilita: clamp(100 - cap(r.cicli * 10, 30) - cap(lungh, 20) - cap(r.annidamenti.length / 2, 10)
        - cap(r.android.filter((a) => /GlobalScope|runBlocking|"!!"/.test(a.problema)).length * 2, 15)),
      sicurezza: clamp(100 - cap(r.segreti.filter((s) => !s.neiTest).length * 30, 90) - cap(r.segreti.filter((s) => s.neiTest).length * 5, 15)
        - cap(r.android.filter((a) => a.gravita === "alta").length * 15, 45) - cap(r.android.filter((a) => a.gravita === "media" && /esportato|backup|WebView/.test(a.problema)).length * 5, 20)),
      test: clamp(r.copertura.totali ? (r.copertura.coperti / r.copertura.totali) * 100 : 0),
      ordine: clamp(100 - cap(r.inutilizzati.length, 15) - cap(r.duplicati.length * 2, 20) - cap(r.fileEnormi.length, 20) - cap(Math.floor(r.todo.length / 5), 10)),
    };
    voti.totale = clamp((voti.stabilita + voti.sicurezza + voti.test + voti.ordine) / 4);
    const sem = (v) => (v >= 80 ? "🟢" : v >= 60 ? "🟡" : "🔴");
    const histPath = path.join(outDir, "storico.json");
    let storico = [];
    try { storico = JSON.parse(fs.readFileSync(histPath, "utf8")); } catch {}
    const prec = storico[storico.length - 1];
    storico.push({ data: new Date().toISOString(), git: g.git, voti });
    fs.writeFileSync(histPath, JSON.stringify(storico.slice(-100), null, 1));
    const delta = (k) => (prec ? ((d) => (d > 0 ? ` (▲ +${d})` : d < 0 ? ` (▼ ${d})` : " (=)"))(voti[k] - prec.voti[k]) : "");
    const nomi = { stabilita: "Stabilità", sicurezza: "Sicurezza", test: "Test", ordine: "Ordine del codice" };
    const perche = {
      stabilita: `${r.cicli} cicli tra gruppi, ${r.funzioniLunghe.length} funzioni lunghe, ${r.annidamenti.length} troppo annidate`,
      sicurezza: `${r.segreti.length} segreti trovati, ${r.android.filter((a) => a.gravita === "alta").length} problemi gravi`,
      test: `${r.copertura.coperti} file importanti su ${r.copertura.totali} hanno un test`,
      ordine: `${r.inutilizzati.length} pezzi mai usati, ${r.duplicati.length} duplicazioni, ${r.fileEnormi.length} file enormi`,
    };
    const L = [`# Pagella di ${g.root}${prec ? `  (confronto con ${prec.data.slice(0, 10)})` : ""}`, ""];
    for (const k of ["stabilita", "sicurezza", "test", "ordine"]) L.push(`${sem(voti[k])} ${nomi[k].padEnd(18)} ${String(voti[k]).padStart(3)}/100${delta(k)} — ${perche[k]}`);
    L.push(`\n${sem(voti.totale)} **Totale ${voti.totale}/100**${delta("totale")}`);
    L.push("\nVoti indicativi calcolati automaticamente: servono a vedere i progressi nel tempo, non sono un giudizio assoluto. Dettagli: comando `controlla`.");
    console.log(L.join("\n"));
  }

  // ------------------------------------------------------------ schermate
  function schermate(g, filtro, tutto) {
    const all = schermateData(g);
    const hasImg = (s) => fs.existsSync(path.join(outDir, "immagini", s.name + ".png"));
    if (all.length && !filtro && !tutto) {
      // versione corta (pochi token): una riga per schermata; i dettagli con "schermate <nome>"
      // percorso comune tolto per risparmiare token
      const parts = all.map((s) => s.file.split("/").slice(0, -1));
      let pre = parts[0] || [];
      for (const p of parts) { let i = 0; while (i < pre.length && p[i] === pre[i]) i++; pre = pre.slice(0, i); }
      const cut = pre.length ? pre.join("/") + "/" : "";
      const L = [`# Schermate dell'app (${all.length}), immagini ${all.filter(hasImg).length}`, "Percorso completo e dettagli: schermate \"<nome>\"."];
      for (const s of all) L.push(`- ${s.name}${s.vm.length && /ViewModel$/.test(s.vm[0]) ? " · " + s.vm[0] : ""} · ${path.basename(s.file)}:${s.line}`);
      console.log(L.join("\n"));
      return;
    }
    const norm = (x) => (x || "").toLowerCase().replace(/[^a-z0-9àèéìòù]/g, "");
    const q = norm(filtro);
    const list = all.filter((s) => !q || norm(s.name).includes(q) || norm(s.route).includes(q));
    if (all.length && !list.length) { console.log(`Nessuna schermata contiene "${filtro}".`); return; }
    if (!list.length) { console.log("Non ho trovato schermate (funzioni che finiscono con Screen, Schermata o Page, o file in pages/). Usa 'riepilogo' per la vista per file."); return; }
    const L = [`# Schermate dell'app (${list.length})`, "Per ogni schermata: dove sta il codice, chi la governa (ViewModel) e quali dati e regole usa.\n"];
    for (const s of list) {
      L.push(`## ${s.name}${s.route ? `  (rotta: ${s.route})` : ""}${fs.existsSync(path.join(outDir, "immagini", s.name + ".png")) ? "  📷" : ""}`);
      L.push(`- Codice: ${s.file}:${s.line}`);
      if (s.vm.length) L.push(`- Governata da: ${s.vm.join(", ")}`);
      if (s.logica.length) L.push(`- Regole e calcoli: ${s.logica.slice(0, 8).join(", ")}${s.logica.length > 8 ? "…" : ""}`);
      if (s.dati.length) L.push(`- Dati: ${s.dati.slice(0, 8).join(", ")}${s.dati.length > 8 ? "…" : ""}`);
      L.push("");
    }
    L.push(`Immagini: ${list.filter((s) => fs.existsSync(path.join(outDir, "immagini", s.name + ".png"))).length} su ${list.length}. Aggiungile con "fotografa" (emulatore) o "foto".`);
    console.log(L.join("\n"));
  }

  function schermateData(g) {
    const out = new Map(g.nodes.map((n) => [n.id, []]));
    for (const e of g.edges) out.get(e.from)?.push(e.to);
    const screenRe = /(Screen|Schermata|Page|Pagina)$/;
    const screens = [];
    for (const n of g.nodes) {
      if (n.test) continue;
      for (const s of n.symbols) if (s.kind === "funzione" && /^[A-Z]/.test(s.name) && screenRe.test(s.name)) screens.push({ name: s.name, file: n.id, line: s.line });
      if (n.lang === "js" && /(^|\/)(pages|screens|views)\//.test(n.id)) { const s = n.symbols.find((x) => /^[A-Z]/.test(x.name)); if (s && !screens.some((x) => x.file === n.id)) screens.push({ name: s.name, file: n.id, line: s.line }); }
    }
    if (!screens.length) return [];
    // rotte di navigazione
    const routes = new Map();
    for (const n of g.nodes) {
      if (n.test) continue;
      const t = read(n.id);
      if (!/NavHost|composable\s*[(<]|<Route\b|createBrowserRouter/.test(t)) continue;
      const lines = t.split(/\r?\n/);
      lines.forEach((l, i) => {
        const m = l.match(/composable\s*(?:<(\w+)>|\(\s*(?:route\s*=\s*)?([\w.]+|"[^"]*"))/) || l.match(/<Route[^>]*path=["']([^"']+)["']/) || l.match(/path:\s*["']([^"']+)["']/);
        if (!m) return;
        const route = (m[1] || m[2] || "").replace(/"/g, "");
        for (let j = i; j < Math.min(lines.length, i + 25); j++) {
          const s = screens.find((x) => new RegExp("\\b" + x.name + "\\b").test(lines[j]));
          if (s) { if (!routes.has(s.name)) routes.set(s.name, route); break; }
        }
      });
    }
    const label = (id) => path.basename(id).replace(/\.[^.]+$/, "");
    const layer = (id) => /\/data\/|\/db\/|Dao|Repository|Database/i.test(id) ? "dati" : /\/domain\/|UseCase/i.test(id) ? "logica" : /ViewModel/.test(id) ? "viewmodel" : /\/ui\/|Screen|Schermata/.test(id) ? "schermata" : "altro";
    const result = [];
    screens.sort((a, b) => a.file.localeCompare(b.file));
    for (const s of screens) {
      const text = read(s.file);
      const vms = [...new Set([...text.matchAll(/\b(\w+ViewModel)\b/g)].map((m) => m[1]))].filter((v) => v !== "ViewModel");
      const vmFiles = g.nodes.filter((n) => vms.some((v) => n.symbols.some((x) => x.name === v && x.kind === "classe"))).map((n) => n.id);
      const used = new Set();
      for (const f of [s.file, ...vmFiles]) for (const t of out.get(f) || []) if (t !== s.file && !vmFiles.includes(t)) used.add(t);
      const dati = [...used].filter((u) => layer(u) === "dati").map(label);
      const logica = [...used].filter((u) => layer(u) === "logica").map(label);
      result.push({ name: s.name, file: s.file, line: s.line, route: routes.get(s.name) || "", vm: vmFiles.map(label), logica, dati });
    }
    return result;
  }

  // ------------------------------------------------------------ navigazione tra schermate
  // Ricava "dalla schermata A, con l'azione X, si va alla schermata B" da NavHost (Compose),
  // da navigate(...) dentro le schermate e da <Route>/navigate() in React.
  const normRoute = (tok) => {
    tok = String(tok || "").trim();
    if (/^["'`]/.test(tok)) return tok.replace(/^["'`]|["'`]$/g, "").split(/[/?{]/).filter(Boolean)[0]?.toLowerCase() || "";
    return tok.replace(/\(.*$/, "").replace(/::class$/, "").split(".").filter((p) => p && p !== "route").pop()?.toLowerCase() || "";
  };
  const humanAction = (param) => {
    if (!param) return "";
    const s = param.replace(/^on(?=[A-Z])/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  function navData(g, screens) {
    const names = screens.map((s) => s.name);
    const findScreen = (text) => { for (const n of names) if (new RegExp("\\b" + n + "\\s*\\(").test(text)) return n; return null; };
    const routeToScreen = new Map();
    const edges = new Map(); // "A>B" -> {from,to,labels:Set}
    let start = null;
    const addEdge = (from, toRoute, label) => {
      if (!from || !toRoute) return;
      const k = from + ">" + toRoute;
      if (!edges.has(k)) edges.set(k, { from, toRoute, labels: new Set() });
      if (label) edges.get(k).labels.add(label);
    };
    const paramBefore = (lines, i, col) => {
      const head = lines[i].slice(0, col);
      let m = head.match(/(\w+)\s*=\s*\{[^{}]*$/);
      if (m) return m[1];
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) { m = lines[j].match(/(\w+)\s*=\s*\{\s*(?:\w+(?:\s*,\s*\w+)*\s*->)?\s*$/); if (m) return m[1]; }
      return "";
    };
    const navCalls = (text) => {
      const lines = text.split(/\r?\n/), res = [];
      lines.forEach((l, i) => {
        for (const m of l.matchAll(/\bnavigate\(\s*([A-Za-z_][\w.]*(?:::class)?|["'`][^"'`]*["'`])/g)) {
          if (/^(it|rotta|route|destinazione|destination)$/i.test(m[1])) continue; // destinazione variabile: non ricavabile
          res.push({ target: normRoute(m[1]), label: humanAction(paramBefore(lines, i, m.index)) });
        }
      });
      return res;
    };
    for (const n of g.nodes) {
      if (n.test) continue;
      const text = read(n.id);
      if (/NavHost\s*\(/.test(text)) {
        const sm = text.match(/startDestination\s*=\s*([A-Za-z_][\w.]*|["'][^"']*["'])/);
        if (sm && !start) start = normRoute(sm[1]);
        const re = /composable\s*(?:<\s*([\w.]+)\s*>|\(\s*(?:route\s*=\s*)?([A-Za-z_][\w.]*|["'][^"']*["']))/g;
        const marks = [...text.matchAll(re)].map((m) => ({ idx: m.index, route: normRoute(m[1] || m[2]) }));
        marks.forEach((mk, k) => {
          const block = text.slice(mk.idx, k + 1 < marks.length ? marks[k + 1].idx : text.length);
          const scr = findScreen(block);
          if (!scr) return;
          if (!routeToScreen.has(mk.route)) routeToScreen.set(mk.route, scr);
          for (const c of navCalls(block)) addEdge(scr, c.target, c.label);
        });
      }
      // React Router: <Route path="/x" element={<Pagina />} />
      for (const m of text.matchAll(/<Route[^>]*path=["']([^"']*)["'][^>]*element=\{\s*<(\w+)/g)) {
        const scr = names.find((x) => x === m[2]);
        if (scr) routeToScreen.set(normRoute('"' + m[1] + '"') || "home", scr);
      }
    }
    // navigate(...) scritto direttamente dentro i file delle schermate
    for (const s of screens) {
      const n = g.nodes.find((x) => x.id === s.file);
      if (!n || /NavHost\s*\(/.test(read(n.id))) continue;
      for (const c of navCalls(read(s.file))) addEdge(s.name, c.target, c.label);
    }
    // anche la rotta registrata in schermateData vale come nome della destinazione
    for (const s of screens) if (s.route) { const r = normRoute(s.route); if (r && !routeToScreen.has(r)) routeToScreen.set(r, s.name); }
    const out = [];
    for (const e of edges.values()) {
      const to = routeToScreen.get(e.toRoute) || names.find((x) => x.toLowerCase() === e.toRoute || x.toLowerCase() === e.toRoute + "screen");
      if (to && to !== e.from) out.push({ from: e.from, to, labels: [...e.labels].slice(0, 4) });
    }
    const startScreen = (start && routeToScreen.get(start)) || null;
    // Schermate registrate nel NavHost ma raggiunte da barra/menu con destinazione variabile (navigate(route), navigate(it)):
    // non si ricava il pulsante esatto, quindi le colleghiamo alla schermata di partenza, così compaiono nei percorsi.
    if (startScreen) {
      const hasIncoming = new Set(out.map((e) => e.to));
      for (const scr of new Set(routeToScreen.values())) {
        if (scr !== startScreen && !hasIncoming.has(scr)) out.push({ from: startScreen, to: scr, labels: ["Barra in basso o menu"] });
      }
    }
    return { start: startScreen, edges: out, routed: [...new Set(routeToScreen.values())] };
  }

  // ------------------------------------------------------------ immagini delle schermate
  function foto(nome, sorgente) {
    if (!nome || !/^[A-Za-z_]\w*$/.test(nome)) { console.log("Indica il nome della schermata (per esempio EsamiScreen)."); return 1; }
    const dir = path.join(outDir, "immagini");
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, nome + ".png");
    if (sorgente) {
      const src = path.resolve(sorgente);
      if (!fs.existsSync(src)) { console.log(`Immagine non trovata: ${src}`); return 1; }
      if (!/\.png$/i.test(src)) { console.log("Serve un file .png."); return 1; }
      fs.copyFileSync(src, dest);
    } else {
      // cattura lo schermo del telefono o dell'emulatore collegato (adb deve essere installato)
      const { execFileSync } = require("child_process");
      const adb = process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb") : "adb";
      try {
        const png = execFileSync(fs.existsSync(adb) ? adb : "adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
        if (png.length < 1000 || png[0] !== 0x89) throw new Error("risposta non valida");
        fs.writeFileSync(dest, png);
      } catch (e) {
        console.log("Non riesco a catturare lo schermo: collega il telefono (debug USB attivo) o avvia l'emulatore, apri la schermata e riprova. In alternativa passa il percorso di uno screenshot .png.");
        return 1;
      }
    }
    console.log(`📷 Immagine salvata per ${nome}: ${rel(dest)}. Ricarica la pagina della mappa per vederla.`);
    return 0;
  }

  // ------------------------------------------------------------ rete di sicurezza: backup e ripristino
  const BK = path.join(outDir, "backup");
  function salva(files, nota) {
    if (!files.length) { console.log("Indica i file da salvare (percorsi relativi al progetto)."); return 1; }
    let id = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    for (let n = 2, base = id; fs.existsSync(path.join(BK, id)); n++) id = base + "-" + String(n).padStart(3, "0"); // due copie nello stesso secondo
    const dir = path.join(BK, id);
    const manifest = { id, nota: nota || "", file: [] };
    for (const f of files) {
      const src = path.resolve(root, f);
      if (!src.startsWith(root + path.sep)) { console.log(`Ignoro ${f}: è fuori dal progetto.`); continue; }
      const r = rel(src);
      if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(path.join(dir, r)), { recursive: true }); fs.copyFileSync(src, path.join(dir, r)); manifest.file.push({ file: r, esisteva: true }); }
      else manifest.file.push({ file: r, esisteva: false });
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "_manifest.json"), JSON.stringify(manifest, null, 1));
    fs.appendFileSync(path.join(outDir, "diario.md"), `- ${id} — ${manifest.nota || "copia di sicurezza"}: ${manifest.file.map((f) => f.file + (f.esisteva ? "" : " (nuovo)")).join(", ")}\n`);
    console.log(`💾 Copia di sicurezza ${id}: ${manifest.file.length} file salvati.\nPer tornare indietro: node mappa.js ripristina "<progetto>" ${id}`);
    return 0;
  }
  // diario del lavoro: senza testo si legge, con «ok» o «fallito» si annota com'è andato un passo
  function diario(id, esito, nota) {
    const file = path.join(outDir, "diario.md");
    if (!id) { console.log(fs.existsSync(file) ? "# Diario del lavoro (dal primo all'ultimo passo)\n" + fs.readFileSync(file, "utf8") + "Per tornare a prima di un passo: ripristina <progetto> da:<codice>" : "Il diario è vuoto."); return 0; }
    if (!["ok", "fallito", "annullato"].includes(esito) || !fs.existsSync(path.join(BK, id, "_manifest.json"))) { console.log("Uso: diario <progetto> <codice della copia> ok|fallito|annullato \"cosa è successo\""); return 1; }
    fs.appendFileSync(file, `  - ${id}: ${esito.toUpperCase()}${nota ? " — " + String(nota).replace(/\s+/g, " ") : ""}\n`);
    console.log("Annotato.");
    return 0;
  }
  function ripristina(id) {
    const list = fs.existsSync(BK) ? fs.readdirSync(BK).filter((d) => fs.existsSync(path.join(BK, d, "_manifest.json"))).sort() : [];
    if (!id) {
      if (!list.length) { console.log("Nessuna copia di sicurezza."); return 0; }
      console.log("Copie di sicurezza disponibili (la più recente in fondo):");
      for (const d of list.slice(-15)) { const m = JSON.parse(fs.readFileSync(path.join(BK, d, "_manifest.json"), "utf8")); console.log(`- ${d}: ${m.file.length} file${m.nota ? " — " + m.nota : ""}`); }
      return 0;
    }
    if (id && id.startsWith("da:")) {
      // annulla quella copia e tutte le successive, dalla più recente: i file tornano a com'erano prima di quel punto
      const i = list.indexOf(id.slice(3));
      if (i < 0) { console.log(`Copia "${id.slice(3)}" non trovata.`); return 1; }
      for (const d of list.slice(i).reverse()) ripristina(d);
      fs.appendFileSync(path.join(outDir, "diario.md"), `- ritorno indietro fino a prima di ${id.slice(3)}\n`);
      return 0;
    }
    if (id === "ultima") id = list[list.length - 1];
    if (!id || !list.includes(id)) { console.log(`Copia "${id}" non trovata.`); return 1; }
    const m = JSON.parse(fs.readFileSync(path.join(BK, id, "_manifest.json"), "utf8"));
    for (const f of m.file) {
      const dest = path.join(root, f.file);
      if (f.esisteva) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(path.join(BK, id, f.file), dest); console.log(`↩ ripristinato ${f.file}`); }
      else if (fs.existsSync(dest)) { fs.unlinkSync(dest); console.log(`🗑 rimosso ${f.file} (non esisteva prima)`); }
    }
    console.log(`Fatto: il progetto è tornato com'era alla copia ${id}.`);
    return 0;
  }

  return { controlla, criticita, sarif, stampaControlli, verifica, pagella, schermate, schermateData, navData, foto, salva, ripristina, diario };
};
