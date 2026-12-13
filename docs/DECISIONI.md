# Decisioni tecniche

Registro delle scelte, con il motivo. Le più recenti in alto.

### 13/12/2026 — Scontorno in un Web Worker nostro
L'opzione `proxyToWorker` di @imgly/background-removal **non** eliminava il blocco: misurati 16,6 s di pagina ferma. Lo stesso codice in un Worker nostro scende a un frame massimo di 7 ms. Se il Worker non parte, resta la riserva nella pagina.

### 13/12/2026 — Worker come moduli ES (`worker.format: 'es'`)
transformers.js e lo scontorno usano import dinamici, che i Worker "classici" (iife) non supportano. Safari li supporta dalla versione 15.

### 13/12/2026 — Vincoli fuori dal punteggio
Prima, per esempio, gli shorts col freddo erano "−12 punti": un outfit poteva comunque vincere se aveva altri punti a favore. Ora sono esclusi a monte e ricontrollati alla fine (`engine/constraints.ts`). Le fasce intermedie (shorts tra 19° e 21°, capi leggeri tra 16° e 19°) restano preferenze.

### 13/12/2026 — Occasione + tono, invece del solo "look"
L'occasione porta con sé più informazioni del look: comodità, praticità e shorts ammessi. Il tono resta per chi vuole forzarlo, e "Auto" segue l'occasione. I vecchi valori (casual, smart, elegante, sportivo) sono ancora accettati come occasione, quindi il benchmark e gli outfit vecchi funzionano.

### 13/12/2026 — Meteo orario e temperatura percepita del modello
Si usa `apparent_temperature` di Open-Meteo per la fascia oraria, invece di "media di min e max meno 2° se c'è vento". La previsione completa (48 ore) resta salvata e si usa offline con la sua data; c'è anche il meteo a mano.

### 12/12/2026 — Backup .zip a pezzi (fflate)
Il vecchio backup era un'unica stringa JSON con le foto in base64 (+33%), costruita in memoria: rischiosa su iPhone con molti capi. Lo ZIP si costruisce un file alla volta e non ricomprime le foto. Si aggiunge solo `fflate` (~8 KB).

### 12/12/2026 — Test in ambiente Node
Con happy-dom, i Blob non sopravvivono a IndexedDB finto. In ambiente Node (Blob nativi + fake-indexeddb) i test di backup verificano davvero i byte delle foto.

### 12/12/2026 — Benchmark con semi fissi e motore congelato
Ogni confronto è ripetibile: stessi armadi sintetici, stessi scenari, stessa sequenza casuale. Il motore v1 è congelato in `src/engine/legacy`, con le sue soglie incorporate, così non cambia quando evolve il resto del codice.

### 12/12/2026 — FashionCLIP: prova sul campo prima di usare gli attributi
Su 1.528 capi maschili etichettati (foto piccole, quindi risultati per difetto):
- **fantasia:** 69% (97% sul terzo più sicuro);
- **colore:** 65% (87% sul terzo più sicuro);
- **uso/formalità in zero-shot:** 29%, sotto il caso;
- **vestibilità:** nessun segnale.

Ogni attributo entra nell'app solo dopo una prova simile. La formalità servirà un classificatore addestrato.
