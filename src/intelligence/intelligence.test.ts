import { describe, expect, it } from 'vitest'
import type { GarmentProfile, Item } from '../db/db'
import { mergeAttributes, scoreAttributes } from './attributes'
import { ANALYSIS_VERSION } from './clip-core'
import { extractPalette, hexToOklab, nearestLabel, oklabToHex } from './color'
import { buildAnalysis } from './profile'
import { needsAnalysis } from './reanalyze'
import { measureSilhouette } from './silhouette'

/** Immagine RGBA sintetica: fn(x,y) → [r,g,b,a] */
function img(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fn(x, y), (y * w + x) * 4)
  return d
}
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

describe('colori (OKLab)', () => {
  it('andata e ritorno sRGB ↔ OKLab', () => {
    for (const h of ['#1f2a44', '#e9e7e2', '#b08550', '#2f7a4d']) expect(oklabToHex(hexToOklab(h))).toBe(h)
  })
  it('i nomi giusti per neutri e colori poco saturi', () => {
    expect(nearestLabel(hexToOklab('#c0bdba'))).toBe('grigio') // grigio chiaro, non beige
    expect(nearestLabel(hexToOklab('#412c21'))).toBe('marrone') // marrone scuro, non antracite
    expect(nearestLabel(hexToOklab('#6f7870'))).toBe('salvia')
    expect(nearestLabel(hexToOklab('#0e0e0d'))).toBe('nero')
    expect(nearestLabel(hexToOklab('#213052'))).toBe('navy')
    expect(nearestLabel(hexToOklab('#6e7b81'), { denim: true })).toBe('denim') // jeans slavati
  })
  it('un capo in tinta unita con ombre è UN colore solo', () => {
    // navy con un gradiente di luce (ombre) su sfondo trasparente
    const px = img(120, 160, (x, y) => {
      if (x < 10 || x > 110 || y < 10 || y > 150) return [0, 0, 0, 0]
      const k = 0.75 + (0.5 * y) / 160
      const [r, g, b] = hex('#24345a')
      return [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k), 255]
    })
    const { palette, stats } = extractPalette(px, 120, 160)
    expect(palette.length).toBe(1)
    expect(palette[0].label).toBe('navy')
    expect(stats.undertone).toBe('freddo')
  })
  it('righe bianche e blu: due colori con quote simili', () => {
    const px = img(120, 160, (x, y) => (x < 8 || x > 112 || y < 8 || y > 152 ? [0, 0, 0, 0] : Math.floor(y / 12) % 2 ? [...hex('#f2f1ec'), 255] : [...hex('#1f2a44'), 255]))
    const { palette, stats } = extractPalette(px, 120, 160)
    expect(palette.map((p) => p.label).sort()).toEqual(['bianco', 'navy'])
    expect(Math.abs(palette[0].share - palette[1].share)).toBeLessThan(0.25)
    expect(stats.contrast).toBeGreaterThan(0.5)
  })
  it('ignora l\'alone dello scontorno', () => {
    // capo beige con un bordo grigio scuro semitrasparente (alone)
    const px = img(100, 100, (x, y) => {
      const d = Math.min(x, y, 99 - x, 99 - y)
      if (d < 6) return [0, 0, 0, 0]
      if (d < 8) return [60, 60, 60, 160]
      return [...hex('#cbbda3'), 255]
    })
    expect(extractPalette(px, 100, 100).palette.map((p) => p.label)).toEqual(['beige'])
  })
})

