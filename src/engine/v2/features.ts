// ————— Motore 2.0: cosa il motore sa di ogni capo —————
// Unisce la scheda del capo (tipo, colore, materiale) e il profilo calcolato in fase 2 (palette, attributi, punteggi).
// Se il profilo manca (capo non ancora analizzato, armadi del banco di prova) si usano stime dal tipo e dal colore,
// con un'affidabilità più bassa. Nessun attributo è trattato come certezza.

import type { GarmentProfile, Item } from '../../db/db'
import { colorById } from '../../lib/constants'
import { resolveType } from '../../lib/garments'
import { hexToOklab, type Oklab } from '../../intelligence/color'
import { slotOf, type Slot } from '../../lib/outfit'

export const STYLE_IDS = ['minimal', 'streetwear', 'sartoriale', 'classico', 'workwear', 'sportivo', 'vintage'] as const
export type StyleKey = (typeof STYLE_IDS)[number]
export type StyleVec = Record<StyleKey, number>

/** Una macchia di colore del capo: colore OKLab e quota di superficie */
export interface Patch {
  L: number
  a: number
  b: number
  C: number
  h: number
  share: number
  label: string
  /** Neutro "di moda" (nero, bianco, grigi, beige, cammello, marrone, navy, denim, oliva) */
  neutral: boolean
}

export interface Feat {
  it: Item
  id: string
  slot: Slot
  type?: string
  /** Formalità individuale 1–5 */
  form: number
  /** 0–1 */
  sport: number
  refine: number
  /** 0–1: quanto attira lo sguardo */
  presence: number
  palette: Patch[]
  pattern: 'unita' | 'righe' | 'quadri' | 'fantasia' | null
  surface: string | null
  denimWash: string | null
  /** Parte alta ampia/squadrata */
  boxy: boolean
  cropped: boolean
  leg: 'ampia' | 'dritta' | 'stretta' | null
  /** Quanto ci fidiamo della forma (0–1) */
  shapeConf: number
  styles: StyleVec
  /** Isolamento termico indicativo (0 = nulla, ~1.2 = piumino) */
  warmth: number
  rainOk: boolean
  rainBad: boolean
  /** Comodo e morbido (felpe, tute, maglie) */
  soft: boolean
  /** Affidabilità media dei dati del capo (0–1) */
  conf: number
  emb?: Float32Array
}

const NEUTRAL_LABELS = new Set(['nero', 'bianco', 'panna', 'grigio', 'antracite', 'beige', 'cammello', 'marrone', 'navy', 'denim', 'oliva'])
const CONF = { alta: 1, media: 0.7, bassa: 0.4 } as const

