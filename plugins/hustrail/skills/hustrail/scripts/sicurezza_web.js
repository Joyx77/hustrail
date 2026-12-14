// sicurezza_web.js — errori di sicurezza tipici di siti e server (JS/TS, Python, Kotlin/Java, PHP, C#, Go).
// Pochi schemi molto precisi: meglio un avviso in meno che uno falso.
"use strict";

const SQL = /(SELECT\s[^"'`\n]{0,200}\sFROM\s|INSERT\s+INTO\s|UPDATE\s+\w+\s+SET\s|DELETE\s+FROM\s)/.source;
// [codice, linguaggi, schema, condizione sul resto della riga o del file]
const REGOLE = [
  ["SQL", null, new RegExp("[\"'`][^\"'`\\n]*\\b" + SQL + "(?:[^\"'`\\n]*(?:\\$\\{|\\$[a-zA-Z_])|[^\\n]*[\"']\\s*[+.]\\s*\\$?[a-zA-Z_])", "i")],
  ["SQL", ["python"], new RegExp("\\bf[\"'][^\"'\\n]*\\b" + SQL + "[^\"'\\n]*\\{", "i")],
  ["SQL", ["js", "php"], new RegExp("`[^`\\n]*\\b" + SQL + "[^`\\n]*\\$\\{", "i")],
  ["EVAL", ["js", "python", "php"], /(?<![.\w$>])(?:eval\s*\(|new\s+Function\s*\()(?!\s*["'][^"']*["']\s*\))/],
  ["HTML", ["js"], /(?:\.(?:inner|outer)HTML\s*\+?=|__html\s*:)(?=[^;\n]*(?:location\.|searchParams|URLSearchParams|document\.cookie|event\.data|\.value\b))(?![^;\n]*(?:sanitize|DOMPurify|escape|\besc\())/],
  ["COMANDO", ["js"], /(?<![.\w$])exec(?:Sync)?\s*\(\s*(?:`[^`\n]*\$\{|["'][^"'\n]*["']\s*\+)/],
  ["COMANDO", ["python"], /\bshell\s*=\s*True\b/],
  ["PICKLE", ["python"], /\bpickle\.loads?\s*\(/],
  ["YAML", ["python"], /\byaml\.load\s*\((?![^\n]*Loader)/],
  ["TLS", ["python"], /\bverify\s*=\s*False\b/],
  ["TLS", ["js"], /\brejectUnauthorized\s*:\s*false\b/],
  ["DEBUG", ["python"], /^\s*DEBUG\s*=\s*True\b/],
  ["HASH", null, /(?=.*(?:password|passwd|pwd))(?:md5|sha-?1)\s*(?:\(|["'])/i],
  ["CORS", ["kotlin"], /\banyHost\s*\(\s*\)/],
  ["CORS", ["js"], /\borigin\s*:\s*["']\*["']/, /\bcredentials\s*:\s*true\b/],
];

// codice = senza commenti (stringhe comprese); pulito = anche senza stringhe
function trova(lang, codice, pulito) {
  const out = [], righe = codice.split("\n"), vere = pulito.split("\n");
  righe.forEach((l, i) => {
    for (const [nome, lingue, re, nelFile] of REGOLE) {
      if (lingue && !lingue.includes(lang)) continue;
      const m = re.exec(l);
      if (!m) continue;
      // le regole sul codice non devono scattare dentro un testo tra virgolette
      if (!["SQL", "HASH", "CORS"].includes(nome) && (vere[i] || "")[m.index] !== l[m.index]) continue;
      if (nelFile && !nelFile.test(codice)) continue;
      // segnaposto "?" costruiti a mano: i valori passano comunque come parametri
      if (nome === "SQL" && /["']\?["']\s*\*|["']\?["']\s*\)/.test(l)) continue;
      // grave solo se sulla riga si vede che il valore arriva da fuori
      const grave = nome === "SQL" && /\b(req|request|params|query|body|argv|input|getParameter|searchParams)\b|\$_(GET|POST|REQUEST)/.test(l.replace(/\b(SELECT|INSERT|UPDATE|DELETE)\b/gi, ""));
      if (!out.some((x) => x.id === nome && x.riga === i + 1)) out.push({ id: nome, riga: i + 1, ...(grave ? { grave: true } : {}) });
    }
  });
  return out;
}

const TESTI = {
  SQL: ["media", "Una richiesta al database è costruita incollando testo: se quel testo arriva dall'utente, può leggere o cancellare i dati.", "Usa i parametri della libreria (? o :nome), mai il testo incollato.", "query SQL costruita concatenando variabili (SQL injection)"],
  EVAL: ["media", "Il programma esegue come codice un testo: se arriva da fuori, chi lo scrive comanda il programma.", "Togli eval: usa JSON.parse, una tabella di funzioni o un interprete limitato.", "eval / new Function su un valore non fisso"],
  HTML: ["alta", "Un testo che arriva dall'utente finisce nella pagina come HTML: si può iniettare codice (XSS).", "Usa textContent, oppure pulisci il testo con una libreria di sanificazione.", "input inserito come HTML (XSS)"],
  COMANDO: ["media", "Un comando di sistema è costruito con del testo variabile: si può far eseguire altro.", "Passa gli argomenti come elenco, senza shell.", "comando di shell con interpolazione"],
  PICKLE: ["media", "pickle esegue codice quando legge dati preparati apposta.", "Usa JSON per dati che arrivano da fuori.", "pickle.load(s) su dati da verificare"],
  YAML: ["media", "yaml.load senza Loader può eseguire codice.", "Usa yaml.safe_load.", "yaml.load senza SafeLoader"],
  TLS: ["alta", "Il controllo del certificato è spento: qualcuno in mezzo può leggere o cambiare il traffico.", "Riaccendi la verifica del certificato.", "verifica TLS disattivata"],
  DEBUG: ["media", "La modalità di debug è accesa: in produzione mostra dettagli interni.", "Leggi DEBUG da una variabile d'ambiente, spento di base.", "DEBUG = True"],
  HASH: ["alta", "Le password sono protette con un metodo superato e veloce da forzare.", "Usa bcrypt, scrypt o Argon2.", "md5/sha1 sulle password"],
  CORS: ["media", "Qualsiasi sito può chiamare il server dal browser di un utente.", "Elenca solo gli indirizzi che devono usarlo.", "CORS aperto a tutte le origini"],
};

// inglese: [cosa, consiglio, tecnico]
const TESTI_EN = {
  SQL: ["A database query is built by gluing text: if that text comes from a user, they can read or delete data.", "Use the library's parameters (? or :name), never glued text.", "SQL built by concatenating variables (SQL injection)"],
  EVAL: ["The program runs a piece of text as code: if it comes from outside, whoever writes it controls the program.", "Remove eval: use JSON.parse, a table of functions or a restricted interpreter.", "eval / new Function on a non-constant value"],
  HTML: ["User text goes into the page as HTML: code can be injected (XSS).", "Use textContent, or sanitize the text with a library.", "input inserted as HTML (XSS)"],
  COMANDO: ["A system command is built with variable text: something else can be executed.", "Pass arguments as a list, without a shell.", "shell command with interpolation"],
  PICKLE: ["pickle runs code when reading specially crafted data.", "Use JSON for data coming from outside.", "pickle.load(s) on data to verify"],
  YAML: ["yaml.load without a Loader can execute code.", "Use yaml.safe_load.", "yaml.load without SafeLoader"],
  TLS: ["Certificate checking is off: someone in the middle can read or change the traffic.", "Turn certificate verification back on.", "TLS verification disabled"],
  DEBUG: ["Debug mode is on: in production it shows internal details.", "Read DEBUG from an environment variable, off by default.", "DEBUG = True"],
  HASH: ["Passwords are protected with an outdated method that is fast to crack.", "Use bcrypt, scrypt or Argon2.", "md5/sha1 on passwords"],
  CORS: ["Any website can call the server from a user's browser.", "List only the origins that need it.", "CORS open to all origins"],
};

module.exports = { trova, TESTI, TESTI_EN };
