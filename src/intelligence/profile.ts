// ————— Profilo di un capo: tutto ciò che l'app ne capisce —————
// Combina impronta FashionCLIP, palette OKLab, forma dello scontorno e tipo di capo.
// Funzione pura: gira nel Worker, nella pagina e nei test.

import type { AttributeValue, Confidence } from '../db/db'
import type { Category } from '../lib/constants'
import { typeById } from '../lib/garments'
import { scoreAttributes } from './attributes'
import { extractPalette, type ColorStats, type PaletteColor } from './color'
import { measureSilhouette, type SilhouetteMeasures } from './silhouette'
import fm from './formality-model.json'

/** Classificatore addestrato (scripts/train-formality.mjs): probabilità [casual, formale, sportivo] */
function formalityProbs(emb: Float32Array): [number, number, number] {
  const z = fm.W.map((w, k) => fm.scale * w.reduce((a, wi, j) => a + wi * emb[j], 0) + fm.b[k])
  const mx = Math.max(...z)
  const e = z.map((t) => Math.exp(t - mx))
  const se = e.reduce((a, b) => a + b, 0)
  return [e[0] / se, e[1] / se, e[2] / se]
}
const APPAREL: Category[] = ['top', 'maglia', 'giacca', 'pantaloni', 'shorts']

export interface ProfileScores {
  /** Formalità del singolo capo, 1–5 (parte dal tipo e si corregge con ciò che si vede) */
  formality: number
  /** 0–1: quanto è sportivo/tecnico */
  sportiness: number
  /** 0–1: quanto è curato/raffinato (non è un sinonimo di elegante: una felpa minimal può esserlo) */
  refinement: number
  /** 0–1: quanto attira lo sguardo (colore, contrasto, grafiche) */
  presence: number
  confidence: Confidence
}

export interface GarmentAnalysis {
  palette: PaletteColor[]
  colorStats: ColorStats
  silhouette?: SilhouetteMeasures
  attributes: Record<string, AttributeValue>
  styles: Record<string, number>
  scores: ProfileScores
  /** Categoria e tipo su cui è stata fatta l'analisi: se cambiano, il capo va rianalizzato */
  basis: { category: Category; type?: string }
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

export function buildAnalysis(
  embedding: Float32Array,
  pixels: { data: Uint8ClampedArray | Uint8Array; width: number; height: number } | null,
  hint: { category: Category; type?: string; denim?: boolean },
): GarmentAnalysis {
  const { category, denim } = hint
  const t = typeById(hint.type)
  const pal = pixels ? extractPalette(pixels.data, pixels.width, pixels.height, { denim }) : { palette: [], stats: { lightness: 0.5, chroma: 0, undertone: 'neutro' as const, contrast: 0, complexity: 0 } }
  const silhouette = pixels ? measureSilhouette(pixels.data, pixels.width, pixels.height, category === 'pantaloni' ? 'pantaloni' : 'altro') ?? undefined : undefined
  const { attributes, styles } = scoreAttributes(embedding, category, { denim })

  // Forma dallo scontorno: più affidabile di FashionCLIP per la vestibilità (che in foto stesa non vede)
  if (silhouette?.legRatio != null) {
    const r = silhouette.legRatio
    const value = r >= 1.05 ? 'ampia' : r <= 0.72 ? 'stretta' : 'dritta'
    const strong = r >= 1.12 || r <= 0.65
    attributes.gamba = { value, confidence: strong ? 'media' : 'bassa', source: 'modello' }
  }
  if (['top', 'maglia', 'giacca'].includes(category)) {
    delete attributes.volume
    delete attributes.lunghezza
    // Solo il segnale netto: capo molto più largo che alto = corto e squadrato
    if (silhouette && silhouette.aspect <= 0.85) {
      attributes.volume = { value: 'ampio', confidence: 'bassa', source: 'modello' }
      attributes.lunghezza = { value: 'corta', confidence: 'bassa', source: 'modello' }
    }
  }

  // ——— Punteggi derivati ———
  const a = (k: string) => attributes[k]?.value
  const conf = (k: string) => (attributes[k] ? { alta: 1, media: 0.7, bassa: 0.4 }[attributes[k].confidence] : 0)
  const st = (k: string) => styles[k] ?? 0
  const base = t?.formality ?? 3
  // Formalità individuale. Il tipo resta l'ancora; per l'abbigliamento la corregge il classificatore addestrato
  // (validato: dentro lo stesso tipo 84% contro 77%); grafiche vistose ed effetto vissuto la abbassano un po'.
  const details = -(a('grafica') === 'grande' ? 0.3 * conf('grafica') : 0) - (a('vissuto') === 'si' ? 0.15 * conf('vissuto') : 0)
  let formality: number, sportiness: number, fConf: Confidence
  if (APPAREL.includes(category)) {
    let [pc, pf, ps] = formalityProbs(embedding)
    // Lana, pelle, cashmere non sono capi sportivi: nel dataset di addestramento le giacche "sport" sono k-way e simili,
    // che il modello confonde con bomber di lana e giubbotti di pelle (visto sui capi reali)
    const noble = /lana|pelle|cashmere|camoscio/i.test(t?.material ?? '') || ['pelle', 'lana'].includes(String(a('superficie')))
    if (noble) [pc, ps] = [pc + ps * 0.8, ps * 0.2]
    const visual = 1.2 * ps + 2.4 * pc + 4.3 * pf // stima sulla scala 1–5
    formality = clamp(base + clamp(0.4 * (visual - base) + details, noble ? -0.3 : -1, 1), 1, 5)
    sportiness = clamp(0.55 * ps + (t?.tags?.includes('sport') ? 0.35 : 0) + st('sportivo') * 0.3)
    fConf = 'media'
  } else {
    // Scarpe e accessori: il classificatore non aiuta (misurato), resta il tipo con piccole correzioni di stile
    const visual = (st('sartoriale') + st('classico')) * 0.8 - (st('sportivo') + st('streetwear')) * 0.6
    formality = clamp(base + clamp(visual + details, -0.6, 0.6), 1, 5)
    sportiness = clamp((t?.tags?.includes('sport') ? 0.6 : 0) + st('sportivo') * 0.8)
    fConf = 'bassa'
  }
  formality = Math.round(formality * 10) / 10
  const refinement = clamp(
    0.35 +
      (a('fantasia') === 'unita' ? 0.1 : 0) +
      (a('grafica') === 'nessuna' ? 0.15 * conf('grafica') : a('grafica') === 'grande' ? -0.25 * conf('grafica') : 0) +
      (['maglia', 'lana', 'pelle'].includes(String(a('superficie'))) ? 0.1 * conf('superficie') : 0) +
      (st('minimal') + st('sartoriale') + st('classico')) * 0.4 -
      st('sportivo') * 0.3,
  )
  const presence = clamp(pal.stats.chroma * 4 + pal.stats.contrast * 0.6 + pal.stats.complexity * 0.3 + (a('grafica') === 'grande' ? 0.25 : 0) + (a('fantasia') && a('fantasia') !== 'unita' ? 0.2 : 0))
  const scores: ProfileScores = {
    formality,
    sportiness: r2(sportiness),
    refinement: r2(refinement),
    presence: r2(presence),
    confidence: fConf,
  }
  return { palette: pal.palette, colorStats: pal.stats, silhouette, attributes, styles, scores, basis: { category, type: hint.type } }
}

const r2 = (x: number) => Math.round(x * 100) / 100
