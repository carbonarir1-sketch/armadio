# Architettura di Atelier

PWA personale: React 19 + TypeScript + Vite, Tailwind 4, Dexie (IndexedDB), vite-plugin-pwa. Niente server: dati e modelli AI stanno sul telefono. Rete usata solo per i modelli (una volta) e per il meteo (Open-Meteo).

```
src/
├─ db/            database Dexie (v2) e tipi: Item, OutfitEntry, GarmentProfile, FeedbackEvent, MetaEntry
├─ intelligence/  AI sui capi, in Web Worker
│   ├─ clip-core.ts       FashionCLIP: impronta 512-d + tipi probabili (ANALYSIS_VERSION)
│   ├─ clip.worker.ts     Worker di FashionCLIP
│   ├─ clip.ts            lato pagina: coda verso il Worker, riserva nella pagina, saveEmbedding()
│   ├─ cutout.worker.ts   Worker dello scontorno (ISNet, @imgly/background-removal)
│   └─ cutout.ts          lato pagina dello scontorno
├─ engine/        motore degli outfit
│   ├─ context.ts         occasioni, tono → livello di cura, look, shorts ammessi
│   ├─ constraints.ts     vincoli obbligatori (livello 1)
│   ├─ v2/                motore outfit 2.0 (usato dallo Stylist)
│   │   ├─ features.ts    caratteristiche dei capi (profilo o stime dal tipo)
│   │   ├─ formulas.ts    26 formule di look, come dati
│   │   ├─ ctx.ts         contesto: meteo, occasione, mood, creatività, capi bloccati
│   │   ├─ score.ts       punteggio separato: qualità, contesto, preferenza, rotazione
│   │   ├─ search.ts      formule → beam search → soglia → mazzo MMR; alternative; variazioni
│   │   └─ explain.ts     spiegazione dell'outfit
│   └─ legacy/outfit-v1.ts motore congelato di riferimento (NON modificare)
├─ lib/
│   ├─ outfit.ts          tipi comuni (ruoli, mood, gusti) e motore della fase 1–2, tenuto per il benchmark
│   ├─ weather.ts         previsioni orarie, fasce, cache offline, meteo manuale
│   ├─ backup.ts          backup .zip v2 (fflate), import v1 .json
│   ├─ batch.ts           coda delle foto: scontorno → colore → FashionCLIP → impronta
│   ├─ recognize.ts       tipi di capo e nomi automatici
│   ├─ garments.ts        64 tipi di capo (formalità, stagioni, materiali, etichette)
│   └─ …
├─ pages/  components/    interfaccia
bench/          Atelier Benchmark (npm run bench)
docs/           progetto, roadmap, decisioni, risultati dei benchmark
```

## Le tre famiglie di regole
1. **Vincoli obbligatori** (`engine/constraints.ts`): filtrano capi e coppie prima del punteggio e ricontrollano l'outfit finale. Un outfit che li viola non esce mai.
2. **Preferenze di contesto:** occasione, meteo orario, comfort termico, praticità (parte "contesto" di `engine/v2/score.ts`).
3. **Regole di stile flessibili:** dipendono dalla formula (denim su denim ammesso nel workwear, felpa sotto il blazer solo nell'high-low, strategia di colore, volumi).

## Dati
- **`items`:** i capi (foto come Blob).
- **`outfits`:** proposte votate e diario.
- **`profiles`:** per ogni capo:
  - impronta `Float32Array(512)`, modello, `analysisVersion` (2) e `basis` (categoria e tipo analizzati);
  - palette, `colorStats`, `silhouette`;
  - attributi con sicurezza e fonte (le correzioni "manuale" non si sovrascrivono);
  - stili e punteggi.
- **`feedback`:** eventi di apprendimento; dalla fase 3 i voti del confronto alla cieca (`kind: 'compare'`).
- **`meta`:** stato e versioni.
- **localStorage:** impostazioni e scelte dell'interfaccia (occasione, tono, fascia, previsione salvata).

## Versioni
- **Database:** Dexie v2. Le migrazioni future aggiungono versioni, senza mai riscrivere le vecchie.
- **Analisi dei capi:** `ANALYSIS_VERSION` in `intelligence/clip-core.ts`. Se cambia, i profili si ricalcolano.
- **Backup:** v2 (.zip); v1 (.json) ancora importabile.
