// ————— Scontorno, lato pagina —————
// Il lavoro pesante (rete neurale ISNet) va nel Web Worker; se il Worker non parte, riserva nella pagina.

type Progress = { phase: 'download' | 'compute'; ratio: number }
type Pending = { resolve: (b: Blob) => void; reject: (e: Error) => void; onProgress?: (p: Progress) => void; blob: Blob }
let worker: Worker | null | undefined
let seq = 0
const pending = new Map<number, Pending>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; progress?: Progress; result?: Blob; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      if (e.data.progress) return p.onProgress?.(e.data.progress)
      pending.delete(e.data.id)
      if (e.data.result) p.resolve(e.data.result)
      else p.reject(new Error(e.data.error ?? 'Scontorno non riuscito'))
    }
    worker.onerror = () => {
      worker?.terminate()
      worker = null
      const left = [...pending.values()]
      pending.clear()
      for (const p of left) inPage(p.blob, p.onProgress).then(p.resolve, p.reject)
    }
  } catch {
    worker = null
  }
  return worker
}

async function inPage(blob: Blob, onProgress?: (p: Progress) => void): Promise<Blob> {
  const { removeBackground } = await import('@imgly/background-removal')
  return removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, current, total) => onProgress?.({ phase: key.startsWith('fetch') ? 'download' : 'compute', ratio: total ? current / total : 0 }),
  })
}

/** Toglie lo sfondo (PNG con trasparenza) */
export function cutoutImage(blob: Blob, onProgress?: (p: Progress) => void): Promise<Blob> {
  const w = getWorker()
  if (!w) return inPage(blob, onProgress)
  return new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject, onProgress, blob })
    w.postMessage({ id, blob })
  })
}