describe('forma dallo scontorno', () => {
  // Pantalone disteso: vita larga 60 px, gambe che scendono leggermente divaricate (come in una foto stesa)
  const pants = (hemPerLeg: number) =>
    img(140, 200, (x, y) => {
      const top = 10, bottom = 190
      if (y < top || y > bottom) return [0, 0, 0, 0]
      const t = (y - top) / (bottom - top)
      if (t < 0.3) return x >= 40 && x <= 100 ? [20, 20, 20, 255] : [0, 0, 0, 0]
      const u = (t - 0.3) / 0.7
      const w = 30 + (hemPerLeg - 30) * u
      const cl = 55 - 12 * u, cr = 85 + 12 * u
      return Math.abs(x - cl) <= w / 2 || Math.abs(x - cr) <= w / 2 ? [20, 20, 20, 255] : [0, 0, 0, 0]
    })
  it('gamba ampia, dritta, stretta', () => {
    const wide = measureSilhouette(pants(36), 140, 200, 'pantaloni')!.legRatio!
    const straight = measureSilhouette(pants(26), 140, 200, 'pantaloni')!.legRatio!
    const slim = measureSilhouette(pants(17), 140, 200, 'pantaloni')!.legRatio!
    expect(wide).toBeGreaterThan(1.05)
    expect(straight).toBeGreaterThan(0.72)
    expect(straight).toBeLessThan(1.05)
    expect(slim).toBeLessThan(0.72)
  })
  it('foto non scontornata: niente misure (meglio nessuna stima che una sbagliata)', () => {
    expect(measureSilhouette(img(50, 50, () => [100, 100, 100, 255]), 50, 50, 'altro')).toBeNull()
  })
})

describe('attributi e profilo', () => {
  const rnd = (seed: number) => {
    let s = seed
    const v = Float32Array.from({ length: 512 }, () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5)
    const n = Math.hypot(...v)
    return v.map((x) => x / n)
  }
  it('ogni attributo ha valore, sicurezza e fonte; il profilo di stile somma a 1', () => {
    const { attributes, styles } = scoreAttributes(rnd(3), 'maglia')
    for (const a of Object.values(attributes)) {
      expect(['alta', 'media', 'bassa']).toContain(a.confidence)
      expect(a.source).toBe('modello')
    }
    expect(Object.values(styles).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2)
    expect(attributes.lavaggio).toBeUndefined() // solo per il denim
  })
  it('le correzioni manuali sopravvivono alle rianalisi', () => {
    const prev = { volume: { value: 'ampio', confidence: 'alta' as const, source: 'manuale' as const } }
    const next = { volume: { value: 'regolare', confidence: 'bassa' as const, source: 'modello' as const }, fantasia: { value: 'unita', confidence: 'alta' as const, source: 'modello' as const } }
    const m = mergeAttributes(prev, next)
    expect(m.volume.value).toBe('ampio')
    expect(m.fantasia.value).toBe('unita')
  })
  it('profilo completo: la formalità parte dal tipo e resta tra 1 e 5', () => {
    const a = buildAnalysis(rnd(9), null, { category: 'pantaloni', type: 'sartoriale' })
    expect(a.scores.formality).toBeGreaterThanOrEqual(3.2)
    expect(a.scores.formality).toBeLessThanOrEqual(4.8)
    const b = buildAnalysis(rnd(9), null, { category: 'pantaloni', type: 'tuta' })
    expect(b.scores.formality).toBeLessThan(a.scores.formality)
    expect(a.basis).toEqual({ category: 'pantaloni', type: 'sartoriale' })
  })
})

describe('rianalisi', () => {
  const it0 = { id: 'x', category: 'maglia', type: 'felpa', draft: false } as Item
  const prof = (p: Partial<GarmentProfile>) => ({ itemId: 'x', analysisVersion: ANALYSIS_VERSION, updatedAt: 0, embedding: new Float32Array(512), basis: { category: 'maglia', type: 'felpa' }, ...p }) as GarmentProfile
  it('serve se manca il profilo, se è vecchio o se il tipo è cambiato', () => {
    expect(needsAnalysis(it0)).toBe(true)
    expect(needsAnalysis(it0, prof({ analysisVersion: ANALYSIS_VERSION - 1 }))).toBe(true)
    expect(needsAnalysis(it0, prof({ basis: { category: 'maglia', type: 'dolcevita' } }))).toBe(true)
    expect(needsAnalysis(it0, prof({}))).toBe(false)
    expect(needsAnalysis({ ...it0, draft: true }, undefined)).toBe(false)
  })
})
