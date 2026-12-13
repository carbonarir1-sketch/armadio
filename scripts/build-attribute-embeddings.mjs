// Calcola sul PC le impronte testuali degli attributi (src/intelligence/attribute-defs.ts)
// e le salva compresse in int8 (src/intelligence/attribute-embeddings.json): sul telefono serve solo il modello di visione.
// Uso: npm run attr-embeddings
import { AutoTokenizer, CLIPTextModelWithProjection, env } from '@huggingface/transformers'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

env.cacheDir = join(tmpdir(), 'atelier-hf')
const MODEL = 'Marqo/marqo-fashionCLIP'
const server = await createServer({ root: process.cwd(), configFile: false, logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' })
const { ATTRIBUTES, NOUN } = await server.ssrLoadModule('/src/intelligence/attribute-defs.ts')
await server.close()

const tok = await AutoTokenizer.from_pretrained(MODEL)
const text = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'fp32' })
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n) }
async function embed(sentences) {
  const vs = []
  for (const s of sentences) {
    const { text_embeds } = await text(tok([s], { padding: 'max_length', max_length: 77, truncation: true }))
    vs.push(norm(Array.from(text_embeds.data)))
  }
  return norm(vs[0].map((_, i) => vs.reduce((a, v) => a + v[i], 0) / vs.length))
}
// int8: x ≈ q / 127 (vettori normalizzati: |x| ≤ 1)
const q8 = (v) => Buffer.from(Int8Array.from(v.map((x) => Math.max(-127, Math.min(127, Math.round(x * 127))))).buffer).toString('base64')

const out = { model: MODEL, version: 1, scale: 127, attrs: {} }
for (const a of ATTRIBUTES) {
  out.attrs[a.id] = {}
  for (const cat of a.applies) {
    out.attrs[a.id][cat] = {}
    for (const c of a.classes) out.attrs[a.id][cat][c.id] = q8(await embed(c.prompts.map((p) => p.replaceAll('{n}', NOUN[cat]))))
  }
  console.log('fatto', a.id)
}
writeFileSync('src/intelligence/attribute-embeddings.json', JSON.stringify(out))
console.log('scritto src/intelligence/attribute-embeddings.json')