// Stile di partenza per tipo di capo (conoscenza di styling, non misura). FashionCLIP lo corregge un poco.
const TYPE_STYLE: Record<string, Partial<StyleVec>> = {
  't-shirt': { minimal: 0.5, streetwear: 0.4, sportivo: 0.2, vintage: 0.2 },
  canotta: { sportivo: 0.4, streetwear: 0.3 },
  'maglia-ml': { minimal: 0.5, streetwear: 0.3, workwear: 0.1 },
  polo: { classico: 0.6, minimal: 0.3, sportivo: 0.2 },
  camicia: { sartoriale: 0.6, classico: 0.6, minimal: 0.3 },
  'camicia-jeans': { workwear: 0.6, vintage: 0.4, classico: 0.2 },
  'camicia-lino': { classico: 0.5, minimal: 0.3 },
  'camicia-flanella': { workwear: 0.7, vintage: 0.4 },
  blusa: { sartoriale: 0.5, classico: 0.4 },
  'top-sport': { sportivo: 1 },
  maglioncino: { classico: 0.6, minimal: 0.5, sartoriale: 0.3 },
  maglione: { classico: 0.4, workwear: 0.3, vintage: 0.3, minimal: 0.2 },
  dolcevita: { minimal: 0.6, sartoriale: 0.5, classico: 0.3 },
  'polo-maglia': { classico: 0.6, minimal: 0.4, vintage: 0.3, sartoriale: 0.2 },
  cardigan: { classico: 0.5, vintage: 0.4, minimal: 0.2 },
  felpa: { streetwear: 0.5, minimal: 0.3, sportivo: 0.3 },
  'felpa-cappuccio': { streetwear: 0.7, sportivo: 0.4 },
  'gilet-maglia': { classico: 0.6, vintage: 0.4 },
  pile: { sportivo: 0.6, workwear: 0.3 },
  giubbotto: { minimal: 0.3, streetwear: 0.3, workwear: 0.2, sportivo: 0.2 },
  'giacca-jeans': { workwear: 0.5, vintage: 0.5, streetwear: 0.3 },
  'giubbotto-pelle': { streetwear: 0.4, vintage: 0.4, minimal: 0.2 },
  bomber: { streetwear: 0.6, minimal: 0.2 },
  overshirt: { workwear: 0.6, minimal: 0.3, classico: 0.2 },
  blazer: { sartoriale: 0.8, classico: 0.5 },
  cappotto: { sartoriale: 0.6, classico: 0.6, minimal: 0.4 },
  trench: { classico: 0.7, sartoriale: 0.4, minimal: 0.3 },
  piumino: { sportivo: 0.3, streetwear: 0.4, minimal: 0.2 },
  'gilet-imbottito': { classico: 0.3, workwear: 0.3, sportivo: 0.3 },
  parka: { workwear: 0.5, streetwear: 0.3 },
  impermeabile: { sportivo: 0.6, workwear: 0.2 },
  jeans: { workwear: 0.4, streetwear: 0.4, vintage: 0.3, minimal: 0.2, classico: 0.2 },
  chino: { classico: 0.6, minimal: 0.4, sartoriale: 0.2 },
  sartoriale: { sartoriale: 1, classico: 0.4, minimal: 0.3 },
  cargo: { streetwear: 0.6, workwear: 0.6 },
  'pantalone-lino': { classico: 0.5, minimal: 0.4 },
  velluto: { vintage: 0.5, classico: 0.5, workwear: 0.2 },
  tuta: { sportivo: 0.7, streetwear: 0.4 },
  leggings: { sportivo: 1 },
  gonna: { classico: 0.3 },
  shorts: { streetwear: 0.3, minimal: 0.2 },
  bermuda: { classico: 0.4, minimal: 0.3 },
  'shorts-sport': { sportivo: 1 },
  costume: { sportivo: 0.3 },
  sneakers: { minimal: 0.5, streetwear: 0.5, sportivo: 0.2 },
  running: { sportivo: 1, streetwear: 0.2 },
  mocassini: { classico: 0.7, sartoriale: 0.5 },
  stringate: { sartoriale: 1, classico: 0.5 },
  stivaletti: { classico: 0.4, sartoriale: 0.4, minimal: 0.3, workwear: 0.2 },
  stivali: { workwear: 0.4, vintage: 0.3 },
  scarponcini: { workwear: 0.7, sportivo: 0.3 },
  sandali: { classico: 0.2, minimal: 0.2 },
  infradito: { sportivo: 0.2 },
  espadrillas: { classico: 0.4 },
  decollete: { sartoriale: 0.8 },
  cintura: { classico: 0.5, sartoriale: 0.4 },
  sciarpa: { classico: 0.4, minimal: 0.3 },
  cappello: { classico: 0.4, vintage: 0.4 },
  berretto: { streetwear: 0.5, workwear: 0.3 },
  cappellino: { streetwear: 0.6, sportivo: 0.4 },
  borsa: { classico: 0.4 },
  zaino: { streetwear: 0.4, sportivo: 0.3 },
  occhiali: { minimal: 0.3, classico: 0.3 },
  orologio: { classico: 0.4, minimal: 0.4, sartoriale: 0.3 },
  cravatta: { sartoriale: 1 },
  guanti: { classico: 0.4 },
}

// Isolamento termico indicativo per tipo (scala relativa, non clo misurati)
const TYPE_WARMTH: Record<string, number> = {
  't-shirt': 0.1, canotta: 0.05, 'maglia-ml': 0.2, polo: 0.15, camicia: 0.25, 'camicia-jeans': 0.3, 'camicia-lino': 0.15,
  'camicia-flanella': 0.35, blusa: 0.2, 'top-sport': 0.1,
  maglioncino: 0.4, maglione: 0.65, dolcevita: 0.55, 'polo-maglia': 0.4, cardigan: 0.45, felpa: 0.45, 'felpa-cappuccio': 0.5,
  'gilet-maglia': 0.25, pile: 0.55,
  giubbotto: 0.6, 'giacca-jeans': 0.5, 'giubbotto-pelle': 0.65, bomber: 0.6, overshirt: 0.45, blazer: 0.5, cappotto: 0.85,
  trench: 0.6, piumino: 1.0, 'gilet-imbottito': 0.5, parka: 0.95, impermeabile: 0.35,
}
const CAT_WARMTH: Record<string, number> = { top: 0.15, maglia: 0.45, giacca: 0.7, pantaloni: 0, shorts: 0, scarpe: 0, accessori: 0 }

