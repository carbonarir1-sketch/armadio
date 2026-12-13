# Atelier 2.0 — Briefing progettuale

*12 dicembre 2026 · Approvato il 13 dicembre 2026. Documento di progetto di Atelier 2.0.*

---

## 0. In breve

- **Lo stato attuale:** l'app è solida come base (armadio, scontorno, riconoscimento, diario, offline), ma il motore degli outfit è il punto debole.
  - Guarda **60 combinazioni su circa 800.000 possibili** (armadio di 60 capi, giornata fredda).
  - Conosce di ogni capo **solo tipo, un colore e un'eleganza fissa per tipo**.
  - Impara i gusti **solo per singoli capi già votati**.
- **La strada:** non riscrivere tutto, ma costruire sotto l'app tre "cervelli" nuovi e cambiare il modo di cercare gli outfit.
  1. **Profilo di ogni capo:** impronta FashionCLIP salvata, attributi con grado di sicurezza, palette vera in OKLCH, formalità individuale.
  2. **Grammatica dello styling:** formule di look, silhouette, protagonista del look, armonie cromatiche sull'intero outfit.
  3. **Modello del tuo gusto:** basato sulle *caratteristiche* degli outfit, non sugli ID, con incertezza ed esplorazione controllata.
- **La ricerca:** guidata dalle formule e potata in modo intelligente. Con 20–60 capi si può valutare **molto** di più, fino quasi a tutto, in un Web Worker.
- **Come sapremo se funziona:** il successo si misura con **confronti alla cieca** vecchio/nuovo motore fatti da te. Non con i test che controllano le nostre stesse regole.
- **I limiti onesti:**
  - dalle foto alcune cose (vestibilità sul corpo, tessuto reale) **non si possono sapere** con certezza;
  - i dataset di outfit maschili utilizzabili legalmente sono **pochi**, quindi il modello addestrato su outfit reali resta una fase sperimentale.

---

## 1. Stato attuale (cosa ho analizzato e misurato)

### 1.1 Architettura
- **Codice:** circa 4.000 righe tra React 19, TypeScript, Vite 8, Tailwind 4 e Motion.
- **Database:** Dexie (IndexedDB), con due tabelle: `items` (capi) e `outfits` (proposte votate e diario). Le impostazioni stanno in localStorage.
- **Modelli AI sul telefono:**
  - **scontorno** con @imgly/background-removal (ISNet quantizzato);
  - **riconoscimento** con Marqo-FashionCLIP (solo la parte visiva, quantizzata q8, 87 MB) tramite transformers.js 4 su WASM. Le descrizioni testuali dei 64 tipi sono precalcolate sul PC: il modello del testo (254 MB) **non** va sul telefono.
- **Offline:** service worker (Workbox) con cache dei modelli e dei `.wasm` al primo uso.
- **Motore outfit:** `src/lib/outfit.ts`, circa 520 righe di regole con pesi scritti a mano.

### 1.2 Misure fatte oggi
- **Velocità del motore attuale** (PC, armadi sintetici):

| Armadio | Tempo per outfit | Combinazioni complete possibili (freddo, 6 slot) | Combinazioni valutate oggi |
|---|---|---|---|
| 20 capi | 3,5 ms | 1.350 | 60 |
| 40 capi | 5,9 ms | 75.600 | 60 |
| 60 capi | 9,0 ms | 806.400 | 60 |

  → C'è un margine enorme. Con i punteggi tra coppie di capi precalcolati, si può esplorare una parte molto più grande dello spazio (con 20–40 capi anche tutto) restando sotto il secondo, anche sul telefono.

- **Cosa riconosce davvero FashionCLIP:** l'ho provato sul campo su capi **maschili** di un dataset pubblico con etichette vere. I risultati sono in **§ 3.2**.

### 1.3 Cosa funziona bene (da conservare)
- Flusso di aggiunta capi: foto multiple in coda, scontorno, colore, tipo, bozze da confermare.
- Riconoscimento del tipo: 74–92% a seconda del set di prova.
- Interfaccia attuale: Geist, card da sfogliare, diario, lavatrice, "parti da un capo".
- Vincoli rispettati: zero server, zero chiavi, offline, dati solo sul telefono.

---

## 2. Problemi individuati

