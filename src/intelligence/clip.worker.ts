// Web Worker: FashionCLIP lavora qui, fuori dalla pagina, così l'interfaccia resta fluida.
import { analyzeCore } from './clip-core'

import type { AnalysisHint } from './clip-core'

type Req = { id: number; blob: Blob; hint?: AnalysisHint }

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, blob, hint } = e.data
  try {
    const r = await analyzeCore(blob, (ratio) => self.postMessage({ id, progress: ratio }), hint)
    // L'impronta viaggia senza copie (transferable)
    ;(self as unknown as Worker).postMessage({ id, result: r }, [r.embedding.buffer])
  } catch (err) {
    self.postMessage({ id, error: (err as Error)?.message ?? String(err) })
  }
}
