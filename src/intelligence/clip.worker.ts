// Web Worker: FashionCLIP lavora qui, fuori dalla pagina, così l'interfaccia resta fluida.
import { analyzeCore } from './clip-core'

type Req = { id: number; blob: Blob }

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, blob } = e.data
  try {
    const r = await analyzeCore(blob, (ratio) => self.postMessage({ id, progress: ratio }))
    // L'impronta viaggia senza copie (transferable)
    ;(self as unknown as Worker).postMessage({ id, result: r }, [r.embedding.buffer])
  } catch (err) {
    self.postMessage({ id, error: (err as Error)?.message ?? String(err) })
  }
}
