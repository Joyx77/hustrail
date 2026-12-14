// impatto.js — impatto per funzione, rischio delle modifiche in corso, sottosistemi.
// Solo lettura del codice. Usa git (se c'è) per sapere cosa è cambiato; non scrive niente nel progetto.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { pulisci } = require("./lettore.js");

module.exports = function ({ root, outDir, simboliDi, EXT, X, indexes }) {
  const NL = String.fromCharCode(10);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // ------------------------------------------------------------ lettura file (con cache)
  const cache = new Map();
  function leggi(id, testo) {
    if (testo === undefined && cache.has(id)) return cache.get(id);
    let raw = testo;
    if (raw === undefined) { try { raw = fs.readFileSync(path.join(root, id), "utf8"); } catch { raw = null; } }
    const lang = EXT[path.extname(id)];
    const v = raw == null || !lang ? null : {
      lines: raw.split(/\r?\n/),
      clean: pulisci(raw, lang).split(/\r?\n/),
      syms: simboliDi(raw, lang).sort((a, b) => a.line - b.line),
    };
    if (testo === undefined) cache.set(id, v);
    return v;
  }
  // la dichiarazione che contiene una riga (la più vicina sopra)
  function dentroA(v, L) {
    let best = null;
    for (const s of v.syms) { if (s.line <= L) best = s; else break; }
    return best;
  }

  // ------------------------------------------------------------ tipo dell'oggetto su cui si chiama (Kotlin e Java)
  // Serve a distinguere due funzioni con lo stesso nome. Regola: un uso si scarta solo se il tipo è certo.
  const classi = new WeakMap();
  function fileDellaClasse(g, tipo) {
    let m = classi.get(g);
    if (!m) {
      m = new Map();
      for (const n of g.nodes) for (const s of n.symbols || []) if (/class|interfac|object|enum|record|struttura/.test(s.kind)) {
        if (!m.has(s.name)) m.set(s.name, new Set());
        m.get(s.name).add(n.id);
      }
      classi.set(g, m);
    }
    const f = m.get(tipo);
    return f && f.size === 1 ? [...f][0] : null;
  }
  // tipo di una variabile del file, solo se tutte le sue dichiarazioni dicono la stessa cosa
  function tipoDi(v, r, lang) {
    const kt = lang === "kotlin";
    const t = v.clean.join(NL), x = esc(r), tipi = new Set();
    const prendi = (re) => { let n = 0; for (const m of t.matchAll(re)) { tipi.add(m[1]); n++; } return n; };
    const conColon = !kt ? 0 : prendi(new RegExp("(?<![\\w$.])" + x + "\\s*:\\s*([A-Z]\\w*)", "g"));
    const creati = prendi(new RegExp("\\b(?:val|var|const|let)\\s+" + x + "\\s*=\\s*(?:new\\s+)?([A-Z]\\w*)\\s*\\(", "g"));
    const vm = !kt ? 0 : prendi(new RegExp("\\b(?:val|var)\\s+" + x + "\\b[^=\\n]{0,80}?(?:=|\\bby\\b)\\s*(?:hiltViewModel|viewModels?|activityViewModels|koinViewModel)\\s*<\\s*([A-Z]\\w*)", "g"));
    const java = kt ? 0 : prendi(new RegExp("\\b([A-Z]\\w*)(?:<[^<>\\n]{0,60}>)?\\s+" + x + "\\s*(?=[=;,):])", "g"));
    // dichiarazioni senza un tipo leggibile (val x = f(), parametro di una lambda): non si può sapere
    const dichiarate = [...t.matchAll(new RegExp("\\b(?:val|var|const|let)\\s+" + x + "\\b", "g"))].length;
    const lambda = new RegExp("(?:\\{|,)\\s*" + x + "\\s*(?:,[^\\n{}]{0,40})?->").test(t);
    if (lambda || (dichiarate && dichiarate > conColon + creati + vm + java)) return null;
    return tipi.size === 1 ? [...tipi][0] : null;
  }
  // la classe ha un genitore o delle interfacce? (allora la funzione può arrivare da lì)
  function haGenitori(v, tipo) {
    const t = v.clean.join(NL);
    const m = new RegExp("\\b(?:class|interface|object|record|enum)\\s+" + esc(tipo) + "\\b").exec(t);
    if (!m) return true;
    let h = t.slice(m.index, m.index + 800), prima;
    do { prima = h; h = h.replace(/\([^()]*\)/g, ""); } while (h !== prima);
    const righe = h.split("{")[0].split(NL);
    let testa = righe[0];
    for (let i = 1; i < righe.length && (/[:,]\s*$/.test(testa) || /^\s*(:|extends\b|implements\b|,)/.test(righe[i])); i++) testa += righe[i];
    return /:|\bextends\b|\bimplements\b/.test(testa);
  }
  // Che cosa dice la riga: "altra" = chiama di sicuro un'altra funzione; "sua" = di sicuro questa; "" = non si sa
  function bersaglio(g, v, riga, file, name, decl) {
    const lang = EXT[path.extname(file)];
    if (lang !== "kotlin" && lang !== "java") return "";
    if (/\boverride\b|@Override/.test(decl) || new RegExp("\\bfun\\s+(?:<[^>]*>\\s*)?[\\w<>?]+\\." + esc(name) + "\\b").test(decl)) return "";
    const esiti = [];
    for (const m of riga.matchAll(new RegExp("(?<![\\w$])" + esc(name) + "(?![\\w$])", "g"))) {
      const rec = riga.slice(0, m.index).match(/(^|[^\w$.)\]])([A-Za-z_$][\w$]*)\s*(?:\?|!!)?\.\s*$/);
      if (!rec || rec[2] === "this" || rec[2] === "super" || rec[2] === "it") { esiti.push(""); continue; }
      const tipo = tipoDi(v, rec[2], lang) || (/^[A-Z]/.test(rec[2]) ? rec[2] : null);
      const dove = tipo && fileDellaClasse(g, tipo);
      if (!dove) { esiti.push(""); continue; }
      if (dove === file) { esiti.push("sua"); continue; }
      const altro = leggi(dove);
      if (!altro) { esiti.push(""); continue; }
      const sua = altro.syms.find((s) => s.name === name);
      const ereditata = haGenitori(altro, tipo);
      if (sua ? !(ereditata && /\boverride\b|@Override/.test(altro.lines.slice(Math.max(0, sua.line - 2), sua.line).join(" "))) : !ereditata) esiti.push("altra");
      else esiti.push("");
    }
    if (esiti.length && esiti.every((e) => e === "altra")) return "altra";
    return esiti.includes("sua") ? "sua" : "";
  }
  const dichiarazione = (v, line) => v ? v.lines.slice(Math.max(0, line - 2), line).join(" ") : "";

  // ------------------------------------------------------------ chi usa una funzione, riga per riga
  // Cerca solo nel file stesso e nei file che lo usano (dalla mappa): niente falsi allarmi dal resto del progetto.
  function usiDi(g, idx, file, name, priv, decl) {
    const cand = priv ? [file] : [...new Set([file, ...(idx.inn.get(file) || []).map((e) => e.from)])];
    const re = new RegExp("(^|[^\\w$])" + esc(name) + "(?![\\w$])");
    const hits = [];
    if (decl === undefined) { const t = leggi(file), s = t && t.syms.find((x) => x.name === name); decl = s ? dichiarazione(t, s.line) : ""; }
    for (const f of cand) {
      const v = leggi(f);
      if (!v) continue;
      v.clean.forEach((l, i) => {
        if (!re.test(l)) return;
        const L = i + 1;
        const d = dentroA(v, L);
        if (d && d.name === name && d.line === L) return; // è una dichiarazione con quel nome, non un uso
        const chi = bersaglio(g, v, l, file, name, decl);
        if (chi === "altra") return;
        const h = { file: f, line: L, testo: v.lines[i].trim().slice(0, 100), dentro: d, import: /^\s*(import|package)\b/.test(l) };
        if (chi !== "sua" && f !== file && v.syms.some((s) => s.name === name)) h.dubbio = true; // il file ha una sua omonima: forse chiama quella
        hits.push(h);
      });
    }
    return hits;
  }

  // Impatto a catena: chi usa la funzione, poi chi usa le funzioni che la usano, fino a "passi" livelli.
  function catena(g, idx, file, sym, passi = 2) {
    const seen = new Set([file + "#" + sym.name]);
    let frontier = [{ file, name: sym.name, priv: sym.priv }];
    const tutti = [];
    for (let d = 1; d <= passi && frontier.length && tutti.length < 400; d++) {
      const next = [];
      for (const f of frontier) for (const h of usiDi(g, idx, f.file, f.name, f.priv)) {
        if (h.import) continue;
        h.depth = d; h.via = f.name; tutti.push(h);
        if (h.dentro) {
          const k = h.file + "#" + h.dentro.name;
          if (!seen.has(k)) { seen.add(k); next.push({ file: h.file, name: h.dentro.name, priv: h.dentro.priv }); }
        }
      }
      frontier = next;
    }
    return tutti;
  }

  const schermate = (g) => { try { return X.schermateData(g); } catch { return []; } };
  const isTest = (g) => { const m = new Map(g.nodes.map((n) => [n.id, !!n.test])); return (f) => m.get(f) || /(^|\/)(test|androidTest|tests|__tests__)\//.test(f); };
  const criticitaNote = (g) => {
    try { return X.criticita(g, JSON.parse(fs.readFileSync(path.join(outDir, "controlli.json"), "utf8"))).file; } catch { return []; }
  };

  // ------------------------------------------------------------ comando impatto (per funzione)
  function impattoSimbolo(g, file, sym, passi = 2) {
    const idx = indexes(g);
    const hits = catena(g, idx, file, sym, passi);
    const tst = isTest(g);
    const screens = new Map(schermate(g).map((s) => [s.name, s]));
    const sch = new Set();
    if (screens.has(sym.name)) sch.add(sym.name);
    for (const h of hits) if (h.dentro && screens.has(h.dentro.name)) sch.add(h.dentro.name);
    const diretti = hits.filter((h) => h.depth === 1 && !tst(h.file));
    const indiretti = hits.filter((h) => h.depth > 1 && !tst(h.file));
    const test = [...new Set(hits.filter((h) => tst(h.file)).map((h) => h.file))];
    const file2 = new Set(hits.map((h) => h.file));
    const L = [`# Impatto di ${sym.kind} ${sym.name} (${file}:${sym.line})`];
    if (sym.priv) L.push("È private: può essere usata solo in questo file.");
    L.push(`${diretti.length} usi diretti, ${indiretti.length} indiretti, in ${file2.size} file. Raggio: ${passi} passi.`);
    L.push("", `## Usi diretti (${diretti.length})`);
    diretti.slice(0, 30).forEach((h) => L.push(`- ${h.file}:${h.line}${h.dubbio ? "?" : ""}${h.dentro ? " in " + h.dentro.name : ""}  ${h.testo}`));
    if (diretti.length > 30) L.push(`- … altri ${diretti.length - 30}`);
    if (indiretti.length) {
      L.push("", `## Indiretti (${indiretti.length}): usano chi la usa`);
      const per = new Map();
      for (const h of indiretti) { const k = h.file; if (!per.has(k)) per.set(k, new Set()); if (h.dentro) per.get(k).add(h.dentro.name); }
      [...per].slice(0, 25).forEach(([f, s]) => L.push(`- ${f}${s.size ? ": " + [...s].slice(0, 5).join(", ") : ""}`));
      if (per.size > 25) L.push(`- … altri ${per.size - 25} file`);
    }
    L.push("", `## Schermate che possono cambiare (${sch.size})`, sch.size ? "- " + [...sch].join(", ") : "- nessuna trovata");
    L.push("", `## Test che la toccano (${test.length})`, ...(test.length ? test.slice(0, 10).map((f) => "- " + f) : ["- nessuno: prima di cambiarla, proponi un test"]));
    L.push("", "Nota: gli usi sono trovati per nome nei file collegati; due funzioni omonime si distinguono quando il tipo dell'oggetto è chiaro dal codice, altrimenti restano entrambe.");
    console.log(L.join(NL));
  }

  // ------------------------------------------------------------ rischio delle modifiche in corso
  const git = (args, opt = {}) => execFileSync("git", ["-C", root, ...args], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024, ...opt }).toString();

  // Righe cambiate per file, lette da "git diff" (lato nuovo). File nuovi: tutto il file.
  function modificheGit(base) {
    git(["rev-parse", "--is-inside-work-tree"]);
    const ref = base || "HEAD";
    const out = git(["diff", "--relative", "--unified=0", "--no-color", "--no-ext-diff", ref, "--", "."]);
    const files = new Map();
    let cur = null;
    for (const l of out.split(NL)) {
      if (l.startsWith("+++ ")) {
        const p = l.slice(4).trim();
        cur = p === "/dev/null" ? null : p.replace(/^b\//, "");
        if (cur && !files.has(cur)) files.set(cur, { righe: new Set(), nuovo: false });
      } else if (l.startsWith("--- ")) {
        const p = l.slice(4).trim();
        if (p !== "/dev/null") { const old = p.replace(/^a\//, ""); if (!files.has(old)) files.set(old, { righe: new Set(), nuovo: false, prima: true }); cur = old; }
      } else if (l.startsWith("@@") && cur) {
        const m = l.match(/-(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);
        if (!m) continue;
        const a = +m[3], n = m[4] === undefined ? 1 : +m[4];
        const info = files.get(cur);
        // solo righe tolte: le segno a parte (se tolgono una funzione intera non "modificano" quella sopra)
        if (n === 0) { (info.tolte = info.tolte || []).push({ at: Math.max(a, 1), da: +m[1], quante: m[2] === undefined ? 1 : +m[2] }); continue; }
        for (let k = 0; k < n; k++) info.righe.add(a + k);
      }
    }
    for (const f of git(["ls-files", "--others", "--exclude-standard"]).split(NL).map((s) => s.trim()).filter(Boolean))
      if (!files.has(f)) files.set(f, { righe: null, nuovo: true });
    let head = "";
    try { head = git(["rev-parse", "--short", ref]).trim(); } catch {}
    return { files, ref, head };
  }

  function testoPrima(ref, f) {
    try { return git(["show", ref + ":./" + f]); } catch { return null; }
  }

  function rischio(g, opts = {}) {
    const idx = indexes(g);
    const tst = isTest(g);
    const nodi = new Map(g.nodes.map((n) => [n.id, n]));
    let mod, senzaGit = false;
    try { mod = modificheGit(opts.base); }
    catch {
      // senza git: i file cambiati dopo l'ultima costruzione della mappa, interi
      senzaGit = true;
      const built = Date.parse(g.builtAt);
      const files = new Map();
      for (const n of g.nodes) { try { if (fs.statSync(path.join(root, n.id)).mtimeMs > built) files.set(n.id, { righe: null, nuovo: false }); } catch {} }
      mod = { files, ref: null, head: "" };
    }
    const codice = [...mod.files].filter(([f]) => EXT[path.extname(f)] && !/(^|\/)(\.mappa|build|node_modules)\//.test(f));
    const R = { confronto: senzaGit ? "file cambiati dopo l'ultima mappa (git non disponibile)" : `modifiche non ancora in un commit, rispetto a ${mod.ref}${mod.head ? " " + mod.head : ""}`,
      file: [], rotture: [], cambiate: [], nuove: [], schermate: [], test: [], testMancanti: [], criticita: [], livello: "basso", motivi: [] };
    if (!codice.length) { R.motivi.push("nessuna modifica al codice"); return R; }

    const screens = new Map(schermate(g).map((s) => [s.name, s]));
    const sch = new Map(); // nome -> motivo
    const fileToccati = new Set();
    const testTrovati = new Set();
    const crit = criticitaNote(g);

    for (const [f, info] of codice) {
      const ora = leggi(f);
      const primaTxt = mod.ref && !info.nuovo ? testoPrima(mod.ref, f) : null;
      const prima = primaTxt != null ? leggi(f, primaTxt) : null;
      const symOra = ora ? ora.syms : [], symPrima = prima ? prima.syms : [];
      const conta = (arr) => arr.reduce((m, s) => m.set(s.name, (m.get(s.name) || 0) + 1), new Map());
      const cOra = conta(symOra), cPrima = conta(symPrima);
      R.file.push({ file: f, stato: !ora ? "eliminato" : info.nuovo || !prima ? "nuovo" : "modificato", righe: info.righe ? info.righe.size : null });
      fileToccati.add(f);

      // 1. funzioni tolte (o rinominate) ma ancora usate altrove: il progetto probabilmente non compila più
      for (const s of symPrima) {
        if ((cOra.get(s.name) || 0) >= (cPrima.get(s.name) || 0)) continue;
        if (s.priv && ora) {
          const usi = usiDi(g, idx, f, s.name, true, dichiarazione(prima, s.line)).filter((h) => !h.import);
          if (usi.length) R.rotture.push({ nome: s.name, kind: s.kind, file: f, usi });
          continue;
        }
        // nel suo stesso file, "altro.nome(...)" è un altro oggetto: le chiamate interne sono senza punto o con this.
        const usi = usiDi(g, idx, f, s.name, false, dichiarazione(prima, s.line)).filter((h) => h.file !== f ||
          !new RegExp("(?<!\\bthis)\\.\\s*" + esc(s.name) + "(?![\\w$])").test(ora ? ora.clean[h.line - 1] : ""));
        if (usi.length) R.rotture.push({ nome: s.name, kind: s.kind, file: f, usi });
      }
      if (!ora) continue;

      // 2. funzioni modificate: quelle che contengono le righe cambiate
      const toccate = new Map();
      if (info.righe) for (const L of info.righe) {
        const d = dentroA(ora, L);
        if (!d) continue;
        if (!toccate.has(d.name)) toccate.set(d.name, { sym: d, firma: false });
        if (d.line === L) toccate.get(d.name).firma = true;
      }
      for (const t of info.tolte || []) {
        if (symPrima.some((x) => x.line >= t.da && x.line < t.da + t.quante)) continue; // tolta una dichiarazione: già contata sopra
        const d = dentroA(ora, t.at);
        if (d && !toccate.has(d.name)) toccate.set(d.name, { sym: d, firma: false });
      }
      for (const s of symOra) {
        if (!cPrima.has(s.name)) { R.nuove.push({ nome: s.name, kind: s.kind, file: f, line: s.line }); toccate.delete(s.name); }
      }
      for (const { sym, firma } of toccate.values()) {
        const hits = catena(g, idx, f, sym, opts.passi || 2);
        const prod = hits.filter((h) => !tst(h.file));
        for (const h of hits) { fileToccati.add(h.file); if (tst(h.file)) testTrovati.add(h.file); }
        if (screens.has(sym.name)) sch.set(sym.name, "modificata direttamente");
        for (const h of hits) if (h.dentro && screens.has(h.dentro.name) && !sch.has(h.dentro.name)) sch.set(h.dentro.name, "usa " + sym.name + (h.depth > 1 ? " (indiretto)" : ""));
        R.cambiate.push({ nome: sym.name, kind: sym.kind, file: f, line: sym.line, priv: !!sym.priv, firma: firma && !!symPrima.find((x) => x.name === sym.name),
          usiDiretti: prod.filter((h) => h.depth === 1).map((h) => ({ file: h.file, line: h.line, dentro: h.dentro && h.dentro.name, dubbio: h.dubbio })),
          indiretti: prod.filter((h) => h.depth > 1).length });
      }
      // test che usano il file (anche senza chiamare proprio quella funzione)
      for (const e of idx.inn.get(f) || []) if (tst(e.from)) testTrovati.add(e.from);
      if (tst(f)) testTrovati.add(f);

      // 3. criticità già note proprio sulle righe cambiate
      if (info.righe) for (const c of crit) if (c.file === f && c.riga && [...info.righe].some((L) => Math.abs(L - c.riga) <= 2)) R.criticita.push({ file: f, riga: c.riga, gravita: c.gravita, regola: c.regola, cosa: c.tecnico || c.cosa });
    }
    R.schermate = [...sch].map(([nome, perche]) => ({ nome, perche }));
    R.test = [...testTrovati];
    R.testMancanti = R.cambiate.filter((c) => !c.priv && !tst(c.file) && !R.test.length).map((c) => c.nome);

    // livello di rischio
    const esterni = R.cambiate.filter((c) => c.usiDiretti.some((u) => u.file !== c.file));
    if (R.rotture.length) R.motivi.push(`${R.rotture.length} funzioni tolte o rinominate ma ancora usate: probabile errore di compilazione`);
    const firme = R.cambiate.filter((c) => c.firma && c.usiDiretti.length);
    if (firme.length) R.motivi.push(`firma cambiata in ${firme.map((c) => c.nome).join(", ")}: controlla tutte le chiamate`);
    if (R.criticita.some((c) => c.gravita === "alta")) R.motivi.push("le righe cambiate toccano una criticità grave già nota");
    if (R.schermate.length) R.motivi.push(`${R.schermate.length} schermate possono comportarsi diversamente`);
    if (esterni.length) R.motivi.push(`${esterni.length} funzioni cambiate sono usate da altri file`);
    if (!R.test.length && R.cambiate.length) R.motivi.push("nessun test copre queste modifiche");
    const prodToccati = [...fileToccati].filter((f) => !tst(f)).length;
    if (R.rotture.length || firme.length || R.criticita.some((c) => c.gravita === "alta") || prodToccati >= 15 || (R.schermate.length >= 3 && !R.test.length)) R.livello = "alto";
    else if (esterni.length || R.schermate.length || (!R.test.length && R.cambiate.length)) R.livello = "medio";
    if (!R.motivi.length) R.motivi.push("modifiche locali, nessun altro file coinvolto");
    R.fileCoinvolti = prodToccati;
    return R;
  }

  function stampaRischio(R) {
    const ico = { alto: "🔴", medio: "🟡", basso: "🟢" }[R.livello];
    const L = [`# Rischio delle modifiche in corso: ${ico} ${R.livello.toUpperCase()}`, `Confronto: ${R.confronto}. ${R.file.length} file di codice cambiati, ${R.cambiate.length} funzioni toccate, ${R.fileCoinvolti || 0} file coinvolti.`];
    if (!R.file.length) { L.push("Nessuna modifica al codice da controllare."); console.log(L.join(NL)); return; }
    L.push("", "## Perché", ...R.motivi.map((m) => "- " + m));
    if (R.rotture.length) {
      L.push("", `## Rotture probabili (${R.rotture.length})`);
      for (const r of R.rotture.slice(0, 15)) L.push(`- ${r.kind} ${r.nome} non c'è più in ${r.file}, ma è ancora usata in: ` + r.usi.slice(0, 5).map((u) => `${u.file.split("/").pop()}:${u.line}${u.dubbio ? "?" : ""}`).join(", ") + (r.usi.length > 5 ? ` (+${r.usi.length - 5})` : ""));
    }
    if (R.cambiate.length) {
      L.push("", `## Funzioni cambiate (${R.cambiate.length})`);
      for (const c of R.cambiate.slice(0, 20)) {
        const u = c.usiDiretti;
        L.push(`- ${c.kind} ${c.nome} (${c.file}:${c.line})${c.firma ? " [firma cambiata]" : ""}${c.priv ? " [private]" : ""}: ` +
          (u.length ? `usata in ${u.length} punti: ` + u.slice(0, 4).map((x) => `${x.file.split("/").pop()}:${x.line}${x.dubbio ? "?" : ""}${x.dentro ? " (" + x.dentro + ")" : ""}`).join(", ") + (u.length > 4 ? "…" : "") : "nessun uso fuori dalla sua dichiarazione") +
          (c.indiretti ? `; +${c.indiretti} indiretti` : ""));
      }
      if (R.cambiate.length > 20) L.push(`- … altre ${R.cambiate.length - 20}`);
    }
    if (R.nuove.length) L.push("", `## Nuove (${R.nuove.length})`, "- " + R.nuove.slice(0, 15).map((n) => n.nome).join(", "));
    L.push("", `## Schermate che possono cambiare (${R.schermate.length})`, ...(R.schermate.length ? R.schermate.slice(0, 15).map((s) => `- ${s.nome}: ${s.perche}`) : ["- nessuna"]));
    L.push("", `## Test da lanciare (${R.test.length})`, ...(R.test.length ? R.test.slice(0, 12).map((f) => "- " + f) : ["- nessuno copre queste modifiche: proponi un test o una prova a mano delle schermate sopra"]));
    if (R.criticita.length) L.push("", `## Criticità già note sulle righe cambiate (${R.criticita.length})`, ...R.criticita.slice(0, 8).map((c) => `- [${c.gravita}] ${c.regola} ${c.file}:${c.riga} ${c.cosa}`));
    if (R.rotture.some((r) => r.usi.some((u) => u.dubbio)) || R.cambiate.some((c) => c.usiDiretti.some((u) => u.dubbio))) L.push("", "? = quel file ha una sua funzione con lo stesso nome: forse chiama quella, verificare.");
    console.log(L.join(NL));
  }

  // ------------------------------------------------------------ sottosistemi (Louvain, scritto da zero)
  // Gruppi di file molto collegati tra loro e poco con il resto: le "zone" logiche del progetto.
  function comunita(g) {
    const ids = g.nodes.filter((n) => !n.test).map((n) => n.id).sort();
    const ix = new Map(ids.map((id, i) => [id, i]));
    const W = ids.map(() => new Map());
    for (const e of g.edges) {
      const a = ix.get(e.from), b = ix.get(e.to);
      if (a === undefined || b === undefined || a === b) continue;
      W[a].set(b, (W[a].get(b) || 0) + 1); W[b].set(a, (W[b].get(a) || 0) + 1);
    }
    let adj = W, membri = ids.map((_, i) => [i]);
    for (let livello = 0; livello < 10; livello++) {
      const n = adj.length;
      const k = adj.map((m) => [...m.values()].reduce((a, b) => a + b, 0));
      const m2 = k.reduce((a, b) => a + b, 0);
      if (!m2) break;
      const com = adj.map((_, i) => i), tot = k.slice();
      let mosso = true, giri = 0, cambiato = false;
      while (mosso && giri++ < 50) {
        mosso = false;
        for (let i = 0; i < n; i++) {
          const ci = com[i], pesi = new Map();
          for (const [j, w] of adj[i]) if (j !== i) pesi.set(com[j], (pesi.get(com[j]) || 0) + w);
          tot[ci] -= k[i];
          let best = ci, guad = (pesi.get(ci) || 0) - tot[ci] * k[i] / m2;
          for (const [c, w] of pesi) { const gg = w - tot[c] * k[i] / m2; if (gg > guad + 1e-12) { guad = gg; best = c; } }
          tot[best] += k[i];
          if (best !== ci) { com[i] = best; mosso = true; cambiato = true; }
        }
      }
      if (!cambiato) break;
      const nuovi = [...new Set(com)], nix = new Map(nuovi.map((c, i) => [c, i]));
      const adj2 = nuovi.map(() => new Map());
      for (let i = 0; i < n; i++) for (const [j, w] of adj[i]) { const a = nix.get(com[i]), b = nix.get(com[j]); adj2[a].set(b, (adj2[a].get(b) || 0) + w); }
      const membri2 = nuovi.map(() => []);
      for (let i = 0; i < n; i++) membri2[nix.get(com[i])].push(...membri[i]);
      adj = adj2; membri = membri2;
    }
    // nome di ogni gruppo: la parola di cartella/package più tipica dei suoi file
    const GENERICHE = new Set(["src", "main", "java", "kotlin", "com", "org", "net", "it", "app", "lib", "test", "androidtest", "kt", "ts", "js", "index", "res"]);
    const parole = (id) => [...new Set(id.split("/").slice(0, -1).map((p) => p.toLowerCase()).filter((p) => p.length > 1 && !GENERICHE.has(p)))];
    const globale = new Map();
    ids.forEach((id) => parole(id).forEach((p) => globale.set(p, (globale.get(p) || 0) + 1)));
    const gradi = new Map(ids.map((id, i) => [id, [...W[i].values()].reduce((a, b) => a + b, 0)]));
    const out = membri.map((mm) => mm.map((i) => ids[i])).filter((mm) => mm.length >= 2)
      .sort((a, b) => b.length - a.length)
      .map((files) => {
        const c = new Map();
        files.forEach((id) => parole(id).forEach((p) => c.set(p, (c.get(p) || 0) + 1)));
        let nome = null, best = -1;
        for (const [p, n] of c) { const s = n * Math.log(1 + ids.length / globale.get(p)); if (n >= files.length * 0.3 && s > best) { best = s; nome = p; } }
        const cuore = files.slice().sort((a, b) => gradi.get(b) - gradi.get(a));
        if (!nome) nome = cuore[0].split("/").pop().replace(/\.[^.]+$/, "");
        return { nome, files, cuore: cuore.slice(0, 4) };
      });
    // nomi doppi: aggiungo il file principale
    const visti = new Map();
    out.forEach((s) => visti.set(s.nome, (visti.get(s.nome) || 0) + 1));
    out.forEach((s) => { if (visti.get(s.nome) > 1) s.nome += " · " + s.cuore[0].split("/").pop().replace(/\.[^.]+$/, ""); });
    return out;
  }

  function stampaSottosistemi(g) {
    const S = comunita(g);
    const di = new Map();
    S.forEach((s, i) => s.files.forEach((f) => di.set(f, i)));
    const legami = S.map(() => new Map());
    for (const e of g.edges) { const a = di.get(e.from), b = di.get(e.to); if (a !== undefined && b !== undefined && a !== b) legami[a].set(b, (legami[a].get(b) || 0) + 1); }
    const L = [`# Sottosistemi (${S.length}): gruppi di file molto collegati tra loro`, "Calcolati dai collegamenti reali, non dalle cartelle. Utili per dividere il lavoro o capire un progetto nuovo.", ""];
    S.slice(0, 25).forEach((s, i) => {
      const verso = [...legami[i]].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([j, n]) => `${S[j].nome} (${n})`).join(", ");
      L.push(`## ${s.nome} — ${s.files.length} file`, `- principali: ${s.cuore.map((f) => f.split("/").pop()).join(", ")}`);
      if (verso) L.push(`- usa: ${verso}`);
    });
    if (S.length > 25) L.push(`… altri ${S.length - 25} gruppi piccoli`);
    const soli = g.nodes.filter((n) => !n.test && !di.has(n.id)).length;
    if (soli) L.push("", `${soli} file non appartengono a nessun gruppo (isolati o quasi).`);
    console.log(L.join(NL));
  }

  return { usiDi, catena, impattoSimbolo, rischio, stampaRischio, comunita, stampaSottosistemi };
};
