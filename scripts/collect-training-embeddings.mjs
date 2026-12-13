// Raccoglie impronte FashionCLIP (q8, identiche a quelle del telefono) di capi MASCHILI con etichette pubbliche,
// dal dataset ashraq/fashion-product-images-small (Hugging Face). Servono ad addestrare e tarare i modelli di Atelier.
// Uso: node scripts/collect-training-embeddings.mjs [quanti=3500]
// Output: bench/private/fpi-men.jsonl (una riga per capo; non va su GitHub)
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from '@huggingface/transformers'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

env.cacheDir = join(tmpdir(), 'atelier-hf')
const MODEL = 'Marqo/marqo-fashionCLIP'
const WANT = Number(process.argv[2] ?? 3500)
const OUT = 'bench/private/fpi-men.jsonl'
mkdirSync('bench/private', { recursive: true })
const done = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : [])
console.log('già raccolti:', done.size)

const processor = await AutoProcessor.from_pretrained(MODEL)
const vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8' })
let count = done.size
// Pagine sparse su tutto il dataset (44k righe), per avere varietà
for (let page = 0; page < 440 && count < WANT; page++) {
  const off = (page * 397) % 44000
  let rows = []
  try {
    const r = await fetch(`https://datasets-server.huggingface.co/rows?dataset=ashraq/fashion-product-images-small&config=default&split=train&offset=${off}&length=100`)
    rows = (await r.json()).rows ?? []
  } catch {
    continue
  }
  for (const { row } of rows) {
    if (count >= WANT) break
    if (row.gender !== 'Men' || !['Apparel', 'Footwear', 'Accessories'].includes(row.masterCategory) || done.has(row.id)) continue
    try {
      const img = await RawImage.fromURL(row.image.src)
      const { image_embeds } = await vision(await processor(img))
      const v = Array.from(image_embeds.data)
      const n = Math.hypot(...v)
      const emb = v.map((x) => Math.round((x / n) * 1e5) / 1e5)
      appendFileSync(OUT, JSON.stringify({ id: row.id, articleType: row.articleType, subCategory: row.subCategory, baseColour: row.baseColour, usage: row.usage, season: row.season, name: row.productDisplayName, emb }) + '\n')
      done.add(row.id)
      count++
      if (count % 250 === 0) console.log('raccolti', count)
    } catch {}
  }
}
console.log('fine, totale', count)