### 2.1 Motore degli outfit
1. **Ricerca miope.**
   - Sceglie i capi uno alla volta in ordine fisso (sotto → maglia → top → giacca → scarpe): il primo capo condiziona tutto.
   - 60 tentativi casuali coprono una frazione minima delle possibilità, e scarta presto capi che da soli sembrano "deboli" ma creerebbero ottimi abbinamenti.
2. **Punteggio non interpretabile.**
   - Somma di decine di regole con pesi arbitrari, che dipende dall'ordine di scelta.
   - Alcuni criteri sono **contati due volte**: l'eleganza sia nel punteggio del capo sia nella coerenza tra capi; i colori neutri sia nella regola dei colori forti sia nel contrasto alto/basso.
   - Gli outfit con più capi non sono confrontabili con quelli con meno.
3. **Vincoli, preferenze e gusto mescolati.**
   - Gli shorts col freddo sono una "penalità −12", non un divieto.
   - Al contrario, regole di stile discutibili sono penalità forti: denim su denim −4, nero + blu −1,5, top e pantaloni dello stesso colore −3.
4. **Lo sportivo è il gradino più basso dell'eleganza**, non uno stile a sé.
5. **Nessun concetto di:**
   - protagonista del look;
   - silhouette e proporzioni;
   - texture;
   - terzo pezzo;
   - peso visivo dei colori (un piccolo logo rosso vale quanto un cappotto rosso).
6. **Colore:** un'etichetta su 25, presa dal colore medio dell'immagine, con il secondo colore solo a mano. Niente palette, niente sottotoni, niente percentuali.
7. **Formalità:** fissa per tipo di capo (tutte le felpe valgono 1).
8. **Gusti:**
   - imparati per ID di capo e coppie di ID: un capo nuovo parte da zero anche se è quasi uguale a uno che ami;
   - il "non mi piace" punisce tutti i capi dell'outfit allo stesso modo, senza sapere il perché.
9. **Varietà:** misurata solo come "capi in comune": due t-shirt bianche quasi identiche risultano "diverse".
10. **Collage:** 4 schemi fissi di posizioni.

### 2.2 Struttura e affidabilità
- **Modelli nel thread principale:** riconoscimento e analisi girano sulla pagina, non in un Web Worker, quindi durante l'analisi l'interfaccia può scattare.
- **Impronte FashionCLIP buttate via:** vengono calcolate e poi scartate, invece di essere salvate. Rianalizzare l'armadio richiede di ricalcolarle.
- **Backup a rischio di memoria:** è un unico JSON con tutte le foto in base64, costruito in memoria. Con 60+ capi su iPhone può esaurire la memoria. Meglio un archivio ZIP a pezzi.
- **Database:** versione 1 senza campi di versione dell'analisi. L'indice `worn` su un valore vero/falso è inutile, perché IndexedDB non indicizza i booleani.
- **Banco di prova fuori dal repository:** gli script di prova degli outfit vivono fuori dal progetto e non ci sono test automatici.
- **Meteo:** solo valori giornalieri (min/max), nessuna fascia oraria, umidità o temperatura percepita del modello.

---

## 3. Fashion Intelligence — comprensione dei capi

### 3.1 Profilo del capo (nuova tabella `profiles`, uno per capo)
- **Impronta FashionCLIP (512 numeri):**
  - calcolata una sola volta all'importazione o alla rianalisi;
  - salvata come `Float32Array` (2 KB per capo);
  - con versione del modello e dell'analisi.
- **Attributi:** ognuno con un **valore**, un **grado di sicurezza** (alto, medio, basso o sconosciuto) e una **fonte** (modello oppure "corretto da te"). Le correzioni manuali non vengono mai sovrascritte da una rianalisi.
- **Palette** (vedi § 4) e **punteggi derivati:**
  - formalità individuale;
  - sportività;
  - raffinatezza;
  - peso visivo;
  - complessità;
  - volume;
  - profilo di stile su più dimensioni (minimal, streetwear, sartoriale, old money / quiet luxury, preppy, workwear, athleisure, vintage, scandinavo…).
- **Rianalisi automatica:** in coda, quando cambia la versione dell'analisi, con avanzamento reale e ripresa se interrotta.

