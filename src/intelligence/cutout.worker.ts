// Web Worker: scontorno dei capi (ISNet) fuori dalla pagina, così l'interfaccia non si blocca.
type Req = { id: number; blob: Blob }

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, blob } = e.data
  try {
    const { removeBackground } = await import('@imgly/background-removal')
    const out = await removeBackground(blob, {
      model: 'isnet_quint8',
      output: { format: 'image/png' },
      progress: (key: string, current: number, total: number) =>
        self.postMessage({ id, progress: { phase: key.startsWith('fetch') ? 'download' : 'compute', ratio: total ? current / total : 0 } }),
    })
    self.postMessage({ id, result: out })
  } catch (err) {
    self.postMessage({ id, error: (err as Error)?.message ?? String(err) })
  }
}
