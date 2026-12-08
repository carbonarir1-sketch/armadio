// Prepara il "dizionario" dei tipi di capo per il riconoscimento dalla foto.
// Per ogni tipo (src/lib/garments.ts → campo `en`) calcola l'impronta del testo
// con il modello Marqo FashionCLIP e la salva in src/lib/garment-embeddings.json.
// Va rilanciato solo se si aggiungono o modificano i tipi di capo:
//   npm run embeddings
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AutoTokenizer, CLIPTextModelWithProjection, env } from '@huggingface/transformers'

export const MODEL = 'Marqo/marqo-fashionCLIP'
// Cache in una cartella dal percorso corto (Windows non ama i percorsi lunghi)
env.cacheDir = join(tmpdir(), 'atelier-hf')
const root = fileURLToPath(new URL('..', import.meta.url))

const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
const { GARMENT_TYPES } = await server.ssrLoadModule('/src/lib/garments.ts')
await server.close()

const tokenizer = await AutoTokenizer.from_pretrained(MODEL)
const model = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'fp32' })

const TEMPLATES = ['a photo of {}', '{}, product photo on a plain background', 'a photo of {}, clothing']
const normalize = (v) => {
  const n = Math.hypot(...v)
  return v.map((x) => x / n)
}

const types = {}
for (const t of GARMENT_TYPES) {
  const texts = (t.en ?? [t.label]).flatMap((p) => TEMPLATES.map((tpl) => tpl.replace('{}', p)))
  const inputs = tokenizer(texts, { padding: 'max_length', max_length: 77, truncation: true })
  const { text_embeds } = await model(inputs)
  const dim = text_embeds.dims[1]
  const data = text_embeds.data
  const mean = new Array(dim).fill(0)
  for (let i = 0; i < texts.length; i++) {
    const row = normalize(Array.from(data.slice(i * dim, (i + 1) * dim)))
    row.forEach((x, j) => (mean[j] += x / texts.length))
  }
  types[t.id] = normalize(mean).map((x) => Math.round(x * 1e4) / 1e4)
  process.stdout.write('.')
}

const out = { model: MODEL, dim: Object.values(types)[0].length, types }
writeFileSync(new URL('../src/lib/garment-embeddings.json', import.meta.url), JSON.stringify(out))
console.log(`\nSalvati ${Object.keys(types).length} tipi (dimensione ${out.dim}).`)
