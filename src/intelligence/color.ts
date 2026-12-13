// ————— Color Intelligence: la palette vera di un capo —————
// Lavora in OKLab (spazio percettivo: distanze ≈ differenze che vede l'occhio).
// Funzioni pure: girano nel Worker, nella pagina e nei test.

import { COLORS } from '../lib/constants'

export interface Oklab {
  L: number
  a: number
  b: number
}
export interface PaletteColor {
  hex: string
  L: number // luminosità 0–1
  C: number // croma (intensità) ~0–0.37
  h: number // tinta in gradi 0–360
  /** Quota di superficie del capo 0–1 */
  share: number
  /** Colore più vicino tra i 25 nomi dell'app */
  label: string
}
export interface ColorStats {
  lightness: number
  chroma: number
  undertone: 'caldo' | 'freddo' | 'neutro'
  /** Differenza di luminosità tra le zone principali (0–1) */
  contrast: number
  /** Quanto è "mosso" cromaticamente il capo (0 = un colore solo, 1 = molti colori) */
  complexity: number
}

// ——— Conversioni sRGB ↔ OKLab (Björn Ottosson) ———
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)

export function rgbToOklab(r: number, g: number, b: number): Oklab {
  const R = toLinear(r / 255), G = toLinear(g / 255), B = toLinear(b / 255)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}
export function oklabToHex({ L, a, b }: Oklab): string {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3)
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3)
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3)
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return '#' + rgb.map((c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255).toString(16).padStart(2, '0')).join('')
}
export const hexToOklab = (hex: string): Oklab => {
  const n = parseInt(hex.slice(1), 16)
  return rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255)
}
export const chroma = (c: Oklab) => Math.hypot(c.a, c.b)
export const hue = (c: Oklab) => ((Math.atan2(c.b, c.a) * 180) / Math.PI + 360) % 360
export const deltaE = (p: Oklab, q: Oklab) => Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b)

// ——— Nomi dell'app (le 25 etichette) in OKLab ———
const NAMED = COLORS.filter((c) => c.hex.startsWith('#')).map((c) => ({ id: c.id, lab: hexToOklab(c.hex) }))
const ACHROMATIC = new Set(['bianco', 'grigio', 'antracite', 'nero'])

/**
 * Il nome più vicino tra i 25 dell'app, in due passi come fa l'occhio:
 * 1) è un neutro (quasi senza colore)? → bianco / grigio / antracite / nero in base alla luminosità;
 * 2) altrimenti conta soprattutto la TINTA, poi l'intensità, poco la luminosità (le ombre non cambiano colore).
 * denim = il capo è di jeans: i blu slavati o scuri restano "denim".
 */
export function nearestLabel(c: Oklab, opts: { denim?: boolean } = {}): string {
  const C = chroma(c), h = hue(c)
  if (opts.denim && C > 0.012 && h >= 190 && h <= 290 && c.L > 0.22) return 'denim'
  if (C < 0.014 || (c.L < 0.2 && C < 0.03)) {
    if (c.L >= 0.81) return 'bianco'
    if (c.L >= 0.5) return 'grigio'
    if (c.L >= 0.24) return 'antracite'
    return 'nero'
  }
  let best = 'grigio', bd = Infinity
  for (const n of NAMED) {
    if (ACHROMATIC.has(n.id)) continue
    const Cn = chroma(n.lab), hn = hue(n.lab)
    const dh = (((h - hn + 540) % 360) - 180) * (Math.PI / 180)
    const dH = 2 * Math.sqrt(C * Cn) * Math.sin(dh / 2) // differenza di tinta pesata dall'intensità
    const d = Math.hypot(0.3 * (c.L - n.lab.L), 0.9 * (C - Cn), 1.6 * dH)
    if (d < bd) ((bd = d), (best = n.id))
  }
  return best
}

// ——— Estrazione della palette ———
/**
 * pixels: RGBA (come ImageData.data), width × height.
 * Usa solo i pixel ben dentro lo scontorno (alpha alta, bordi erosi) per evitare aloni e residui.
 * Se l'immagine non ha trasparenza (foto non scontornata) usa l'ellisse centrale.
 */