/** Capi con volume "rilassato" per natura, quando la forma non è misurata */
const RELAXED_LEG = new Set(['cargo', 'tuta', 'pantalone-lino'])
const SLIM_LEG = new Set(['leggings'])
const BOXY_TYPES = new Set(['felpa-cappuccio', 'bomber', 'piumino', 'parka'])

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

function patchFrom(lab: Oklab, share: number, label: string): Patch {
  const C = Math.hypot(lab.a, lab.b)
  const h = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360
  return { L: lab.L, a: lab.a, b: lab.b, C, h, share, label, neutral: NEUTRAL_LABELS.has(label) }
}

const MULTI: Oklab[] = ['#B3261E', '#E8C547', '#2F7A4D', '#2D58B8'].map(hexToOklab)

/** Palette dalla scheda (colore principale ed eventuale secondario) quando non c'è quella misurata */
function paletteFromLabels(it: Item): Patch[] {
  const out: Patch[] = []
  const add = (id: string | undefined, share: number) => {
    if (!id) return
    if (id === 'multicolore') {
      MULTI.forEach((m) => out.push(patchFrom(m, share / MULTI.length, 'multicolore')))
      return
    }
    const c = colorById(id)
    if (c?.hex.startsWith('#')) out.push(patchFrom(hexToOklab(c.hex), share, id))
  }
  if (it.colorSecondary) {
    add(it.colorPrimary, 0.72)
    add(it.colorSecondary, 0.28)
  } else add(it.colorPrimary, 1)
  return out
}

/** Il colore principale scelto a mano vince su quello misurato: se non coincide, la palette misurata non si usa */
function paletteOf(it: Item, p?: GarmentProfile): { patches: Patch[]; measured: boolean } {
  const pal = p?.palette
  if (pal?.length && pal[0].label === it.colorPrimary) {
    return { patches: pal.map((c) => ({ L: c.L, a: c.C * Math.cos((c.h * Math.PI) / 180), b: c.C * Math.sin((c.h * Math.PI) / 180), C: c.C, h: c.h, share: c.share, label: c.label, neutral: NEUTRAL_LABELS.has(c.label) })), measured: true }
  }
  return { patches: paletteFromLabels(it), measured: false }
}

const attr = (p: GarmentProfile | undefined, k: string) => {
  const a = p?.attributes?.[k]
  return a ? { value: String(a.value), conf: a.source === 'manuale' ? 1 : CONF[a.confidence] } : null
}

