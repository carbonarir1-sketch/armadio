// ————— Silhouette dalla forma dello scontorno —————
// FashionCLIP non "vede" la vestibilità in una foto stesa (misurato: sbaglia volume e lunghezza).
// La forma del capo invece si misura: larghezze e altezze della maschera (pixel non trasparenti).
// Funziona solo su capi scontornati e fotografati distesi/frontali: è una STIMA.

export interface SilhouetteMeasures {
  /** altezza / larghezza del capo (riquadro dei pixel visibili) */
  aspect: number
  /** Pantaloni: larghezza media di una gamba all'orlo / metà larghezza in vita (≈1 = gamba larga quanto il fianco) */
  legRatio?: number
}

/** Segmenti pieni in una riga della maschera: [inizio, fine] */
function runs(alpha: (x: number, y: number) => number, y: number, x0: number, x1: number, minLen: number): [number, number][] {
  const out: [number, number][] = []
  let start = -1
  for (let x = x0; x <= x1 + 1; x++) {
    const on = x <= x1 && alpha(x, y) > 128
    if (on && start < 0) start = x
    if (!on && start >= 0) {
      if (x - start >= minLen) out.push([start, x - 1])
      start = -1
    }
  }
  return out
}

export function measureSilhouette(pixels: Uint8ClampedArray | Uint8Array, width: number, height: number, kind: 'pantaloni' | 'altro'): SilhouetteMeasures | null {
  const alpha = (x: number, y: number) => pixels[(y * width + x) * 4 + 3]
  // Riquadro dei pixel visibili
  let minX = width, maxX = -1, minY = height, maxY = -1, opaque = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (alpha(x, y) > 128) {
        opaque++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
  // Serve uno scontorno vero: se l'immagine è quasi tutta piena, non è misurabile
  if (maxX < 0 || opaque > width * height * 0.97) return null
  const W = maxX - minX + 1, H = maxY - minY + 1
  const m: SilhouetteMeasures = { aspect: round(H / W) }
  const minLen = Math.max(2, Math.round(W * 0.03))
  if (kind === 'pantaloni') {
    // Vita: riga al 6% dell'altezza (sotto l'eventuale elastico/cintura)
    const waist = runs(alpha, Math.round(minY + H * 0.06), minX, maxX, minLen)
    const waistW = waist.reduce((a, [s, e]) => Math.max(a, e - s + 1), 0)
    // Orlo: media delle righe tra 88% e 94%: di solito due segmenti, uno per gamba
    const legs: number[] = []
    for (let f = 0.88; f <= 0.94; f += 0.02) {
      const r = runs(alpha, Math.round(minY + H * f), minX, maxX, minLen)
      if (r.length >= 2) legs.push((r[0][1] - r[0][0] + r[r.length - 1][1] - r[r.length - 1][0] + 2) / 2)
    }
    if (waistW && legs.length) m.legRatio = round(legs.reduce((a, b) => a + b, 0) / legs.length / (waistW / 2))
  }
  // Parte alta: le maniche falsano le misure del busto, quindi uso solo il rapporto altezza/larghezza (aspect)
  return m
}

const round = (x: number) => Math.round(x * 1000) / 1000
