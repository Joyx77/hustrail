// bozze.js — dal codice di una schermata ricava un disegno schematico (SVG). Non è una foto: mostra solo
// titoli, testi, campi, pulsanti ed elenchi nell'ordine in cui compaiono nel codice.
"use strict";
const fs = require("fs");
const path = require("path");

// testi di Android: R.string.nome -> valore (solo la lingua base, values/)
function stringheAndroid(root, ignora) {
  const m = new Map();
  (function cerca(d, p) {
    if (p > 8) return;
    let voci;
    try { voci = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of voci) {
      if (e.name.startsWith(".") || ignora.has(e.name)) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) cerca(f, p + 1);
      else if (e.name.endsWith(".xml") && path.basename(d) === "values")
        for (const x of fs.readFileSync(f, "utf8").matchAll(/<string name="(\w+)"[^>]*>([\s\S]*?)<\/string>/g)) m.set(x[1], x[2].replace(/\\(['"])/g, "$1").replace(/<[^>]+>|\\n/g, " ").replace(/%(\d\$)?[sd]/g, "…").replace(/\s+/g, " ").trim());
    }
  })(root, 0);
  return m;
}

// pezzo di codice della schermata: dalla sua riga alla chiusura della prima graffa
function corpo(testo, riga) {
  const righe = testo.split(/\r?\n/).slice(Math.max(0, riga - 1));
  let aperte = 0, iniziato = false;
  for (let i = 0; i < righe.length && i < 600; i++) {
    const pulita = righe[i].replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'|`[^`]*`|\/\/.*$/g, "");
    for (const c of pulita) { if (c === "{") { aperte++; iniziato = true; } else if (c === "}") aperte--; }
    if (iniziato && aperte <= 0) return righe.slice(0, i + 1).join("\n");
  }
  return righe.slice(0, 200).join("\n");
}

const STR = `"((?:\\\\.|[^"\\\\\\n]){1,80})"`;
function elementi(codice, stringhe) {
  const t = codice.replace(/^\s*(\/\/|\*|import ).*$/gm, "").replace(/stringResource\(\s*(?:id\s*=\s*)?R\.string\.(\w+)[^)]*\)/g, (_, k) => JSON.stringify(stringhe.get(k) || k.replace(/_/g, " ")));
  const trovati = [];
  const metti = (re, tipo, gruppo = 1) => { for (const m of t.matchAll(re)) trovati.push({ i: m.index, fine: m.index + m[0].length, tipo, testo: (m[gruppo] || "").replace(/\\(.)/g, "$1").replace(/\s+/g, " ").trim() }); };
  // Compose e Flutter
  metti(new RegExp("(?:TopAppBar|AppBar)\\b[\\s\\S]{0,200}?Text\\(\\s*(?:text\\s*=\\s*)?" + STR, "g"), "titolo");
  metti(new RegExp("\\b(?:\\w*Button|FloatingActionButton)\\s*[({][\\s\\S]{0,250}?Text\\(\\s*(?:text\\s*=\\s*)?" + STR, "g"), "pulsante");
  metti(new RegExp("\\b(?:Outlined)?TextField\\s*\\([\\s\\S]{0,300}?(?:label|placeholder|hintText|labelText)\\s*[:=][\\s\\S]{0,60}?" + STR, "g"), "campo");
  metti(new RegExp("\\bText\\(\\s*(?:text\\s*=\\s*)?" + STR, "g"), "testo");
  metti(/\b(?:LazyColumn|LazyVerticalGrid|ListView)\b/g, "elenco", 9);
  metti(/\b(?:AsyncImage|Image)\s*\(/g, "immagine", 9);
  metti(/\b(?:Switch|Checkbox)\s*\(/g, "interruttore", 9);
  // pagine web (JSX/HTML)
  metti(/<h[1-3][^>]*>\s*([^<>{}]{1,80})</g, "titolo");
  metti(/<(?:button|Button)\b[^>]*>\s*([^<>{}]{1,60})</g, "pulsante");
  metti(/<(?:input|textarea|Input)\b[^>]*?(?:placeholder|aria-label)=["']([^"']{1,60})["']/g, "campo");
  metti(/<(?:p|label|span)\b[^>]*>\s*([^<>{}]{3,80})</g, "testo");
  metti(/<(?:a|Link)\b[^>]*>\s*([^<>{}]{1,60})</g, "collegamento");
  metti(/<(?:img|Image)\b/g, "immagine", 9);
  metti(/\.map\(\s*\(?[\w{}, ]*\)?\s*=>\s*\(?\s*</g, "elenco", 9);
  trovati.sort((a, b) => a.i - b.i);
  // un testo già dentro un pulsante o un campo non si ripete
  const contenitori = trovati.filter((e) => e.tipo === "pulsante" || e.tipo === "campo" || (e.tipo === "titolo"));
  const unici = trovati.filter((e) => !(e.tipo === "testo" && contenitori.some((c) => e.i > c.i && e.i < c.fine)));
  return unici.filter((e) => !(e.tipo === "testo" && /\$\{?|^\W*$/.test(e.testo)));
}

const x = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const taglia = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function svg(el, titolo, lingua) {
  let y = 44;
  const p = [`<rect width="170" height="350" fill="#fafaf9"/>`, `<rect width="170" height="30" fill="#e7e5e4"/>`];
  const testa = el.find((e) => e.tipo === "titolo");
  p.push(`<text x="10" y="20" font-size="11" font-weight="bold" fill="#1c1917">${x(taglia((testa && testa.testo) || titolo, 26))}</text>`);
  for (const e of el) {
    if (e === testa) continue;
    if (y > 300) { p.push(`<text x="85" y="${y + 6}" font-size="12" text-anchor="middle" fill="#78716c">…</text>`); break; }
    if (e.tipo === "pulsante") { p.push(`<rect x="14" y="${y}" width="142" height="24" rx="12" fill="#ea580c"/><text x="85" y="${y + 15}" font-size="9" text-anchor="middle" fill="#fff">${x(taglia(e.testo, 30))}</text>`); y += 32; }
    else if (e.tipo === "campo") { p.push(`<rect x="10" y="${y}" width="150" height="26" rx="4" fill="#fff" stroke="#a8a29e"/><text x="16" y="${y + 16}" font-size="9" fill="#78716c">${x(taglia(e.testo, 32))}</text>`); y += 33; }
    else if (e.tipo === "elenco") { for (let k = 0; k < 3 && y < 300; k++, y += 30) p.push(`<rect x="10" y="${y}" width="150" height="24" rx="5" fill="#fff" stroke="#d6d3d1"/><rect x="18" y="${y + 9}" width="${96 - k * 18}" height="5" rx="2" fill="#d6d3d1"/>`); y += 4; }
    else if (e.tipo === "immagine") { p.push(`<rect x="10" y="${y}" width="150" height="56" rx="6" fill="#e7e5e4"/><path d="M50 ${y + 44} l22 -24 l16 16 l10 -9 l22 17 z" fill="#a8a29e"/>`); y += 64; }
    else if (e.tipo === "interruttore") { p.push(`<rect x="130" y="${y}" width="28" height="14" rx="7" fill="#a8a29e"/><circle cx="137" cy="${y + 7}" r="6" fill="#fff"/>`); y += 20; }
    else { const titoletto = e.tipo === "titolo"; p.push(`<text x="10" y="${y + 10}" font-size="${titoletto ? 11 : 9}"${titoletto ? ' font-weight="bold"' : ""} fill="${e.tipo === "collegamento" ? "#0369a1" : "#44403c"}">${x(taglia(e.testo, 34))}</text>`); y += titoletto ? 20 : 17; }
  }
  p.push(`<rect y="326" width="170" height="24" fill="#fef3c7"/><text x="85" y="341" font-size="9" text-anchor="middle" fill="#92400e">${lingua === "en" ? "sketch from code" : "bozza dal codice"}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 350" font-family="system-ui,sans-serif">${p.join("")}</svg>`;
}

// data URI del disegno, oppure null se nel codice non c'è niente da disegnare
function bozza(root, schermata, stringhe, lingua) {
  let testo;
  try { testo = fs.readFileSync(path.join(root, schermata.file), "utf8"); } catch { return null; }
  let el = elementi(corpo(testo, schermata.line || 1), stringhe);
  // schermata fatta di pezzi definiti nello stesso file: si guarda tutto il file
  if (el.length < 3) el = elementi(testo, stringhe);
  if (!el.length) return null;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg(el, schermata.name.replace(/(Screen|Schermata|Page|Pagina)$/, ""), lingua));
}

module.exports = { bozza, elementi, stringheAndroid };
