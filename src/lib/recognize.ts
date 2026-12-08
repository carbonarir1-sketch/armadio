import emb from './garment-embeddings.json'
import { colorById } from './constants'
import { typeById, type GarmentType } from './garments'

// ————— Riconoscimento del tipo di capo, tutto sul telefono —————
// Usa Marqo FashionCLIP (modello di visione addestrato su capi d'abbigliamento).
// La prima volta scarica il modello (~90 MB), poi resta in cache e funziona offline.
// L'immagine viene trasformata in un'"impronta" e confrontata con l'impronta di
// ciascun tipo di capo (calcolate in anticipo: scripts/build-garment-embeddings.mjs).

export interface TypeGuess {
  type: GarmentType
  /** Probabilità 0–1 */
  p: number
}

type Loaded = {
  processor: (img: unknown) => Promise<Record<string, unknown>>
  model: (inputs: Record<string, unknown>) => Promise<{ image_embeds: { data: Float32Array } }>
  RawImage: { fromBlob: (b: Blob) => Promise<unknown> }
}
let loading: Promise<Loaded> | null = null

function load(onProgress?: (ratio: number) => void): Promise<Loaded> {
  if (!loading) {
    loading = (async () => {
      const T = await import('@huggingface/transformers')
      T.env.allowLocalModels = false
      const files = new Map<string, { loaded: number; total: number }>()
      const progress_callback = (e: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status === 'progress' && e.file && e.total) {
          files.set(e.file, { loaded: e.loaded ?? 0, total: e.total })
          let l = 0, t = 0
          files.forEach((f) => ((l += f.loaded), (t += f.total)))
          onProgress?.(t ? l / t : 0)
        }
      }
      const processor = await T.AutoProcessor.from_pretrained(emb.model, { progress_callback })
      const model = await T.CLIPVisionModelWithProjection.from_pretrained(emb.model, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback,
      })
      return {
        processor: processor as unknown as Loaded['processor'],
        model: model as unknown as Loaded['model'],
        RawImage: T.RawImage as unknown as Loaded['RawImage'],
      }
    })().catch((e) => {
      loading = null
      throw e
    })
  }
  return loading
}

/** Appoggia il capo su sfondo bianco (il modello è abituato a foto di prodotto) */
async function onWhite(src: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(src)
  const scale = Math.min(1, 448 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/jpeg', 0.92))
}

/** I tipi più probabili, dal più al meno probabile */
export async function recognizeType(src: Blob, onProgress?: (ratio: number) => void): Promise<TypeGuess[]> {
  const { processor, model, RawImage } = await load(onProgress)
  const img = await RawImage.fromBlob(await onWhite(src))
  const { image_embeds } = await model(await processor(img))
  const v = Array.from(image_embeds.data)
  const n = Math.hypot(...v)
  const entries = Object.entries(emb.types as Record<string, number[]>)
  const logits = entries.map(([, t]) => (100 * t.reduce((a, x, i) => a + x * v[i], 0)) / n)
  const max = Math.max(...logits)
  const exp = logits.map((l) => Math.exp(l - max))
  const sum = exp.reduce((a, b) => a + b, 0)
  return entries
    .map(([id], i) => ({ type: typeById(id)!, p: exp[i] / sum }))
    .filter((g) => g.type)
    .sort((a, b) => b.p - a.p)
    .slice(0, 3)
}

/** Sopra questa soglia il riconoscimento è abbastanza sicuro da confermare in blocco */
export const CONFIDENT = 0.6

/** Accorda il colore al capo: "camicia bianca", "jeans neri", "sneakers bianche" */
const FORMS: Record<string, [string, string, string, string]> = {
  // m, f, mp, fp
  nero: ['nero', 'nera', 'neri', 'nere'],
  bianco: ['bianco', 'bianca', 'bianchi', 'bianche'],
  grigio: ['grigio', 'grigia', 'grigi', 'grigie'],
  azzurro: ['azzurro', 'azzurra', 'azzurri', 'azzurre'],
  rosso: ['rosso', 'rossa', 'rossi', 'rosse'],
  giallo: ['giallo', 'gialla', 'gialli', 'gialle'],
  verde: ['verde', 'verde', 'verdi', 'verdi'],
  marrone: ['marrone', 'marrone', 'marroni', 'marroni'],
  arancione: ['arancione', 'arancione', 'arancioni', 'arancioni'],
  fantasia: ['a fantasia', 'a fantasia', 'a fantasia', 'a fantasia'],
}
function inflect(color: string, g: GarmentType['g'] = 'm'): string {
  const c = color.toLowerCase()
  const f = FORMS[c]
  if (!f) return c // beige, blu, cammello, blu navy…: invariabili
  return f[['m', 'f', 'mp', 'fp'].indexOf(g)]
}

/** Nome da catalogo: "Maglione blu navy", "Camicia bianca" */
export const autoName = (t: GarmentType, colorId?: string) => {
  const col = colorById(colorId)?.label
  return `${t.label.split(' / ')[0].split(' (')[0]} ${col ? inflect(col, t.g) : ''}`.trim()
}
