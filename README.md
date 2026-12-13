# Atelier — armadio digitale + stylist

App personale (PWA) per il telefono. Nessun login, nessun server: tutti i dati e le foto restano nel telefono (IndexedDB).

## Struttura

```
armadio/
├─ public/              icone, favicon, splash screen iPhone (generati da logo.svg)
├─ src/
│  ├─ db/db.ts          database locale (Dexie): capi e outfit
│  ├─ lib/
│  │  ├─ constants.ts   categorie, colori, stagioni, occasioni
│  │  ├─ image.ts       ridimensionamento, scontorno sul dispositivo, colore dominante
│  │  ├─ weather.ts     meteo Open-Meteo + ricerca città
│  │  ├─ outfit.ts      tipi comuni dello stylist e motore precedente (per il benchmark)
│  │  ├─ garments.ts    tipi di capo (64) con valori tipici
│  │  ├─ recognize.ts   riconoscimento del tipo di capo dalla foto, sul telefono
│  │  ├─ batch.ts       aggiunta multipla (coda di elaborazione)
│  │  ├─ backup.ts      esporta/importa tutto in un file
│  │  └─ settings.ts    impostazioni salvate sul telefono (il mio stile, città)
│  ├─ engine/v2/        motore outfit 2.0: formule di look, punteggio separato, ricerca, varianti
│  ├─ components/       UI riutilizzabile (collage, barra in basso, chip, confronto alla cieca…)
│  └─ pages/            Armadio, Scheda capo, Stylist, Impostazioni
├─ scripts/           build-garment-embeddings.mjs (npm run embeddings)
├─ pwa-assets.config.ts generatore icone/splash (npm run icons)
└─ vite.config.ts       configurazione + PWA
```

## Comandi

Su Windows, se PowerShell dice "l'esecuzione di script è disabilitata", scrivi `npm.cmd` al posto di `npm` (es. `npm.cmd run dev`).

| Comando | A cosa serve |
|---|---|
| `npm install` | installa le dipendenze (solo la prima volta) |
| `npm run dev` | avvia l'app sul computer: http://localhost:5173 |
| `npm run dev:telefono` | avvia l'app in HTTPS visibile dal telefono sulla stessa Wi-Fi |
| `npm run build` | prepara la versione da pubblicare (cartella `dist`) |
| `npm run icons` | rigenera icone e splash da `public/logo.svg` |
| `npm run embeddings` | ricalcola il dizionario dei tipi di capo (solo se modifichi `garments.ts`) |
| `npm test` | test automatici (vincoli, database, backup, meteo) |
| `npm run attr-embeddings` | ricalcola le descrizioni degli attributi (se modifichi `attribute-defs.ts`) |
| `npm run bench` | Atelier Benchmark: confronta i motori degli outfit (`-- legacy v2 --ricerca --save nome`: motori scelti, studi sulla ricerca, salvataggio in `docs/benchmark/`) |

## Provare dal telefono (stessa Wi-Fi)

1. `npm run dev:telefono`
2. Nel terminale compare una riga `Network: https://192.168.x.x:5173/`: aprila dal telefono.
3. Il certificato è "fatto in casa", quindi il telefono avvisa che la connessione non è privata:
   - **iPhone (Safari):** "Mostra dettagli" → "visita questo sito web" → "Visita il sito web".
   - **Android (Chrome):** "Avanzate" → "Procedi su 192.168.x.x (non sicuro)".
4. Se Windows chiede di consentire Node.js in rete, scegli **Reti private** → Consenti.

## Pubblicare gratis su Vercel

1. Crea un account su https://github.com e su https://vercel.com (accedi a Vercel "con GitHub").
2. Su GitHub crea un repository nuovo, vuoto, chiamato `armadio` (può essere privato).
3. Dalla cartella `armadio`:
   ```
   git init
   git add .
   git commit -m "Prima versione"
   git branch -M main
   git remote add origin https://github.com/TUO-NOME/armadio.git
   git push -u origin main
   ```
4. Su Vercel: **Add New → Project** → scegli il repository `armadio` → **Deploy** (Vercel riconosce Vite da solo).
5. Dopo un minuto ricevi un indirizzo tipo `https://armadio-xxxx.vercel.app`.

Ogni volta che fai `git push`, Vercel ripubblica in automatico.

## Installare sulla schermata Home

- **iPhone:** apri l'indirizzo in **Safari** → pulsante Condividi → **Aggiungi alla schermata Home**.
- **Android:** apri in **Chrome** → menu ⋮ → **Installa app** (o "Aggiungi a schermata Home").

Importante: l'app installata ha un suo spazio dati. Se hai già aggiunto capi dal browser, fai **Esporta armadio** e poi **Importa backup** dall'app installata.


## Atelier 2.0

Progetto, architettura, roadmap e benchmark sono in [`docs/`](docs/): parti da [`docs/ROADMAP.md`](docs/ROADMAP.md).