### 3.2 Quanto è affidabile FashionCLIP sugli attributi (misura reale)
**Come ho fatto la prova:**
- **Dati:** 1.528 capi maschili del dataset pubblico *fashion-product-images-small*, con etichette vere (nome del prodotto, uso, colore).
- **Modello:** lo **stesso** FashionCLIP q8 dell'app, in zero-shot con descrizioni in inglese.
- **Impronte:** **512 numeri** per capo, 257 ms per immagine sul PC.
- **Limite della prova:** le foto del dataset sono **molto piccole** (circa 60×80 px), quindi i risultati sono un limite **inferiore**. Le tue foto scontornate sono molto più nitide.

| Attributo | Capi | Risultato | Tirando a indovinare* | Sul 30% più sicuro | Giudizio |
|---|---|---|---|---|---|
| Fantasia (tinta unita / righe / quadri / stampa) | 376 | **69%** | 30% | **97%** | ✅ Utilizzabile, con soglia di sicurezza |
| Colore (17 colori) | 1.489 | **65%** | 22% | **87%** | ✅ Utile come **secondo parere** accanto all'analisi dei pixel |
| Collo (polo / girocollo…) | 107 | 87% | 93% | 100% | ⚠️ Non giudicabile: quasi tutte polo nel campione |
| Uso / formalità (casual / formale / sport) | 1.520 | **29%** | 75% | 23% | ❌ Zero-shot **inaffidabile**: serve un classificatore addestrato |
| Vestibilità (slim / regular) | 22 | 23% | 95% | 0% | ❌ Campione minimo e segnale assente: dalla foto non si ricava |

\* Percentuale ottenuta dicendo sempre la risposta più frequente nel campione.

**Cosa ne ricavo:**
1. **Fantasie e colori:** FashionCLIP li riconosce bene **quando è sicuro**. Con una soglia sul margine si arriva al 97% per le fantasie, lasciando "non so" sui casi dubbi.
2. **Formalità:** chiesta direttamente, il modello sbaglia (29%). Va **addestrato** sul PC un piccolo classificatore sulle impronte, oppure stimata combinando più segnali (§ 3.4), e validata sui dati prima di usarla.
3. **Vestibilità:** da una foto stesa il modello **non** la ricava. Sarà una stima prudente di silhouette (ampio / dritto / aderente) con sicurezza bassa e correzione manuale facile, come temevo.
4. **Ogni nuovo attributo** (scollo, cappuccio, zip, texture, loghi, stile…) passerà per lo **stesso tipo di prova** prima di entrare nell'app.

### 3.3 Come estraggo gli attributi
- **Zero-shot con più descrizioni per classe**, specifiche per categoria (le domande per i pantaloni non sono quelle per le scarpe), più una classe "non so".
- **Calibrazione sul PC:** per ogni attributo misuro su dati etichettati quale **margine** tra prima e seconda classe garantisce una buona precisione. Sotto quel margine, l'attributo resta "sconosciuto". Non uso la softmax come se fosse una probabilità.
- **Dove lo zero-shot non basta,** valuto **piccoli classificatori lineari** addestrati sul PC sulle impronte FashionCLIP, partendo da dataset con attributi etichettati e licenza compatibile. Il risultato è un file di pochi KB e un calcolo istantaneo sul telefono. Li adotto solo se battono lo zero-shot sul banco di prova.
- **Ogni attributo va in produzione solo se supera una soglia misurata.** Gli altri restano manuali (nella sezione "Dettagli avanzati" della scheda, chiusa di default).
- **Fit e proporzioni sul corpo:** da una foto stesa di un capo si possono stimare tendenze come ampio, dritto o aderente, ma **non** la vestibilità su di te. Li tratterò come stime a bassa sicurezza, correggibili con un tocco.

### 3.4 Formalità individuale
Separo quattro misure diverse:
- **formalità assoluta** (1–5);
- **formalità relativa al tuo armadio**;
- **raffinatezza estetica** (una felpa minimal in tinta unita può essere raffinata);
- **sportività**.

Le calcolo combinando: punto di partenza del tipo + confronto zero-shot ("capo elegante e minimal" contro "capo sportivo con grafiche vistose") + grafiche e loghi + palette. Ogni contributo è pesato per la sua sicurezza.

---

## 4. Color Intelligence

