# Decisioni tecniche

Registro delle scelte, con il motivo. Le più recenti in alto.

### 13/12/2026 — Motore 2.0: beam search larga invece di branch-and-bound
Il punteggio globale (colore sull'intero outfit, gerarchia, texture) non si scompone in somme di coppie, quindi un limite superiore affidabile per il branch-and-bound non c'è. La beam è guidata da punteggi dei capi e delle coppie e poi ogni outfit completo è valutato col punteggio vero. Misurato contro la ricerca esaustiva: con larghezza 28 trovava il miglior outfit nel 47–83% dei casi, con 80 nell'83–95%, con scarto medio sotto 0,002 su 1. Scelta 80: ~85 ms con 60 capi sul PC.

### 13/12/2026 — Nessun capo in più di metà del mazzo
Sul tuo armadio reale (2 soli capispalla) il bomber e la felpa marrone comparivano in 6 proposte su 8. MMR da solo non bastava: ora un capo non bloccato può stare al massimo in metà del mazzo.

### 13/12/2026 — La formula si dichiara solo se rispettata
Se l'outfit non segue davvero la strategia di colore e i capi della formula, il titolino dice "Ispirato a: …" e la spiegazione non usa l'idea della formula, invece di descriverlo con un'idea che non corrisponde.

### 13/12/2026 — Stime incerte del tessuto non usate dal motore
Sul tuo armadio, FashionCLIP dava "denim" a un chino beige e "felpata" a una polo. Il motore usa la superficie solo se scelta a mano o stimata almeno "probabile"; altrimenti la deduce da materiale e tipo.

### 13/12/2026 — Total black solo con il nero vero
Il blu navy è scuro ma non è nero: contarlo faceva chiamare "total black" outfit navy e beige.

### 13/12/2026 — Motore nella pagina, non nel Worker (per ora)
Un mazzo costa 12–35 ms sul tuo armadio: spostarlo nel Worker aggiungerebbe copie di dati (foto, impronte) senza un guadagno visibile. Il motore è fatto di funzioni pure, quindi lo spostamento resta facile se gli armadi crescono.

### 13/12/2026 — Lana, pelle e cashmere non sono "sportivi"
Nel dataset di addestramento le giacche "sport" sono k-way e simili: il classificatore dava il bomber di lana e il giubbotto di pelle dell'armadio reale come sportivi. Per i materiali nobili la probabilità "sport" passa a "casual" e la formalità non può scendere di oltre 0,3.

### 13/12/2026 — Formalità: classificatore solo sull'abbigliamento, con il tipo come ancora
Regressione logistica multinomiale (casual, formale, sportivo) sulle impronte FashionCLIP, con peso radice per le classi rare e validazione incrociata a 5 blocchi.
- **Abbigliamento:** dentro lo stesso tipo indovina l'84%, contro il 78% del solo tipo.
- **Scarpe e accessori:** peggiorava (tende a vedere "formale" o "sportivo" dove il tipo basta), quindi lì non si usa.
- La formalità finale è il tipo, più il 40% dello scostamento stimato, limitato a ±1.

### 13/12/2026 — Volume e lunghezza dalla forma, non da FashionCLIP
Sui capi reali, tutti oversize, FashionCLIP ha indovinato il volume nel 36% e la lunghezza nel 29%: in una foto stesa non "vede" la vestibilità. Si usa la forma dello scontorno.
- **Pantaloni:** rapporto orlo/vita. Coerente con i 7 pantaloni ampi reali e con i test sintetici di gamba stretta e dritta.
- **Parte alta:** le maniche falsano le misure, quindi si stima solo il segnale netto (capo molto più largo che alto = corto e squadrato).

### 13/12/2026 — Sicurezza degli attributi = margine, con soglie misurate
Per ogni attributo, `bench/attributes.mjs` misura la precisione per margine su 882 capi etichettati e fissa le soglie: media al 75% di precisione, alta al 90%. Se l'attributo non batte il caso di almeno 5 punti, o ha meno di 20 casi, la sicurezza non supera "bassa". Le soglie sono in `attribute-thresholds.json`, insieme alle misure.

### 13/12/2026 — Nomi dei colori in due passi
Il "colore più vicino" in OKLab sbagliava 6 capi su 18: grigio chiaro letto come beige, marrone scuro come antracite, salvia come grigio, denim slavato come grigio. Ora si decide prima se il colore è un neutro (croma bassa); poi tra i colori pesano soprattutto la tinta e l'intensità e poco la luminosità, perché le ombre non cambiano il colore. Per i capi in denim, i blu restano "denim". Risultato: 18 su 18 plausibili.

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
