# Atelier 2.0 — Roadmap e avanzamento

Documento di progetto completo: [BRIEFING.md](BRIEFING.md) · Architettura: [ARCHITETTURA.md](ARCHITETTURA.md) · Decisioni: [DECISIONI.md](DECISIONI.md) · Benchmark: [benchmark/](benchmark/)

| Fase | Stato |
|---|---|
| 1. Fondamenta | ✅ completata (13/12/2026) |
| 2. Comprensione dei capi | ✅ completata (13/12/2026) |
| 3. Motore outfit 2.0 | ⏳ prossima |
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

## Fase 2 — Comprensione dei capi ✅

**Fatto:**
- **Profilo completo di ogni capo** (`src/intelligence/profile.ts`, analisi versione 2), calcolato nel Worker e salvato in `profiles`:
  - impronta FashionCLIP;
  - palette;
  - attributi con sicurezza;
  - forma;
  - profilo di stile;
  - punteggi (formalità individuale, sportività, raffinatezza, presenza).
- **Rianalisi in coda** (`intelligence/reanalyze.ts`):
  - all'avvio aggiorna i capi senza profilo, con un profilo vecchio o con tipo/categoria cambiati;
  - avanzamento visibile nell'Armadio, ripresa automatica, "Rianalizza tutti i capi" in Profilo.
- **Palette OKLab** (`intelligence/color.ts`):
  - k-means sui pixel interni allo scontorno (bordi erosi), ombre unite allo stesso colore;
  - per ogni colore: quota, luminosità, croma, tinta, sottotono, contrasto e complessità;
  - nome tra i 25 scelto in due passi (neutro o colore; poi tinta, intensità e infine luminosità), con regola dedicata per il denim.
- **Attributi FashionCLIP con soglie misurate** (`attribute-defs.ts`, `attributes.ts`, `attribute-thresholds.json`):
  - fantasia, grafiche, volume, gamba, lunghezza, collo, chiusura, superficie, effetto vissuto, lavaggio, profilo di stile;
  - la sicurezza è il margine tra prima e seconda classe, non la softmax;
  - sotto soglia l'attributo resta "non so".
- **Forma dallo scontorno** (`silhouette.ts`): rapporto orlo/vita dei pantaloni, cioè gamba stretta, dritta o ampia.
- **Formalità individuale:** classificatore addestrato (`scripts/train-formality.mjs`, `formality-model.json`) sulle impronte di 1.646 capi d'abbigliamento maschili pubblici. Il tipo resta l'ancora.
- **Nuovi tipi:** polo in maglia e giacca-camicia (overshirt).
- **"Dettagli avanzati" nella scheda del capo:**
  - palette con "usa questo colore";
  - attributi con livello di sicurezza;
  - stile e punteggi;
  - correzioni manuali mai sovrascritte dalle rianalisi (verificato).
- **Strumenti:**
  - `scripts/collect-training-embeddings.mjs` (dati di addestramento);
  - `bench/attributes.mjs` (precisione e soglie degli attributi);
  - 11 nuovi test (26 in totale).

**Misure:**

| Cosa | Risultato |
|---|---|
| Colori sui 18 capi reali | 12/18 plausibili con il metodo iniziale, **18/18** dopo la correzione neutri/tinta e la regola denim (giudizio a vista sulle foto) |
| Fantasia (581 capi) | 62% contro 43% del caso; quando è "sicura" **89%** (171 capi) |
| Formalità, dentro lo stesso tipo (abbigliamento) | **84%** contro 78% del solo tipo (camicie 90% contro 71%, giacche 69% contro 55%, pantaloni 69% contro 60%) |
| Grafiche, collo, chiusura, superficie, vissuto, lavaggio | Non battono il caso, oppure meno di 20 casi verificati → mai oltre "stima incerta" |
| Volume e lunghezza da FashionCLIP | Falliti sui capi reali (36% e 29%) → sostituiti dalla forma dello scontorno, solo sui segnali netti |
| Analisi dei 18 capi reali nel browser | 17 s in tutto, a modello già scaricato, interfaccia fluida |
| Motori outfit (benchmark) | Invariati: 0 violazioni. Il motore userà i profili dalla fase 3 |

**Limiti dichiarati:**
- vestibilità su di te e tessuto reale non si ricavano da una foto: sono stime correggibili;
- sull'armadio reale mancano scarpe e accessori.

## Fase 3 — Motore outfit 2.0 (prossima)
- Formule di look; silhouette e proporzioni dalla gamba e dal volume; colore sull'intero outfit pesato per superficie (palette OKLab).
- Ricerca branch-and-bound/beam su coppie precalcolate, punteggi separati, varietà MMR, livelli di creatività, sostituzioni ordinate, blocco di più capi, variazioni.
- Primo confronto alla cieca contro il motore v1.