export function extractPalette(pixels: Uint8ClampedArray | Uint8Array, width: number, height: number, opts: { denim?: boolean; seed?: number } = {}): { palette: PaletteColor[]; stats: ColorStats } {
  const seed = opts.seed ?? 7
  const A = (x: number, y: number) => pixels[(y * width + x) * 4 + 3]
  let hasAlpha = false
  for (let i = 3; i < pixels.length; i += 4 * 7) if (pixels[i] < 250) { hasAlpha = true; break }
  const samples: Oklab[] = []
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 9000)))
  for (let y = 2; y < height - 2; y += step)
    for (let x = 2; x < width - 2; x += step) {
      if (hasAlpha) {
        // dentro lo scontorno e lontano dai bordi (erosione di 2 px)
        if (A(x, y) < 230 || A(x - 2, y) < 200 || A(x + 2, y) < 200 || A(x, y - 2) < 200 || A(x, y + 2) < 200) continue
      } else {
        const dx = (x - width / 2) / (width * 0.38), dy = (y - height / 2) / (height * 0.42)
        if (dx * dx + dy * dy > 1) continue
      }
      const i = (y * width + x) * 4
      samples.push(rgbToOklab(pixels[i], pixels[i + 1], pixels[i + 2]))
    }
  if (!samples.length) return { palette: [], stats: { lightness: 0.5, chroma: 0, undertone: 'neutro', contrast: 0, complexity: 0 } }

  // k-means++ con seme fisso (risultati ripetibili)
  let s = seed >>> 0
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const K = Math.min(6, samples.length)
  const centers: Oklab[] = [samples[Math.floor(rnd() * samples.length)]]
  while (centers.length < K) {
    const d2 = samples.map((p) => Math.min(...centers.map((c) => deltaE(p, c) ** 2)))
    const tot = d2.reduce((a, b) => a + b, 0)
    if (!tot) break
    let r = rnd() * tot, idx = 0
    while ((r -= d2[idx]) > 0 && idx < d2.length - 1) idx++
    centers.push(samples[idx])
  }
  let assign = new Int32Array(samples.length)
  for (let it = 0; it < 14; it++) {
    for (let i = 0; i < samples.length; i++) {
      let bi = 0, bd = Infinity
      for (let k = 0; k < centers.length; k++) {
        const d = deltaE(samples[i], centers[k])
        if (d < bd) ((bd = d), (bi = k))
      }
      assign[i] = bi
    }
    const acc = centers.map(() => ({ L: 0, a: 0, b: 0, n: 0 }))
    samples.forEach((p, i) => {
      const c = acc[assign[i]]
      c.L += p.L, c.a += p.a, c.b += p.b, c.n++
    })
    acc.forEach((c, k) => c.n && (centers[k] = { L: c.L / c.n, a: c.a / c.n, b: c.b / c.n }))
  }
  let clusters = centers.map((c, k) => ({ c, n: 0, k })).map((x) => ({ ...x, n: assign.filter((a) => a === x.k).length })).filter((x) => x.n > 0)

  // Unisce ombre e luci dello stesso colore: conta soprattutto la tinta (a,b), poco la luminosità
  const same = (p: Oklab, q: Oklab) => Math.hypot(0.3 * (p.L - q.L), p.a - q.a, p.b - q.b) < 0.04 && Math.abs(p.L - q.L) < 0.3
  let merged = true
  while (merged) {
    merged = false
    clusters.sort((x, y) => y.n - x.n)
    outer: for (let i = 0; i < clusters.length; i++)
      for (let j = i + 1; j < clusters.length; j++)
        if (same(clusters[i].c, clusters[j].c)) {
          const a = clusters[i], b = clusters[j], n = a.n + b.n
          a.c = { L: (a.c.L * a.n + b.c.L * b.n) / n, a: (a.c.a * a.n + b.c.a * b.n) / n, b: (a.c.b * a.n + b.c.b * b.n) / n }
          a.n = n
          clusters.splice(j, 1)
          merged = true
          break outer
        }
  }
  const total = samples.length
  // Rumore: via le zone minuscole, salvo gli accenti davvero colorati
  clusters = clusters.filter((x) => x.n / total >= 0.04 || (x.n / total >= 0.012 && chroma(x.c) > 0.08))
  const kept = clusters.reduce((a, x) => a + x.n, 0) || 1
  const palette: PaletteColor[] = clusters
    .sort((x, y) => y.n - x.n)
    .map((x) => ({ hex: oklabToHex(x.c), L: round(x.c.L), C: round(chroma(x.c)), h: Math.round(hue(x.c)), share: round(x.n / kept), label: nearestLabel(x.c, { denim: opts.denim }) }))

  // Statistiche
  const wsum = (f: (p: PaletteColor) => number) => palette.reduce((a, p) => a + f(p) * p.share, 0)
  const lightness = wsum((p) => p.L)
  const chr = wsum((p) => p.C)
  const big = palette.filter((p) => p.share >= 0.1)
  const contrast = big.length > 1 ? Math.max(...big.map((p) => p.L)) - Math.min(...big.map((p) => p.L)) : 0
  const entropy = -palette.reduce((a, p) => a + (p.share > 0 ? p.share * Math.log(p.share) : 0), 0)
  const complexity = Math.min(1, entropy / Math.log(5) + (palette.filter((p) => p.C > 0.06).length > 1 ? 0.2 : 0))
  // Sottotono: componente "calda" (giallo/rosso, b e a positivi) contro "fredda" (blu, b negativo)
  const warmth = wsum((p) => {
    const rad = (p.h * Math.PI) / 180
    return p.C * (Math.sin(rad) * 0.8 + Math.cos(rad) * 0.4)
  })
  const undertone = warmth > 0.012 ? 'caldo' : warmth < -0.012 ? 'freddo' : 'neutro'
  return { palette, stats: { lightness: round(lightness), chroma: round(chr), undertone, contrast: round(contrast), complexity: round(complexity) } }
}

const round = (x: number) => Math.round(x * 1000) / 1000
