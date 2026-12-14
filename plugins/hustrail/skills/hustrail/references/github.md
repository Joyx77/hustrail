# Controllo automatico su GitHub

Proponilo; crea il file solo dopo un sì dell'utente. Finché Hustrail non è pubblicata, copia la cartella `scripts/` della skill nel progetto come `.github/hustrail/` (senza i file `.bak-*`). Controlla che le versioni delle azioni siano quelle attuali.

`.github/workflows/hustrail.yml`:
```yaml
name: hustrail
on: pull_request
permissions:
  contents: read
  security-events: write
jobs:
  controlla:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v5
        with: { node-version: 22 }
      - run: node .github/hustrail/mappa.js costruisci .
      - run: node .github/hustrail/mappa.js verifica .
      - run: node .github/hustrail/mappa.js controlla . --sarif
      - uses: github/codeql-action/upload-sarif@v4
        with: { sarif_file: .mappa/controlli.sarif }
      - run: node .github/hustrail/mappa.js controlla . --nuovi --base origin/${{ github.base_ref }}
```
L'ultimo passo fa fallire la richiesta solo se introduce problemi medi o gravi: quelli già presenti non bloccano. Il caricamento SARIF nei repository privati richiede la funzione di sicurezza del codice di GitHub. Il file SARIF non contiene i valori dei segreti.
