import { COLORS } from './constants'

/** Carica un file/blob come bitmap rispettando l'orientamento EXIF */
async function toBitmap(src: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(src, { imageOrientation: 'from-image' })
  } catch {
    // Fallback per browser più vecchi
    const url = URL.createObjectURL(src)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return await createImageBitmap(img)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Impossibile creare immagine'))), type, quality),
  )
}

/** Formato con trasparenza: WebP se supportato (più leggero), altrimenti PNG */
let alphaType: string | null = null
async function alphaMime(): Promise<string> {
  if (alphaType) return alphaType
  const c = document.createElement('canvas')
  c.width = c.height = 2
  const b = await canvasToBlob(c, 'image/webp', 0.8).catch(() => null)
  alphaType = b?.type === 'image/webp' ? 'image/webp' : 'image/png'
  return alphaType
}

/** Ridimensiona mantenendo le proporzioni (lato lungo = max) */
export async function resizeBlob(src: Blob, max: number, opts: { alpha?: boolean; quality?: number } = {}) {
  const bmp = await toBitmap(src)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  const type = opts.alpha ? await alphaMime() : 'image/jpeg'
  return canvasToBlob(c, type, opts.quality ?? 0.88)
}

/** Ritaglia i bordi trasparenti attorno al capo (per un collage più compatto) */
export async function trimTransparent(src: Blob, pad = 0.03): Promise<Blob> {
  const bmp = await toBitmap(src)
  const { width: w, height: h } = bmp
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  bmp.close?.()
  const data = ctx.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return src // tutto trasparente: lasciamo stare
  const p = Math.round(Math.max(x1 - x0, y1 - y0) * pad)
  x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p)
  x1 = Math.min(w - 1, x1 + p); y1 = Math.min(h - 1, y1 + p)
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 1
  out.height = y1 - y0 + 1
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
  return canvasToBlob(out, await alphaMime(), 0.9)
}

export type BgProgress = (label: string, ratio: number) => void

/**
 * Rimozione sfondo sul dispositivo (nessun upload).
 * La prima volta scarica il modello (~40 MB), poi resta in cache e funziona offline.
 */
export async function removeBackgroundLocal(src: Blob, onProgress?: BgProgress): Promise<Blob> {
  const { removeBackground } = await import('@imgly/background-removal')
  // Lavoriamo su un'immagine ridotta: molto più veloce sul telefono
  const input = await resizeBlob(src, 1280, { quality: 0.92 })
  const result = await removeBackground(input, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, current, total) => {
      if (!onProgress) return
      const ratio = total ? current / total : 0
      onProgress(key.startsWith('fetch') ? 'Scarico il modello (solo la prima volta)…' : 'Scontorno il capo…', ratio)
    },
  })
  return trimTransparent(result)
}

/** Colore medio dei pixel visibili → colore più vicino della palette */
export async function guessColor(src: Blob): Promise<string | undefined> {
  const bmp = await toBitmap(src)
  const size = 48
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  // Se l'immagine non è scontornata, campioniamo solo la zona centrale
  const hasAlpha = src.type.includes('png') || src.type.includes('webp')
  if (hasAlpha) ctx.drawImage(bmp, 0, 0, size, size)
  else ctx.drawImage(bmp, bmp.width * 0.3, bmp.height * 0.3, bmp.width * 0.4, bmp.height * 0.4, 0, 0, size, size)
  bmp.close?.()
  const d = ctx.getImageData(0, 0, size, size).data
  let r = 0, g = 0, b = 0, n = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++
  }
  if (!n) return undefined
  r /= n; g /= n; b /= n
  let best: string | undefined
  let bestD = Infinity
  for (const col of COLORS) {
    if (!col.hex.startsWith('#')) continue
    const cr = parseInt(col.hex.slice(1, 3), 16)
    const cg = parseInt(col.hex.slice(3, 5), 16)
    const cb = parseInt(col.hex.slice(5, 7), 16)
    // distanza "redmean": più fedele alla percezione umana
    const rm = (r + cr) / 2
    const dist = (2 + rm / 256) * (r - cr) ** 2 + 4 * (g - cg) ** 2 + (2 + (255 - rm) / 256) * (b - cb) ** 2
    if (dist < bestD) { bestD = dist; best = col.id }
  }
  return best
}

export function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })
}

export async function dataURLToBlob(url: string): Promise<Blob> {
  const res = await fetch(url)
  return res.blob()
}
