// Addestra sul PC un piccolo classificatore (regressione logistica multinomiale) che, dall'impronta FashionCLIP
// di un capo, stima se è CASUAL, FORMALE o SPORTIVO. Serve alla formalità individuale (fase 2).
// Dati: bench/private/fpi-men.jsonl (scripts/collect-training-embeddings.mjs). Uscita: src/intelligence/formality-model.json
// Uso: node scripts/train-formality.mjs [--write]
import { readFileSync, writeFileSync } from 'node:fs'

const CLASSES = ['casual', 'formale', 'sportivo']
const MAP = { Casual: 0, Formal: 1, Sports: 2 }
// Solo abbigliamento: su scarpe e accessori il modello non aiuta (misurato) e il motore usa il tipo
const APPAREL = new Set(['Tshirts', 'Shirts', 'Tops', 'Sweatshirts', 'Sweaters', 'Jackets', 'Blazers', 'Jeans', 'Trousers', 'Track Pants', 'Shorts', 'Lounge Pants', 'Lounge Shorts', 'Suits', 'Waistcoat', 'Rain Jacket'])
const rows = readFileSync('bench/private/fpi-men.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.usage in MAP && APPAREL.has(r.articleType))
// Peso delle classi rare: 0 = nessuno, 0.5 = radice (compromesso), 1 = bilanciato
const POWER = Number(process.argv.find((a) => a.startsWith('--peso='))?.slice(7) ?? 0.5)
const X = rows.map((r) => Float64Array.from(r.emb))
const Y = rows.map((r) => MAP[r.usage])
const D = 512, K = 3

// Semi fissi: risultati ripetibili
let s = 12345
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)

function train(idx, { lambda = 1e-3, epochs = 400, lr = 0.05 } = {}) {
  // pesi per classe bilanciati: le classi rare (formale, sportivo) contano quanto quella frequente
  const counts = [0, 0, 0]
  idx.forEach((i) => counts[Y[i]]++)
  const cw = counts.map((c) => (c ? Math.pow(idx.length / (K * c), POWER) : 0))
  const W = Array.from({ length: K }, () => new Float64Array(D)), b = new Float64Array(K)
  const m = Array.from({ length: K }, () => new Float64Array(D)), v = Array.from({ length: K }, () => new Float64Array(D))
  const mb = new Float64Array(K), vb = new Float64Array(K)
  const SCALE = 20 // le impronte sono normalizzate: una scala aiuta l'ottimizzazione
  for (let ep = 1; ep <= epochs; ep++) {
    const gW = Array.from({ length: K }, () => new Float64Array(D)), gb = new Float64Array(K)
    for (const i of idx) {
      const x = X[i]
      const z = W.map((w, k) => SCALE * w.reduce((a, wi, j) => a + wi * x[j], 0) + b[k])
      const mx = Math.max(...z), e = z.map((t) => Math.exp(t - mx)), se = e.reduce((a, c) => a + c, 0)
      for (let k = 0; k < K; k++) {
        const g = (e[k] / se - (Y[i] === k ? 1 : 0)) * cw[Y[i]]
        gb[k] += g
        for (let j = 0; j < D; j++) gW[k][j] += g * SCALE * x[j]
      }
    }
    // Adam
    for (let k = 0; k < K; k++) {
      for (let j = 0; j < D; j++) {
        const g = gW[k][j] / idx.length + lambda * W[k][j]
        m[k][j] = 0.9 * m[k][j] + 0.1 * g
        v[k][j] = 0.999 * v[k][j] + 0.001 * g * g
        W[k][j] -= (lr * (m[k][j] / (1 - 0.9 ** ep))) / (Math.sqrt(v[k][j] / (1 - 0.999 ** ep)) + 1e-8)
      }
      const g = gb[k] / idx.length
      mb[k] = 0.9 * mb[k] + 0.1 * g
      vb[k] = 0.999 * vb[k] + 0.001 * g * g
      b[k] -= (lr * (mb[k] / (1 - 0.9 ** ep))) / (Math.sqrt(vb[k] / (1 - 0.999 ** ep)) + 1e-8)
    }
  }
  return { W, b, SCALE }
}
function predict(model, x) {
  const z = model.W.map((w, k) => model.SCALE * w.reduce((a, wi, j) => a + wi * x[j], 0) + model.b[k])
  const mx = Math.max(...z), e = z.map((t) => Math.exp(t - mx)), se = e.reduce((a, c) => a + c, 0)
  return e.map((t) => t / se)
}

