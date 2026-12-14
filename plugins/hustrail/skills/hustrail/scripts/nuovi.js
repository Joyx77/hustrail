// nuovi.js — "solo i problemi nuovi": analizza una copia temporanea del commit di partenza e toglie ciò che c'era già.
// Legge da git senza toccare la cartella di lavoro (niente checkout, stash o worktree).
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

function impronteBase(root, ref, mappa) {
  const git = (args, input) => execFileSync("git", ["-C", root, ...args], { input, maxBuffer: 512 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
  // solo i file che i controlli leggono, piccoli: immagini, PDF e simili non entrano in memoria
  const LETTI = /\.(kts?|java|[jt]sx?|mjs|py|swift|dart|cs|go|php|xml|properties|json|ya?ml|env|gradle|toml|html|cfg|ini|storyboard|xib|xaml|plist|csproj|mod)$|(^|\/)\.env$/i;
  const voci = git(["ls-tree", "-r", "-l", "-z", ref, "--", "."]).toString().split("\0").filter(Boolean)
    .map((v) => { const [meta, file] = v.split("\t"); const [, tipo, hash, lun] = meta.trim().split(/\s+/); return { tipo, hash, file, lun: +lun }; })
    .filter((v) => v.tipo === "blob" && v.lun < 1_000_000 && LETTI.test(v.file) && !/(^|\/)(node_modules|build|dist|\.gradle)\//.test(v.file));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hustrail-base-"));
  try {
    const dati = git(["cat-file", "--batch"], voci.map((v) => v.hash).join("\n") + "\n");
    let pos = 0;
    for (const v of voci) {
      const fine = dati.indexOf(10, pos);
      const lun = +dati.toString("utf8", pos, fine).split(" ")[2];
      const dest = path.resolve(tmp, v.file);
      if (dest.startsWith(tmp + path.sep)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, dati.subarray(fine + 1, fine + 1 + lun)); }
      pos = fine + 1 + lun + 1;
    }
    // le eccezioni ("ignora") di adesso valgono anche per il passato
    for (const f of ["regole.json", "impostazioni.json"]) { // stessa lingua di adesso, così le impronte coincidono
      const da = path.join(root, ".mappa", f);
      if (fs.existsSync(da)) { fs.mkdirSync(path.join(tmp, ".mappa"), { recursive: true }); fs.copyFileSync(da, path.join(tmp, ".mappa", f)); }
    }
    const node = (cmd, ...a) => execFileSync(process.execPath, [mappa, cmd, tmp, ...a], { maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).toString();
    let crit = { file: [], architettura: [] };
    try { node("costruisci"); crit = JSON.parse(node("controlla", "--json")); }
    catch (e) { if (!/Nessun file di codice/.test(String(e.stderr))) throw e; }
    const conta = new Map();
    for (const c of [...crit.file, ...crit.architettura]) conta.set(c.impronta, (conta.get(c.impronta) || 0) + 1);
    return conta;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Toglie da crit le voci che c'erano già nel commit di partenza.
function soloNuovi(crit, root, ref, mappa) {
  const conta = impronteBase(root, ref, mappa);
  const nuova = (c) => {
    if (/^(LINT|KOTLIN)-/.test(c.regola || "")) return false; // l'analisi precisa non esiste per il passato
    const n = conta.get(c.impronta) || 0;
    if (n) { conta.set(c.impronta, n - 1); return false; }
    return true;
  };
  return { ...crit, file: crit.file.filter(nuova), architettura: crit.architettura.filter(nuova) };
}

module.exports = { soloNuovi };