export function featuresOf(it: Item, p?: GarmentProfile): Feat {
  const t = resolveType(it)
  const tid = t?.id
  const slot = slotOf(it.category)
  const mat = (it.material || t?.material || '').toLowerCase()
  const { patches, measured } = paletteOf(it, p)

  // Stile: parte dal tipo, FashionCLIP sposta un poco (è un segnale debole: quote relative tra 7 stili)
  const prior = TYPE_STYLE[tid ?? ''] ?? {}
  const styles = {} as StyleVec
  for (const k of STYLE_IDS) {
    const clip = p?.styles?.[k]
    styles[k] = clamp((prior[k] ?? 0.05) + (clip != null ? 0.25 * clamp(clip * STYLE_IDS.length - 1, -1, 1) : 0))
  }

  const pattern = attr(p, 'fantasia')
  const patternVal = it.colorPrimary === 'multicolore' ? 'fantasia' : pattern && pattern.conf >= 0.7 ? (pattern.value as Feat['pattern']) : null
  const surfaceA = attr(p, 'superficie')
  const surface =
    surfaceA && surfaceA.conf >= 0.7 // scelta a mano (1) o stima almeno probabile
      ? surfaceA.value
      : mat.includes('denim') || it.colorPrimary === 'denim' && ['pantaloni', 'giacca'].includes(it.category) ? 'denim'
      : mat.includes('pelle') && it.category !== 'scarpe' ? 'pelle'
      : mat.includes('lana') || mat.includes('cashmere') ? (it.category === 'maglia' ? 'maglia' : 'lana')
      : mat.includes('lino') ? 'lino'
      : mat.includes('velluto') ? 'velluto'
      : mat.includes('tecnico') || mat.includes('poliestere') && it.category === 'giacca' ? 'tecnico'
      : tid === 'felpa' || tid === 'felpa-cappuccio' || tid === 'tuta' ? 'felpata'
      : it.category === 'maglia' ? 'maglia'
      : 'liscia' // le stime incerte di FashionCLIP sul tessuto non si usano (misurate poco affidabili)

  // Forma: dallo scontorno (fase 2) o, in mancanza, dal tipo
  const legA = attr(p, 'gamba')
  const volA = attr(p, 'volume')
  const lenA = attr(p, 'lunghezza')
  const leg: Feat['leg'] = it.category === 'pantaloni' ? ((legA?.value as Feat['leg']) ?? (RELAXED_LEG.has(tid ?? '') ? 'ampia' : SLIM_LEG.has(tid ?? '') ? 'stretta' : null)) : null
  const boxy = volA?.value === 'ampio' || (!volA && BOXY_TYPES.has(tid ?? ''))
  const cropped = lenA?.value === 'corta'
  const shapeConf = legA ? legA.conf : volA ? volA.conf : leg || boxy ? 0.3 : 0

  // Punteggi: dal profilo se c'è, altrimenti dal tipo e dal colore
  const chromaMax = Math.max(0, ...patches.filter((c) => !c.neutral).map((c) => c.C * Math.min(1, c.share * 2.5)))
  const sc = p?.scores
  const isSportType = !!t?.tags?.includes('sport') || (mat.includes('tecnico') && it.formality <= 1)
  const form = sc?.formality ?? it.formality
  const sport = sc?.sportiness ?? (isSportType ? 0.8 : styles.sportivo * 0.5)
  const presence = sc?.presence ?? clamp(chromaMax * 4 + (it.colorPrimary === 'multicolore' ? 0.6 : 0))
  const refine = sc?.refinement ?? clamp(0.35 + (styles.minimal + styles.sartoriale + styles.classico) * 0.3 - styles.sportivo * 0.3)

  let warmth = TYPE_WARMTH[tid ?? ''] ?? CAT_WARMTH[it.category] ?? 0
  if (/lana|cashmere|velluto/.test(mat) && it.category !== 'maglia') warmth += 0.1
  if (/lino|seta/.test(mat)) warmth -= 0.05
  const rainOk = !!t?.tags?.includes('pioggia') || /tecnico|piumino/.test(mat) || tid === 'parka'
  const rainBad = /camoscio|tela|seta/.test(mat) || ['sandali', 'espadrillas', 'infradito'].includes(tid ?? '')
  const soft = ['felpa', 'felpa-cappuccio', 'tuta', 'maglione', 'cardigan', 'pile', 't-shirt', 'maglia-ml', 'sneakers', 'running', 'leggings'].includes(tid ?? '') || surface === 'felpata'

  const conf = clamp((measured ? 0.5 : 0.25) + (sc ? (sc.confidence === 'media' ? 0.3 : sc.confidence === 'alta' ? 0.45 : 0.15) : 0) + (tid ? 0.1 : 0))
  const wash = attr(p, 'lavaggio')
  return {
    it, id: it.id, slot, type: tid, form, sport, refine, presence, palette: patches, pattern: patternVal,
    surface, denimWash: wash?.value ?? null, boxy, cropped, leg, shapeConf, styles, warmth, rainOk, rainBad, soft, conf,
    emb: p?.embedding,
  }
}

export function styleCos(a: StyleVec, b: Partial<StyleVec>): number {
  let d = 0, na = 0, nb = 0
  for (const k of STYLE_IDS) {
    const x = a[k] ?? 0, y = b[k] ?? 0
    d += x * y
    na += x * x
    nb += y * y
  }
  return na && nb ? d / Math.sqrt(na * nb) : 0
}

export function embCos(a?: Float32Array, b?: Float32Array): number | null {
  if (!a || !b || a.length !== b.length) return null
  let d = 0
  for (let i = 0; i < a.length; i++) d += a[i] * b[i]
  return d
}