// ——— Validazione incrociata a 5 blocchi, raggruppando per prodotto (nessun capo sia in addestramento che in prova) ———
const order = rows.map((_, i) => i).sort(() => rnd() - 0.5)
const folds = 5
let ok = 0, total = 0
const conf = Array.from({ length: K }, () => [0, 0, 0])
// Variazione DENTRO lo stesso tipo: il valore vero del modello (il tipo lo sappiamo già)
const within = {}
for (let f = 0; f < folds; f++) {
  const test = order.filter((_, i) => i % folds === f), trainIdx = order.filter((_, i) => i % folds !== f)
  const model = train(trainIdx)
  for (const i of test) {
    const p = predict(model, X[i])
    const k = p.indexOf(Math.max(...p))
    ok += k === Y[i] ? 1 : 0
    total++
    conf[Y[i]][k]++
    const t = rows[i].articleType
    ;(within[t] ??= { n: 0, ok: 0, labels: {} }).n++
    within[t].ok += k === Y[i] ? 1 : 0
    within[t].labels[Y[i]] = (within[t].labels[Y[i]] ?? 0) + 1
  }
  process.stdout.write(`blocco ${f + 1}/${folds} `)
}
const counts = [0, 1, 2].map((k) => Y.filter((y) => y === k).length)
console.log(`\n\ncapi: ${rows.length} (casual ${counts[0]}, formali ${counts[1]}, sportivi ${counts[2]})`)
console.log(`accuratezza (validazione incrociata): ${Math.round((100 * ok) / total)}%  · dire sempre "casual": ${Math.round((100 * counts[0]) / rows.length)}%`)
const recall = conf.map((r, k) => Math.round((100 * r[k]) / Math.max(1, r.reduce((a, b) => a + b, 0))))
console.log(`riconosciuti per classe: casual ${recall[0]}% · formale ${recall[1]}% · sportivo ${recall[2]}%`)
// Solo i tipi con etichette miste (es. camicie casual/formali): accuratezza contro "la più frequente per quel tipo"
let wOk = 0, wN = 0, wBase = 0
const mixed = []
for (const [t, w] of Object.entries(within)) {
  const lab = Object.values(w.labels)
  if (lab.length < 2 || w.n < 10) continue
  wOk += w.ok
  wN += w.n
  wBase += Math.max(...lab)
  mixed.push(`${t} ${Math.round((100 * w.ok) / w.n)}% (base ${Math.round((100 * Math.max(...lab)) / w.n)}%)`)
}
console.log(`dentro lo stesso tipo (tipi con etichette miste): ${Math.round((100 * wOk) / wN)}% contro ${Math.round((100 * wBase) / wN)}% del "tipo"`)
console.log('  ' + mixed.join(' · '))

if (process.argv.includes('--write')) {
  const model = train(order)
  const out = {
    classes: CLASSES,
    scale: model.SCALE,
    W: model.W.map((w) => Array.from(w, (x) => Math.round(x * 1e5) / 1e5)),
    b: Array.from(model.b, (x) => Math.round(x * 1e5) / 1e5),
    metrics: { power: POWER, n: rows.length, accuracy: ok / total, baseline: counts[0] / rows.length, withinType: wOk / wN, withinTypeBaseline: wBase / wN, recall },
    data: 'ashraq/fashion-product-images-small (uomo), impronte Marqo-FashionCLIP q8',
  }
  writeFileSync('src/intelligence/formality-model.json', JSON.stringify(out))
  console.log('\nScritto src/intelligence/formality-model.json')
}
