// ————— Analisi dei capi, lato pagina —————
// Manda le immagini al Web Worker di FashionCLIP. Se il Worker non può partire (browser vecchi),
// esegue la stessa analisi nella pagina: più lenta per l'interfaccia, ma funziona.

import { db } from '../db/db'
import { mergeAttributes } from './attributes'
import { ANALYSIS_VERSION, CLIP_MODEL_TAG, type AnalysisHint, type CoreResult } from './clip-core'
import type { GarmentAnalysis } from './profile'

type Pending = { resolve: (r: CoreResult) => void; reject: (e: Error) => void; onProgress?: (r: number) => void; blob: Blob; hint?: AnalysisHint }
let worker: Worker | null | undefined
let seq = 0
const pending = new Map<number, Pending>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('./clip.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; progress?: number; result?: CoreResult; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      if (e.data.progress != null) return p.onProgress?.(e.data.progress)
      pending.delete(e.data.id)
      if (e.data.result) p.resolve(e.data.result)
      else p.reject(new Error(e.data.error ?? 'Analisi non riuscita'))
    }
    // Se il Worker muore (es. memoria), le richieste in sospeso ripiegano sulla pagina
    worker.onerror = () => {
      worker?.terminate()
      worker = null
      const left = [...pending.values()]
      pending.clear()
      for (const p of left) inPage(p.blob, p.onProgress, p.hint).then(p.resolve, p.reject)
    }
  } catch {
    worker = null
  }
  return worker
}

async function inPage(blob: Blob, onProgress?: (r: number) => void, hint?: AnalysisHint): Promise<CoreResult> {
  const { analyzeCore } = await import('./clip-core')
  return analyzeCore(blob, onProgress, hint)
}

/** Analisi completa di una foto: impronta, tipi probabili, palette, attributi, forma, punteggi */
export function analyzeImage(blob: Blob, onProgress?: (r: number) => void, hint?: AnalysisHint): Promise<CoreResult> {
  const w = getWorker()
  if (!w) return inPage(blob, onProgress, hint)
  return new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject, onProgress, blob, hint })
    w.postMessage({ id, blob, hint })
  })
}

/** Salva l'analisi nel profilo del capo. Le correzioni manuali degli attributi restano. */
export async function saveProfile(itemId: string, embedding: Float32Array, analysis: GarmentAnalysis) {
  const prev = await db.profiles.get(itemId)
  await db.profiles.put({
    ...prev,
    itemId,
    embedding,
    model: CLIP_MODEL_TAG,
    analysisVersion: ANALYSIS_VERSION,
    updatedAt: Date.now(),
    ...analysis,
    attributes: mergeAttributes(prev?.attributes, analysis.attributes),
  })
}