- **Estrazione:**
  - pixel dello scontorno con trasparenza quasi nulla, bordi erosi di 2–3 px per togliere gli aloni;
  - conversione in **OKLab**;
  - **k-means** (k scelto da 2 a 5);
  - unione dei gruppi troppo vicini (ΔE OKLab);
  - correzione delle ombre: i gruppi con stessa tinta e solo luminosità diversa diventano un unico colore.
  - Risultato: colore dominante, secondari e accenti con **% di superficie**, luminosità, croma, tinta, sottotono caldo/freddo/neutro, contrasto interno e complessità.
  - Le 25 etichette restano per filtri e nomi.
- **Peso visivo nell'outfit:** superficie del colore × area visibile del capo nella composizione × intensità (croma) × occlusione degli strati. Esempio: il cappotto copre il busto; il maglione sotto un cappotto aperto si vede in parte.
- **Armonie riconosciute sull'intero outfit:** monocromatico, total black, tono su tono, neutri caldi, neutri freddi, earth tones, pastello, desaturati, analoghi, complementari, complementari divisi, neutri + accento, color blocking, alto/basso contrasto. Il **60-30-10** è uno dei criteri, non una legge.
- **Regola corretta:** i "colori forti consentiti" dipendono dal **peso visivo**, non dal numero di capi colorati.
- **Libreria:** nessuna dipendenza pesante. Conversioni OKLab/OKLCH e k-means sono circa 150 righe nostre e girano nel Worker.

---

## 5. Fashion Grammar — conoscenza dello styling

