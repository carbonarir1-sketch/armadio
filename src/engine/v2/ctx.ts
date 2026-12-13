// ————— Motore 2.0: il contesto di una richiesta —————
// Meteo della fascia oraria, occasione e tono, mood, creatività, capi bloccati, gusti e storico.

import type { GarmentProfile, Item, OutfitEntry, WeatherSnapshot } from '../../db/db'
import type { Season } from '../../lib/constants'
import { learnTaste, slotOf, type Pick, type Slot, type Taste } from '../../lib/outfit'
import type { StylePrefs } from '../../lib/settings'
import { feelOf, isRainy, isWindy } from '../../lib/weather'
import { itemAllowed, type HardContext } from '../constraints'
import { resolveContext, type LookKind, type Occasion, type Tone } from '../context'
import { featuresOf, type Feat } from './features'

export type Creativity = 'sicuro' | 'bilanciato' | 'creativo'
export const CREATIVITY: { id: Creativity; label: string }[] = [
  { id: 'sicuro', label: 'Sicuro' },
  { id: 'bilanciato', label: 'Bilanciato' },
  { id: 'creativo', label: 'Creativo' },
]

/** Variazioni a un tocco: ognuna è un nuovo obiettivo per la ricerca */
export type VariationKind = 'elegante' | 'casual' | 'colore' | 'minimal' | 'streetwear' | 'comodo' | 'caldo' | 'leggero' | 'scarpe' | 'palette'
export const VARIATIONS: { id: VariationKind; label: string }[] = [
  { id: 'elegante', label: 'Più elegante' },
  { id: 'casual', label: 'Più casual' },
  { id: 'colore', label: 'Più colore' },
  { id: 'minimal', label: 'Più minimal' },
  { id: 'streetwear', label: 'Più streetwear' },
  { id: 'comodo', label: 'Più comodo' },
  { id: 'caldo', label: 'Più caldo' },
  { id: 'leggero', label: 'Più leggero' },
  { id: 'scarpe', label: 'Cambia solo le scarpe' },
  { id: 'palette', label: 'Stessi colori, altri capi' },
]

export interface EngineInput {
  /** Capi puliti e confermati */
  items: Item[]
  profiles?: Map<string, GarmentProfile>
  weather: WeatherSnapshot | null
  occasion: string
  tone?: Tone
  indoor?: boolean
  mood: string
  history?: OutfitEntry[]
  prefs?: StylePrefs
  /** Outfit proposti di recente (il più recente per primo) */
  recent?: string[][]
  /** Capi da tenere fermi (anche sporchi: li ha scelti l'utente) */
  locked?: Item[]
  creativity?: Creativity
}

export interface Ctx {
  feel: number
  tMin: number
  tMax: number
  rain: boolean
  wind: boolean
  indoor: boolean
  /** Forte escursione termica: uno strato deve potersi togliere */
  layered: boolean
  seasons: Season[]
  level: number
  look: LookKind
  occasion: Occasion
  hc: HardContext
  required: Set<Slot>
  /** Strati facoltativi: entrano solo se migliorano l'outfit */
  optional: Set<Slot>
  range: Map<Slot, [number, number]>
  mood: { color: number; black: boolean; tonal: boolean; comfort: boolean; chic: boolean; text: string }
  prefs: StylePrefs
  taste: Taste
  /** Quanti voti (like/dislike) ci sono: il peso dei gusti cresce con i dati */
  votes: number
  avgWear: number
  today: string
  recent: string[][]
  creativity: Creativity
  /** Tutti i capi utilizzabili oggi, con le loro caratteristiche */
  feats: Feat[]
  bySlot: Map<Slot, Feat[]>
  locked: Feat[]
  byId: Map<string, Feat>
}

