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

## Fase 3 — Motore outfit 2.0 ✅ (manca il tuo confronto alla cieca)

**Fatto** (`src/engine/v2/`, funzioni pure, nessun accesso al database):
- **26 formule di look come dati** (`formulas.ts`):
  - Clean minimal, Elevated casual, Streetwear contemporaneo, Old money, Quiet luxury, Scandi, Workwear, Smart casual, Preppy, Business casual, Sartoriale rilassato, Classico moderno, Athleisure, Sportivo, Total black, Tono su tono, Estate mediterranea, Inverno urbano, Vintage, High-low, Pezzo protagonista, Weekend, Sera casual, Strati d'autunno, Sera minimal, Color blocking;
  - ognuna ha livello di cura, fascia di formalità, stile, capi preferiti ed evitati per ruolo, strategia cromatica, regola dei volumi, fascia termica, eccezioni (denim su denim, high-low…) e grado di audacia.
- **Caratteristiche dei capi** (`features.ts`): profilo della fase 2 quando c'è, altrimenti stime dal tipo e dal colore, con affidabilità più bassa. Le stime incerte del tessuto non si usano.
- **Punteggio separato** (`score.ts`), ogni parte tra 0 e 1 e mediata (non cresce col numero di capi):
  - qualità = colore, silhouette, coerenza, gerarchia, texture, formula, coppie;
  - contesto = livello di cura, comfort termico, meteo, occasione, stagione;
  - preferenza = gusti dai voti e "Il mio stile", con peso che cresce con i voti;
  - rotazione = capi appena messi, proposte recenti, capi dimenticati; conta poco e mai sotto la soglia di qualità.
- **Colore sull'intero outfit,** pesato per superficie visibile (un cappotto conta più di una scarpa): total black, tono su tono, neutri caldi/freddi, neutri + accento, analoghi, complementari, contrasti difficili, molti colori; ripetizione alto/basso; due fantasie.
- **Ricerca** (`search.ts`): formule realizzabili con il tuo armadio → beam search (larghezza 80, con varietà nel fascio) su ruoli e strati facoltativi, guidata da punteggi dei capi e delle coppie in cache → punteggio globale → accessorio solo se migliora → soglia di qualità → mazzo vario con MMR (nessun capo in più di metà del mazzo).
- **Nello Stylist:**
  - un **mazzo** di 8 proposte da sfogliare;
  - **creatività** Sicuro / Bilanciato / Creativo;
  - **lucchetto** su ogni capo (più capi insieme);
  - **"cambia"** apre le alternative **ordinate** da come cambiano l'outfit intero, con il motivo;
  - **10 variazioni a un tocco** (più elegante, più casual, più colore, più minimal, più streetwear, più comodo, più caldo, più leggero, solo le scarpe, stessi colori): se non sono realizzabili lo dice;
  - spiegazione onesta: la formula si dichiara solo se l'outfit la rispetta, altrimenti il titolino dice "Ispirato a".
- **Confronto alla cieca** (Profilo): due outfit per la stessa giornata, motore nuovo e v1 in ordine casuale; il risultato si vede solo nel Profilo.
- **Strumenti:** `bench/study.ts` (beam contro esaustiva, ablation), `bench/peek.mjs` (lettura a occhio dei mazzi), 14 nuovi test (40 in totale).

**Misure** (`docs/benchmark/2026-12-13-fase-3.md`; armadi sintetici, semi fissi):

| Cosa | Motore v1 | Motore 2.0 |
|---|---|---|
| Violazioni dei vincoli (3.600 outfit) | 0% | **0%** |
| Diversità dei 5 outfit di una sessione | 0,745 | **0,803** |
| Coppie quasi identiche | 2% | **1,3%** |
| Copertura dell'armadio | 97,1% | **98,5%** |
| Tempo per un mazzo (PC) | — | 10–20 ms con 20–30 capi, ~85 ms con 60 |
| Tempo sul tuo armadio reale (18 capi, browser) | — | 12–35 ms |

| Beam contro ricerca esaustiva (stesso punteggio) | 20 capi | 30 capi |
|---|---|---|
| Stesso primo outfit | 95% | 83% |
| Punteggio perso in media (scala 0–1) | 0,0005 | 0,0014 |

Ablation (quanto spesso cambia il primo outfit togliendo una parte): colore 68%, coerenza 38%, formula 25%, coppie 17%, gerarchia 17%, texture 7%, silhouette 5%. La silhouette conta poco perché le forme sono misurate solo sui capi analizzati e con fiducia bassa.

**Ancora da fare:**
- **Il tuo confronto alla cieca** (almeno 50 coppie): obiettivo da misurare, non promesso, nuovo motore preferito oltre il 65% delle volte.
- Il motore gira nella pagina (pochi ms): il Worker non serve per ora, si rivaluta con armadi più grandi.

**Limiti dichiarati:**
- le metriche automatiche misurano vincoli, varietà e velocità, non la bellezza;
- formule e pesi sono conoscenza di styling scritta a mano: il confronto alla cieca e la fase 4 diranno dove correggerli.
