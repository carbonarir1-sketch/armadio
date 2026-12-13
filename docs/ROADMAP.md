# Atelier 2.0 — Roadmap e avanzamento

Documento di progetto completo: [BRIEFING.md](BRIEFING.md) · Architettura: [ARCHITETTURA.md](ARCHITETTURA.md) · Decisioni: [DECISIONI.md](DECISIONI.md) · Benchmark: [benchmark/](benchmark/)

| Fase | Stato |
|---|---|
| 1. Fondamenta | ✅ completata (13/12/2026) |
| 2. Comprensione dei capi | ⏳ prossima |
| 3. Motore outfit 2.0 | — |
| 4. Gusto personale | — |
| 5. Esperienza (Stylist, flat lay, Studio) | — |
| 6. Funzioni avanzate | — |
| 7. Rifinitura | — |

## Fase 1 — Fondamenta ✅

**Fatto:**
- **Motore di riferimento congelato:** `src/engine/legacy/outfit-v1.ts`, copia del motore al commit `1e2ba90`, con soglie e livelli incorporati.
- **Atelier Benchmark** (`bench/`, `npm run bench`):
  - armadi sintetici maschili riproducibili da 20/40/60 capi (3 semi);
  - 20 scenari (5 meteo × 4 look) e 5 outfit consecutivi per sessione;
  - metriche: violazioni dei vincoli, diversità dei primi 5, quasi doppioni, copertura, tempi, eleganza per look.
  - Riferimento salvato in `docs/benchmark/2026-12-12-riferimento.*`.
- **Test automatici** con vitest (`npm test`, 15 test): migrazione del database, backup v1/v2, vincoli, occasioni, meteo orario.
- **Database Dexie v2:** nuove tabelle `profiles` (impronte e attributi dei capi), `feedback` (eventi di apprendimento) e `meta`. Solo aggiunte; tolto l'indice inutile `worn`.
- **Backup v2 in `.zip`:**
  - costruito a pezzi, un capo alla volta, senza base64;
  - include impronte, feedback e meta;
  - importa ancora i vecchi `.json`.
- **Vincoli obbligatori separati** (`src/engine/constraints.ts`):
  - niente shorts sotto 19° percepiti o se l'occasione non li ammette;
  - niente capi estivi sotto 16°;
  - niente colletto sotto il dolcevita;
  - maglia sempre sotto la maglieria;
  - capospalla con la pioggia.
  - Prima erano penalità che si potevano "comprare" con altri punti.
- **17 occasioni + tono** (`src/engine/context.ts`): l'occasione decide livello di cura, comodità e ammissibilità degli shorts; il tono (Auto, Casual, Smart, Elegante, Sportivo) la corregge.
- **Meteo orario Open-Meteo:**
  - temperatura percepita del modello, umidità, pioggia e vento per **fascia oraria** (tutto il giorno, mattina, pomeriggio, sera);
  - opzione "più al chiuso";
  - ultima previsione salvata (con data) quando manca la rete;
  - meteo inserito a mano.
- **AI in Web Worker:**
  - FashionCLIP (`src/intelligence/clip*.ts`) e scontorno (`src/intelligence/cutout*.ts`) girano fuori dalla pagina, con riserva nella pagina se il Worker non parte;
  - le **impronte FashionCLIP** dei capi nuovi vengono salvate nel profilo (512 numeri, versionate).

**Misure (PC di sviluppo):**
- Motore attuale contro riferimento: **stessi risultati** su 3.600 outfit e **0 violazioni** per entrambi. Il comportamento non cambia: la fase 1 prepara le fondamenta.
- **Fluidità durante l'analisi di una foto** (frame più lungo della pagina):

  | | Prima | Dopo |
  |---|---|---|
  | Scontorno | 16,5 s di blocco | 7 ms |
  | FashionCLIP | nella pagina | 7 ms (0,8 s di calcolo nel Worker) |

**Rimandato, con motivo:**
- Cache offline salita da 2,4 a 4 MB: i Worker hanno la loro copia dei motori di calcolo. Da ottimizzare in fase 7.
- Il pacchetto principale dell'app è 0,8 MB: da dividere in fase 7.
- Le impronte dei capi **già esistenti** si calcoleranno con la rianalisi in coda della fase 2.

## Fase 2 — Comprensione dei capi (prossima)
- Rianalisi in coda dei capi esistenti, con avanzamento e ripresa.
- Palette OKLab con k-means, peso visivo e sottotoni.
- Attributi FashionCLIP **calibrati** con "non so": prima fantasia e colore, che la prova di dicembre indica affidabili; poi gli altri, solo se superano la soglia misurata.
- Formalità, sportività e raffinatezza individuali: classificatore addestrato sulle impronte, perché lo zero-shot si è dimostrato inaffidabile.
- Sezione "Dettagli avanzati" nella scheda del capo, con correzioni manuali mai sovrascritte.
