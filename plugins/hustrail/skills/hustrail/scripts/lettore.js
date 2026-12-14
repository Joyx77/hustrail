// lettore.js — piccolo lettore del codice, senza librerie esterne.
// Capisce dove stanno commenti, stringhe e blocchi { } in Kotlin, Java, JS/TS e Python,
// così la mappa non scambia parole dentro un testo o un commento per codice vero.
"use strict";

// Restituisce il testo con la stessa lunghezza e gli stessi a capo, ma con i commenti
// (e, se stringhe=true, il contenuto delle stringhe) sostituiti da spazi.
// Le espressioni dentro le stringhe ($nome, ${...}) restano: sono codice vero.
function pulisci(text, lang, { stringhe = true } = {}) {
  const out = text.split("");
  const n = text.length;
  const blank = (a, b) => { for (let k = a; k < b && k < n; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " "; };
  const py = lang === "python";
  const kt = lang === "kotlin";
  const js = lang === "js";
  const go = lang === "go", php = lang === "php";
  let i = 0;

  // salta una stringa che inizia in i; restituisce l'indice dopo la chiusura
  function stringa(i, quote, triple, template) {
    const start = i;
    i += triple ? 3 : 1;
    let contentStart = i;
    while (i < n) {
      const c = text[i];
      if (!triple && (c === "\n") && quote !== "`") break; // stringa non chiusa: fermati a fine riga
      if (c === "\\" && !(kt && triple)) { i += 2; continue; }
      if (template && c === "$" && text[i + 1] === "{") {
        // ${ espressione }: il contenuto prima è stringa, l'espressione resta codice
        if (stringhe) blank(contentStart, i);
        let depth = 0, k = i + 1;
        for (; k < n; k++) {
          if (text[k] === "{") depth++;
          else if (text[k] === "}") { depth--; if (depth === 0) break; }
          else if (text[k] === '"' || text[k] === "'" || text[k] === "`") { k = stringa(k, text[k], false, template) - 1; }
        }
        i = k + 1; contentStart = i; continue;
      }
      if (template && kt && c === "$" && /[A-Za-z_]/.test(text[i + 1] || "")) {
        if (stringhe) blank(contentStart, i);
        let k = i + 1; while (k < n && /\w/.test(text[k])) k++;
        i = k; contentStart = i; continue;
      }
      if (triple ? text.startsWith(quote.repeat(3), i) : c === quote) {
        if (stringhe) blank(contentStart, i);
        return i + (triple ? 3 : 1);
      }
      i++;
    }
    if (stringhe) blank(contentStart, i);
    return i;
  }

  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (py) {
      if (c === "#") { let k = text.indexOf("\n", i); if (k < 0) k = n; blank(i, k); i = k; continue; }
      if (c === '"' || c === "'") { const triple = text.startsWith(c.repeat(3), i); i = stringa(i, c, triple, false); continue; }
      i++; continue;
    }
    if (php && c === "#" && d !== "[") { let k = text.indexOf("\n", i); if (k < 0) k = n; blank(i, k); i = k; continue; }
    if (go && c === "`") { i = stringa(i, "`", false, false); continue; }
    if (c === "/" && d === "/") { let k = text.indexOf("\n", i); if (k < 0) k = n; blank(i, k); i = k; continue; }
    if (c === "/" && d === "*") {
      // in Kotlin i commenti /* */ possono essere annidati
      let depth = 0, k = i;
      while (k < n) {
        if (text[k] === "/" && text[k + 1] === "*") { depth++; k += 2; continue; }
        if (text[k] === "*" && text[k + 1] === "/") { depth--; k += 2; if (depth === 0 || !kt) break; continue; }
        k++;
      }
      blank(i, k); i = k; continue;
    }
    if (c === '"') {
      const triple = text.startsWith('"""', i);
      i = stringa(i, '"', triple, kt || false);
      continue;
    }
    if (c === "'") {
      if (kt || lang === "java") { // carattere singolo: 'a', '\n'
        const m = text.slice(i, i + 8).match(/^'(\\u[0-9a-fA-F]{4}|\\.|[^'\\])'/);
        if (m) { if (stringhe) blank(i + 1, i + m[0].length - 1); i += m[0].length; continue; }
        i++; continue;
      }
      i = stringa(i, "'", false, false); continue;
    }
    if (c === "`" && js) { i = stringa(i, "`", false, true); continue; }
    i++;
  }
  return out.join("");
}

// Per ogni riga, il tipo di blocchi in cui si trova l'inizio della riga:
// "" = primo livello del file, "C" = dentro una classe/oggetto, "F" = dentro una funzione o un blocco di codice.
// Serve a distinguere le dichiarazioni vere (importabili o membri) da quelle locali dentro una funzione.
const NUOVI = new Set(["swift", "dart", "csharp", "go", "php"]);
function blocchiPerRiga(clean, lang) {
  const lines = clean.split("\n");
  if (lang === "python") {
    return lines.map((l) => (/^\S/.test(l) ? "" : /^\s{1,4}\S/.test(l) ? "C" : "F"));
  }
  const res = [];
  const stack = [];
  let segStart = 0; // inizio dell'istruzione corrente (dopo ; { } )
  let pos = 0;
  for (const line of lines) {
    res.push(stack.join(""));
    for (let k = 0; k < line.length; k++) {
      const ch = line[k];
      const abs = pos + k;
      if (ch === "{") {
        const seg = istruzione(clean, segStart, abs);
        const isClass = (NUOVI.has(lang) ? /\b(class|interface|enum|record|object|struct|protocol|extension|actor|trait|mixin)\b/ : /\b(class|interface|enum|record|object)\b/).test(seg) && !/=\s*object\b|\bfun\b[^{]*\(|\(\s*object\b|\bnew\s+\w/.test(seg);
        // un namespace non è un blocco di codice: quello che contiene resta di primo livello
        stack.push((lang === "csharp" || lang === "js") && /\bnamespace\s+[A-Za-z_][\w.]*\s*$/.test(seg) ? "" : isClass && !stack.includes("F") ? "C" : "F");
        segStart = abs + 1;
      } else if (ch === "}") { stack.pop(); segStart = abs + 1; }
      else if (ch === ";") segStart = abs + 1;
    }
    pos += line.length + 1;
  }
  return res;
}

// L'istruzione che apre una graffa: risale dalla graffa fino all'a capo che inizia l'istruzione,
// saltando quelli dentro le parentesi e le righe di continuazione (che iniziano con . : , ) ).
function istruzione(clean, from, to) {
  let par = 0, k = to - 1;
  for (; k >= from; k--) {
    const ch = clean[k];
    if (ch === ")" || ch === "]") par++;
    else if (ch === "(" || ch === "[") par--;
    else if (ch === "\n" && par <= 0) {
      const next = clean.slice(k + 1, to).trimStart();
      const prev = clean.slice(from, k).trimEnd();
      if (/^[.:,)?]|^(->|&&|\|\|)/.test(next) || /[,(:=+\-*/&|]$/.test(prev) || prev.endsWith("->")) continue;
      break;
    }
  }
  return clean.slice(Math.max(from, k + 1), to);
}

module.exports = { pulisci, blocchiPerRiga };
