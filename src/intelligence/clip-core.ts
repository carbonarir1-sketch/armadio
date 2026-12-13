// ————— FashionCLIP: il cuore dell'analisi di un capo —————
// Funziona sia dentro il Web Worker (normale) sia nella pagina (riserva se il Worker non parte).
// La prima volta scarica il modello di visione (~87 MB), poi resta in cache e funziona offline.

import emb from '../lib/garment-embeddings.json'
import type { Category } from '../lib/constants'
import { typeById } from '../lib/garments'
import { buildAnalysis, type GarmentAnalysis } from './profile'

export const CLIP_MODEL = emb.model as string
/** Etichetta salvata nei profili: modello + precisione */
export const CLIP_MODEL_TAG = `${CLIP_MODEL}@q8`
/** Versione dell'analisi: quando cambia, i profili vanno ricalcolati.
 *  1 = solo impronta · 2 = + palette OKLab, attributi calibrati, forma, punteggi */
export const ANALYSIS_VERSION = 2

/** Cosa sappiamo già del capo (per i capi esistenti); per i nuovi si usa il tipo riconosciuto */
export interface AnalysisHint {
  category?: Category
  type?: string
  denim?: boolean
}

export interface CoreResult {
  /** Impronta normalizzata (lunghezza 1) */
  embedding: Float32Array
  /** I 3 tipi più probabili [id, peso 0–1]. Il peso NON è una probabilità calibrata. */
  top: [string, number][]
  analysis: GarmentAnalysis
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
      const processor = await T.AutoProcessor.from_pretrained(CLIP_MODEL, { progress_callback })
      const model = await T.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: 'q8', device: 'wasm', progress_callback })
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
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
  }
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/jpeg', 0.92))
}

/** Pixel RGBA del capo (trasparenza compresa), lato massimo 260 px: per palette e forma */
async function pixelsOf(src: Blob): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(src)
    const scale = Math.min(1, 260 / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale))
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const id = ctx.getImageData(0, 0, w, h)
    return { data: id.data, width: w, height: h }
  } catch {
    return null
  }
}

export async function analyzeCore(src: Blob, onProgress?: (ratio: number) => void, hint: AnalysisHint = {}): Promise<CoreResult> {
  const { processor, model, RawImage } = await load(onProgress)
  const img = await RawImage.fromBlob(await onWhite(src))
  const { image_embeds } = await model(await processor(img))
  const raw = image_embeds.data
  let n = 0
  for (let i = 0; i < raw.length; i++) n += raw[i] * raw[i]
  n = Math.sqrt(n) || 1
  const embedding = new Float32Array(raw.length)
  for (let i = 0; i < raw.length; i++) embedding[i] = raw[i] / n
  // Confronto con le descrizioni dei 64 tipi (calcolate sul PC): scala 100 e softmax, come CLIP
  const entries = Object.entries(emb.types as Record<string, number[]>)
  const logits = entries.map(([, t]) => 100 * t.reduce((a, x, i) => a + x * embedding[i], 0))
  const max = Math.max(...logits)
  const exp = logits.map((l) => Math.exp(l - max))
  const sum = exp.reduce((a, b) => a + b, 0)
  const top = entries
    .map(([id], i) => [id, exp[i] / sum] as [string, number])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  // Categoria e tipo: quelli noti del capo, altrimenti il tipo riconosciuto
  const guess = typeById(top[0]?.[0])
  const category = hint.category ?? guess?.category ?? 'top'
  const type = hint.type ?? (hint.category ? undefined : guess?.id)
  const denim = hint.denim ?? (typeById(type)?.material === 'Denim')
  const analysis = buildAnalysis(embedding, await pixelsOf(src), { category, type, denim })
  return { embedding, top, analysis }
}