### 5.1 Tre livelli di regole, separati
1. **Vincoli obbligatori** (l'outfit viene scartato):
   - capi disponibili e puliti;
   - un solo capo per slot;
   - strati fisicamente possibili;
   - minimi termici;
   - niente shorts sotto una certa temperatura percepita;
   - capi bloccati rispettati.
2. **Preferenze di contesto:** occasione, meteo orario, comfort termico personale, praticità.
3. **Regole di stile flessibili:** dipendono dalla **formula** del look.
   - Esempi: oversize + pantalone ampio va bene nello streetwear e no nel sartoriale; denim su denim va bene nel workwear con lavaggi diversi; nero + navy va bene nel minimal serale.

### 5.2 Formule di look (circa 28, come dati, non codice)
- **Contenuto di ogni formula:**
  - identità;
  - occasioni;
  - fascia di formalità;
  - per ogni ruolo (protagonista, base, terzo pezzo, scarpe, accessorio) i tipi e gli attributi preferiti, con alternative;
  - silhouette ideale;
  - strategia cromatica;
  - texture;
  - regole di layering;
  - fascia termica;
  - variazioni possibili.
- **Formule previste:** Clean minimal, Elevated casual, Contemporary streetwear, Old money, Quiet luxury, Scandi minimal, Modern workwear, Smart casual, Preppy, Business casual, Relaxed tailoring, Modern classic, Athleisure, Sporty casual, Monochrome, Tonal, Mediterranean summer, Urban winter, Vintage casual, High-low, Statement piece, Weekend, Evening casual, Layered autumn, Minimal evening, più quelle che emergeranno dalla ricerca.
- **Uso flessibile:** il motore parte da **un'intenzione** (formula + occasione + meteo) e la adatta al tuo armadio. Una formula si interpreta in più modi e si scarta se il tuo armadio non la sostiene.

### 5.3 Silhouette, protagonista e tecniche
- **Silhouette:** volumi alto/basso, lunghezza della giacca rispetto agli strati, ampiezza del pantalone rispetto al peso della scarpa, struttura, compatibilità fisica degli strati. Le regole sono **diverse per formula**.
- **Tecniche, ognuna come funzione che riconosce quando si applica e quanto contribuisce:**
  - protagonista unico e gerarchia visiva;
  - terzo pezzo;
  - sandwich dressing e bookending (ripetere un colore in alto e in basso);
  - contrasto di texture;
  - pattern mixing a scale diverse;
  - high-low;
  - ripetizione del colore;
  - layering intenzionale;
  - coordinamento scarpe/cintura/accessori.
- **Revisione delle regole attuali:** denim su denim, nero + navy, top e pantalone dello stesso colore, due fantasie, camicia sotto maglieria, giacca anche come scelta estetica e non solo per il freddo.

---

## 6. Outfit Engine 2.0

### 6.1 Ricerca
1. **Contesto:** occasione, meteo orario, creatività scelta, capi bloccati.
2. **Filtro con i vincoli obbligatori.**
3. **Formule realizzabili:** quelle per cui hai capi sufficienti in ogni ruolo.
4. **Ricerca per ogni formula:** **branch-and-bound** su ruoli e slot, usando **matrici di compatibilità tra coppie precalcolate** (top–pantalone, pantalone–scarpe, maglia–top, giacca–maglia, giacca–pantalone, accessorio–outfit) e un limite superiore del punteggio per scartare i rami senza speranza. Con armadi piccoli è **esaustiva**; oltre una soglia di tempo passa a **beam search** larga. Confronterò le due sul banco di prova.
5. **Punteggio globale** di ogni outfit completo (§ 6.2).
6. **Diversificazione MMR:** tra i migliori scelgo i 5–10 più diversi. La somiglianza tiene conto di capi in comune **pesati dalla somiglianza visiva**, palette, silhouette e formula.
7. **Tutto in un Web Worker,** con cache dei profili e delle matrici. Obiettivo: meno di 1 secondo con 60 capi dopo il precalcolo, da misurare sul telefono.

### 6.2 Punteggio, separato e leggibile (ogni parte tra 0 e 1)
- **Qualità:** armonia cromatica, silhouette, coerenza di stile, gerarchia e protagonista, texture, compatibilità tra coppie. È una media pesata, quindi **non cresce con il numero di capi**.
- **Contesto:** occasione, comfort termico, praticità.
- **Preferenza:** il tuo modello personale (§ 7), con peso che cresce con i dati raccolti.
- **Novità**, **rotazione** (solo a parità di qualità: sotto una **soglia minima di qualità** non può mai far passare un outfit) e **affidabilità** (quanto ci fidiamo degli attributi usati).
- **Creatività:**
  - **Sicuro:** formule e palette che conosci e approvi;
  - **Bilanciato:** variazioni del tuo stile;
  - **Creativo:** formule nuove, contrasti, statement.

  Sempre sopra la soglia di qualità. Le proporzioni 70/20/10 sono un punto di partenza da adattare.

### 6.3 Sostituzioni, blocchi, variazioni
- **Cambio di un capo:** le alternative sono **ordinate** per come migliorano l'outfit intero, con anteprima.
- **Blocco** di uno o più capi (lucchetto sulla card).
- **Variazioni a un tocco:** più elegante, più casual, più minimal, più streetwear, più colore, più originale, più comodo, più caldo, più leggero, cambia solo le scarpe, stessa palette, stessa silhouette. Ognuna è un nuovo obiettivo per la ricerca, non una pescata a caso.

### 6.4 Compatibilità appresa (fase sperimentale, § 9)
Prima si fa con regole e attributi. La parte appresa da outfit reali si aggiunge **solo se batte** il motore ibrido nei test.

---

## 7. Personal Taste AI

- **Style DNA:** circa 40–60 caratteristiche per outfit:
  - stili;
  - formalità e sportività;
  - strategia di palette, contrasto e sottotono;
  - silhouette e fit;
  - texture;
  - fantasie;
  - layering;
  - tipo di scarpe;
  - quanto è minimal o creativo;
  - occasione.
- **Modello:** **regressione logistica bayesiana online** (pesi con media e incertezza, aggiornata a ogni evento).
  - Usa sia valutazioni singole (mi piace/non mi piace/indossato) sia **confronti a coppie** (Bradley–Terry sulla stessa scala).
  - Valori iniziali neutri e regolarizzazione forte: con pochi dati il modello conta poco, e il suo peso cresce col numero di feedback affidabili.
  - **Thompson sampling** per l'esplorazione controllata: provo a volte direzioni su cui il modello è incerto, ma solo tra outfit di qualità.
  - Ho scelto questa combinazione rispetto alle alternative (learning-to-rank complesso, bandit contestuali pieni) perché con poche decine di feedback è la più stabile e spiegabile.
- **Generalizzazione ai capi:** un'affinità per capo calcolata dalle **impronte FashionCLIP** dei capi che ami o boccia, nella stessa categoria e pesata per somiglianza. Così un capo nuovo eredita in parte i gusti, ma solo se la somiglianza è alta.
- **Feedback intelligenti:**
  - distinguo mi piace, non mi piace, indossato, salvato, **saltato** (segnale debole, non negativo), modificato, capo sostituito, confronto e comfort termico;
  - dopo un "non mi piace" ti chiedo il motivo con un tocco (facoltativo) e il capo che non convince: impara la causa, non punisce tutto l'outfit.
- **Allena il tuo stylist:** confronti tra due outfit scelti per **massimizzare l'informazione** (differiscono su una caratteristica su cui il modello è più incerto), con le scelte "entrambi", "nessuno" e "salta".
- **Comfort termico:** "avevo freddo / stavo bene / avevo caldo" aggiorna una tua **correzione personale della temperatura** (con incertezza) e la stima del calore di ogni combinazione di strati.
- **Persistenza:**
  - eventi di feedback salvati con le caratteristiche e il contesto, più pesi e versione del modello;
  - dopo un aggiornamento dell'algoritmo il profilo si **ricalcola dagli eventi**, senza perdere l'apprendimento;
  - tutto entra nel backup.

---

## 8. Contesto, spiegazioni e nuove funzioni

- **Occasioni:** quotidianità, lavoro, università, cena, aperitivo, appuntamento, serata, discoteca, cerimonia, evento elegante, viaggio, passeggiata, sport, commissioni, vacanza, relax, sorprendimi. Ognuna ha requisiti di formalità, praticità, comfort e layering. I mood restano e si integrano con le formule.
- **Meteo orario Open-Meteo:**
  - temperatura percepita, pioggia e intensità, vento, umidità per la **fascia oraria** in cui sei fuori, con l'opzione dentro/fuori;
  - senza rete uso l'ultima previsione salvata (con data) oppure l'inserimento a mano.
- **Nota dello stylist:** generata **dai contributi reali** del punteggio:
  - idea del look;
  - protagonista e ruolo degli altri capi;
  - perché i colori funzionano;
  - proporzioni;
  - meteo;
  - cosa riflette il tuo gusto.
  - **Consigli di vestizione** (front tuck, maniche arrotolate, camicia aperta su t-shirt, giacca aperta…) solo se gli attributi del capo lo permettono con sicurezza sufficiente.
  - Niente LLM, niente frasi inventate.
- **Funzioni nuove, in ordine di roadmap:**
  - **Outfit Studio:** costruisci, sposti, blocchi, chiedi di completare o migliorare.
  - **Ispirazione da foto:**
    - prima con selezione manuale delle zone, impronta di ogni zona e capo più simile per categoria, più la palette;
    - poi valuto un modello locale di rilevamento dei capi;
    - mostro cosa è ricreabile, cosa è sostituito e cosa manca.
  - **Smart Shopping:** simula capi ipotetici (tipo + colore + attributi) e conta quanti **outfit di qualità** in più, quante formule e occasioni sblocca, e quali acquisti sono ridondanti. Più **"Analizza prima di acquistare"** con una foto in negozio.
  - **Pianificazione settimanale:** ottimizza la settimana intera con lavaggi, rotazione e varietà; esporta ICS.
  - **Modalità valigia:** massima copertura degli outfit con il minimo di capi; checklist.
  - **Altro:** preferiti, collezioni, ricerca nell'armadio, statistiche di versatilità, capi dimenticati, punti deboli dell'armadio, Style DNA visibile, cost per wear (se inserisci il prezzo, campo facoltativo da reintrodurre nei dettagli avanzati).
- **Ricerca a parole libere nell'armadio:** richiede il modello del testo sul telefono, almeno 60–250 MB da scaricare a parte. Propongo prima **ricerche guidate**, con testi precalcolati sul PC, e il modello del testo come **download facoltativo**.

---

## 9. Modello addestrato su outfit reali (sperimentale)

- **Dataset trovati:**
  - **Polyvore Outfits** (Vasileva et al. 2018): il mirror Hugging Face dichiara CC BY 4.0, ma ci sono fonti in disaccordo e i dati sono quasi tutti moda **femminile**.
  - **ASOS outfits** (Bettaney et al. 2019): circa 272.000 outfit **maschili** creati da stylist; da verificare disponibilità e licenza.
  - **Lookastic** (Yang et al. 2019): coppie maschili, licenza poco chiara.
  - **FashionStylist** (2026): piccolo, con 300 outfit maschili.
- **Procedura:**
  1. impronte FashionCLIP dei capi dei dataset utilizzabili;
  2. coppie positive (stesso outfit) e negative (stessa coppia di categorie, outfit diversi);
  3. **proiezioni per tipo di relazione** (type-aware) o piccola rete, addestrate sul PC di sviluppo;
  4. export in JSON od ONNX di pochi MB;
  5. valutazione con split **senza capi in comune** (niente data leakage) e poi confronto alla cieca nell'app.
- **La letteratura** riporta AUC fino a 0,95 su Polyvore con modelli basati su CLIP. Non è trasferibile così com'è al tuo armadio e alla moda maschile: lo **misureremo**.
- **Si adotta solo se migliora** il motore ibrido nei tuoi confronti alla cieca.

---

## 10. Interfaccia

- **Stylist:** al centro l'outfit, con occasione e meteo in alto, nome del look, palette, nota, consigli e azioni (salva, modifica, non mi piace, indosso). Le impostazioni avanzate vanno in un foglio che si apre su richiesta.
- **Flat lay dinamico:**
  - layout scelti per numero e tipo di capi, forma reale dello scontorno (riquadro dei pixel visibili) e strati;
  - sovrapposizioni controllate, ombre coerenti;
  - ogni capo resta toccabile;
  - nessuna alterazione dei colori.
- **Elaborazioni AI:** coda unica in Web Worker, avanzamento reale, ripresa dopo interruzione, gestione degli errori di memoria.
- **Modalità debug e Laboratorio** (nascosti nel Profilo): punteggi, formula, motivi di esclusione, tempi, versione, confronti alla cieca.
- **Stile:** Geist, bianco, spazio, foto grandi; niente gradienti, badge e punteggi in vista.

---

## 11. Architettura e dati

- **Nuove cartelle:**
  - `src/intelligence/`: FashionCLIP in Worker, attributi, colore OKLab, profili;
  - `src/engine/`: grammatica, formule, silhouette, layering, compatibilità, ricerca, punteggio, diversità, spiegazioni; puro TypeScript, testabile e usabile nel Worker;
  - `src/learning/`: eventi, Style DNA, modello bayesiano, comfort termico;
  - `bench/`: Atelier Benchmark.
  - Il vecchio motore resta in `src/engine/legacy/` come riferimento per i confronti.
- **Database Dexie versione 2** (migrazione sicura, nessun dato esistente toccato): nuove tabelle `profiles`, `feedback`, `learning`, `plans`, più i campi di versione.
- **Backup versione 2:** ZIP a pezzi con impronte e dati di apprendimento. **Importa ancora i backup vecchi.**
- **Dipendenze nuove, poche e leggere:** `fflate` (ZIP, circa 8 KB) e `vitest` (solo per lo sviluppo). Il resto è nostro codice.
- **Modelli:** si resta su Marqo-FashionCLIP. Valuto **Marqo-FashionSigLIP**, che per il produttore è migliore nella ricerca di immagini, con lo stesso banco di prova: si cambia solo se vince. Grazie al versionamento il cambio ricalcola i profili in automatico.
- **WebGPU:** c'è su iPhone da iOS 26, ma non ho trovato prove specifiche di onnxruntime-web su iPhone. Lo proverò con **fallback WASM** obbligatorio.
- **Nessuna telemetria;** l'unica rete è per modelli (una volta) e meteo.

---

## 12. Banco di prova (Atelier Benchmark)

- **Test tecnici con vitest:**
  - vincoli;
  - capi bloccati;
  - armadi piccoli o con categorie vuote;
  - migrazioni e backup (anche vecchi);
  - offline;
  - prestazioni.
- **Test algoritmici:**
  - armadi sintetici da 20, 40 e 60 capi **con seed riproducibili**, più il **tuo armadio reale** se mi passi un backup (resta sul PC, mai su GitHub);
  - vecchio contro nuovo motore;
  - ricerca esaustiva contro beam;
  - **ablation** (tolgo un modulo alla volta per vedere chi aiuta davvero);
  - metriche: diversità dei primi 5, ripetizioni, copertura dell'armadio, tempi, stabilità.
- **Il giudice vero:** il **confronto alla cieca** nell'app, almeno 50 coppie. Obiettivi da **misurare**, non promessi:
  - il nuovo motore preferito oltre il **65%** delle volte;
  - almeno un outfit convincente nei primi 3 nel **75%** delle sessioni;
  - meno modifiche prima di accettare;
  - meno del **secondo** con 60 capi.
- **Non inventerò numeri.** Ogni risultato riportato sarà una misura ripetibile.

---

## 13. Criticità e rischi

1. **La bellezza non si misura con i test automatici:** serve il tuo tempo per i confronti alla cieca, idealmente 50 coppie per fase importante.
2. **Attributi dalle foto:** la tabella del § 3.2 mostra cosa è affidabile. Fit e tessuto reale resteranno stime.
3. **Memoria su iPhone:** modelli e analisi in Worker uno alla volta. Il modello del testo sul telefono è facoltativo.
4. **Dataset maschili e licenze** per il modello appreso: possibile che si rimanga sul motore ibrido.
5. **Armadio piccolo:** formule e varietà sono limitate dai capi che hai. Lo Smart Shopping aiuta a vedere cosa sblocca di più.
6. **Durata:** è un progetto di più sessioni, fase per fase, con l'app sempre funzionante tra una fase e l'altra.
7. **Repository pubblico:** codice e formule sono visibili su GitHub. I tuoi dati e il tuo backup no.

---

## 14. Roadmap

| Fase | Contenuto | Fatto quando |
|---|---|---|
| **1. Fondamenta** | Motore attuale congelato come riferimento; `bench/` e vitest nel repository; Dexie v2 + backup ZIP; separazione vincoli/preferenze; occasioni; meteo orario; Worker per l'AI | Benchmark di riferimento salvato, migrazione provata con backup vecchi, nessuna regressione |
| **2. Capi** | Impronte persistenti; attributi calibrati con "non so"; palette OKLab; formalità, sportività e raffinatezza individuali; profilo di stile; rianalisi in coda; dettagli avanzati nella scheda | Ogni attributo in produzione ha una precisione misurata sopra soglia |
| **3. Motore 2.0** | Formule; silhouette; colore sull'intero outfit; branch-and-bound/beam; punteggio separato; MMR; creatività; sostituzioni ordinate; blocchi; variazioni | Banco di prova e **primo confronto alla cieca** contro il vecchio motore |
| **4. Gusto** | Eventi di feedback, motivi, Style DNA, modello bayesiano, confronti, Allena il tuo stylist, comfort termico | Il modello migliora le previsioni sui tuoi feedback tenuti da parte |
| **5. Esperienza** | Nuova schermata Stylist; flat lay dinamico; Outfit Studio; note e consigli; ricerca guidata; debug/Laboratorio | Verificato su iPhone in modalità aereo |
| **6. Avanzate** | Ispirazione da foto; Smart Shopping e "prima di acquistare"; versatilità; capsule; settimana; valigia; sperimentazione del modello appreso | Ogni funzione completa, niente pulsanti finti |
| **7. Rifinitura** | Benchmark finali; ottimizzazione; Safari/iPhone; documentazione `docs/` | Obiettivi del § 12 misurati e riportati |

La documentazione (architettura, decisioni, progressi, benchmark) vivrà in `docs/` nel repository e verrà aggiornata a ogni fase.

---

## 15. Cosa mi serve da te per partire

1. **Approvazione** di questo briefing e della roadmap, oppure le modifiche che vuoi.
2. Se possibile, **un backup del tuo armadio reale** (Profilo → Esporta), da mettere nella cartella del progetto sul PC. Lo uso solo per i test, non finisce su GitHub.
3. Nelle fasi 3–4, **10–15 minuti** per i confronti alla cieca.

---

*Fonti consultate per la ricerca:*
- [Polyvore Outfits su Hugging Face](https://huggingface.co/datasets/mvasil/polyvore-outfits)
- [Type-aware embeddings (Vasileva et al.)](https://arxiv.org/abs/1803.09196)
- [Modello CLIP + transformer per la compatibilità](https://arxiv.org/abs/2511.07573)
- [ASOS Fashion Outfit Generation](https://arxiv.org/pdf/1904.00741)
- [Interpretable Fashion Matching (Lookastic)](http://staff.ustc.edu.cn/~hexn/papers/sigir19-fashion.pdf)
- [FashionStylist](https://arxiv.org/pdf/2604.09249)
- [Marqo-FashionCLIP](https://github.com/marqo-ai/marqo-FashionCLIP)
- [Marqo-FashionSigLIP](https://huggingface.co/Marqo/marqo-fashionSigLIP)
- [Attributi zero-shot con modelli visione-linguaggio](https://arxiv.org/abs/2601.15711)
- [WebGPU nei principali browser](https://web.dev/blog/webgpu-supported-major-browsers)
- [Note di rilascio di Safari 26](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes)