function seasonsFor(feel: number): Season[] {
  if (feel <= 8) return ['inverno']
  if (feel <= 14) return ['autunno', 'inverno', 'primavera']
  if (feel <= 20) return ['primavera', 'autunno']
  if (feel <= 25) return ['primavera', 'estate']
  return ['estate']
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

/** Isolamento che serve alla parte alta del corpo con questa temperatura percepita */
export const warmthNeed = (feel: number) => clamp(0.085 * (22 - feel) + 0.03, 0.05, 2.3)

export function buildCtx(input: EngineInput, today: string, featCache?: Map<string, Feat>): Ctx {
  const w = input.weather ?? { tMin: 14, tMax: 20, precipProb: 0, precipSum: 0, wind: 0, code: 0 }
  const rain = isRainy(w)
  const wind = isWindy(w)
  const feel = feelOf(w)
  const indoor = !!input.indoor
  const rc = resolveContext(input.occasion, input.tone)
  const m = input.mood.toLowerCase()
  const has = (...k: string[]) => k.some((x) => m.includes(x))
  const prefs = input.prefs ?? { style: null, favColors: [], avoidColors: [] }
  const mood = {
    color: has('colore', 'color') ? 1 : has('sobrio') ? -1 : 0,
    black: has('total black'),
    tonal: has('tono su tono'),
    comfort: has('comodo'),
    chic: has('chic'),
    text: m,
  }
  let level = rc.level + (mood.comfort ? -0.3 : 0) + (mood.chic ? 0.3 : 0)
  if (prefs.style === 'classico') level += 0.08
  if (prefs.style === 'sportivo' || prefs.style === 'casual') level -= 0.08
  level = clamp(level, 0, 1)

  const hc: HardContext = { feel, rain, shortsOk: rc.shortsOk, indoor }
  const feelMin = w.feelMin ?? w.tMin
  const required = new Set<Slot>(['top', 'sotto', 'scarpe'])
  if (indoor ? feel < 10 : feel < 16 || feelMin < 9) required.add('maglia')
  if (rain || (wind && w.tMax < 20) || feel < 13 || w.tMin < 6 || (rc.look === 'elegante' && w.tMin < 12)) required.add('capospalla')
  const optional = new Set<Slot>(['accessorio'])
  if (!required.has('maglia') && feel < 23) optional.add('maglia')
  if (!required.has('capospalla') && feel < 25) optional.add('capospalla')

  const cache = featCache ?? new Map<string, Feat>()
  const feat = (it: Item) => {
    let f = cache.get(it.id)
    if (!f || f.it !== it) cache.set(it.id, (f = featuresOf(it, input.profiles?.get(it.id))))
    return f
  }
  const lockedIds = new Set((input.locked ?? []).map((i) => i.id))
  const feats = input.items.filter((it) => !lockedIds.has(it.id) && itemAllowed(it, hc)).map(feat)
  const locked = (input.locked ?? []).map(feat)
  const bySlot = new Map<Slot, Feat[]>()
  for (const f of feats) {
    const l = bySlot.get(f.slot)
    if (l) l.push(f)
    else bySlot.set(f.slot, [f])
  }
  // Fascia di formalità dell'armadio, per ogni ruolo: "elegante" vuol dire i capi più curati che HAI
  const range = new Map<Slot, [number, number]>()
  for (const f of [...feats, ...locked]) {
    const r = range.get(f.slot)
    range.set(f.slot, r ? [Math.min(r[0], f.form), Math.max(r[1], f.form)] : [f.form, f.form])
  }
  const history = input.history ?? []
  return {
    feel, tMin: w.tMin, tMax: w.tMax, rain, wind, indoor,
    layered: w.tMax - w.tMin >= 9,
    seasons: seasonsFor(feel), level, look: rc.look, occasion: rc.occasion, hc, required, optional, range, mood, prefs,
    taste: learnTaste(history, today),
    votes: history.filter((h) => h.rating !== 0).length,
    avgWear: input.items.length ? input.items.reduce((a, b) => a + b.wearCount, 0) / input.items.length : 0,
    today,
    recent: input.recent ?? [],
    creativity: input.creativity ?? 'bilanciato',
    feats, bySlot, locked,
    byId: new Map([...feats, ...locked].map((f) => [f.id, f])),
  }
}

/** Picks → caratteristiche (anche di capi non più tra quelli ammessi, per rivalutare un outfit esistente) */
export function featsOfPicks(ctx: Ctx, picks: Pick[], items: Item[], profiles?: Map<string, GarmentProfile>): Feat[] {
  const byItem = new Map(items.map((i) => [i.id, i]))
  return picks
    .map((p) => ctx.byId.get(p.itemId) ?? (byItem.get(p.itemId) ? featuresOf(byItem.get(p.itemId)!, profiles?.get(p.itemId)) : undefined))
    .filter((f): f is Feat => !!f)
}

export { slotOf }
