import type { Item, OutfitEntry, WeatherSnapshot } from '../db/db'
import { categoryLabel, colorById, type Category, type Season } from './constants'
import { hasTag, resolveType } from './garments'
import type { StylePrefs } from './settings'
import { feelOf, isRainy, isWindy } from './weather'
import { resolveContext, type LookKind, type Occasion, type Tone } from '../engine/context'
import { itemAllowed, pairAllowed, violations, type HardContext } from '../engine/constraints'

// ————— Slot di un outfit —————
export type Slot = 'capospalla' | 'maglia' | 'top' | 'sotto' | 'scarpe' | 'accessorio'
export const SLOT_ORDER: Slot[] = ['capospalla', 'maglia', 'top', 'sotto', 'scarpe', 'accessorio']
export const SLOT_LABEL: Record<Slot, string> = {
  capospalla: 'Capospalla',
  maglia: 'Maglia',
  top: 'Top',
  sotto: 'Sotto',
  scarpe: 'Scarpe',
  accessorio: 'Accessorio',
}
export const SLOT_CATS: Record<Slot, Category[]> = {
  capospalla: ['giacca'],
  maglia: ['maglia'],
  top: ['top'],
  sotto: ['pantaloni', 'shorts'],
  scarpe: ['scarpe'],
  accessorio: ['accessori'],
}
export const slotOf = (c: Category): Slot =>
  (Object.keys(SLOT_CATS) as Slot[]).find((s) => SLOT_CATS[s].includes(c))!

export interface Pick {
  slot: Slot
  itemId: string
}
export interface OutfitResult {
  picks: Pick[]
  reason: string
  engine: 'regole' | 'ai'
  missing: Slot[]
}
export interface StylistInput {
  items: Item[] // solo capi puliti
  weather: WeatherSnapshot | null
  /** Cosa fai oggi (id di OCCASIONS). Accetta ancora i vecchi look: casual, smart, elegante, sportivo */
  occasion: string
  /** Tono: "auto" segue l'occasione, oppure forza casual/smart/elegante/sportivo */
  tone?: Tone
  /** Starò soprattutto al chiuso */
  indoor?: boolean
  mood: string
  /** Outfit passati: valutati (like/dislike) e indossati */
  history?: OutfitEntry[]
  /** Il mio stile (Impostazioni) */
  prefs?: StylePrefs
  /** Outfit proposti di recente (il più recente per primo): per non ripetersi a ogni "Rigenera" */
  recent?: string[][]
  /** "Parti da questo capo": l'outfit si costruisce attorno a lui */
  anchor?: Item
}

// Mood a pulsanti: l'id è anche la parola chiave che il motore riconosce
export const MOODS = [
  { id: 'colore', label: 'Voglia di colore' },
  { id: 'sobrio', label: 'Sobrio' },
  { id: 'total black', label: 'Total black' },
  { id: 'tono su tono', label: 'Tono su tono' },
  { id: 'comodo', label: 'Comodo' },
  { id: 'chic', label: 'Chic' },
] as const
/** Mood che non stanno insieme: sceglierne uno spegne gli altri */
export const MOOD_CLASH: Record<string, string[]> = {
  colore: ['sobrio', 'total black'],
  sobrio: ['colore'],
  'total black': ['colore', 'tono su tono'],
  'tono su tono': ['total black'],
  comodo: ['chic'],
  chic: ['comodo'],
}

// ————— Gusti imparati dallo storico —————
export interface Taste {
  item: Map<string, number> // quanto ti piace un capo
  pair: Map<string, number> // quanto ti piace un abbinamento di due capi
  worn14: Set<string>[] // outfit indossati negli ultimi 14 giorni
  disliked: Set<string>[] // outfit che non ti sono piaciuti
}
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export function learnTaste(history: OutfitEntry[] = [], today: string): Taste {
  const t: Taste = { item: new Map(), pair: new Map(), worn14: [], disliked: [] }
  const now = Date.parse(today)
  for (const h of history) {
    const days = Math.max(0, (now - Date.parse(h.date)) / 86400000)
    const decay = Math.pow(0.5, days / 90) // i gusti di 3 mesi fa contano la metà
    // Like/dislike espliciti valgono molto; averlo indossato è un piccolo "mi piace"
    const w = (h.rating * 1.0 + (h.worn ? 0.3 : 0)) * decay
    if (w) {
      for (const id of h.itemIds) t.item.set(id, (t.item.get(id) ?? 0) + w)
      for (let i = 0; i < h.itemIds.length; i++)
        for (let j = i + 1; j < h.itemIds.length; j++) {
          const k = pairKey(h.itemIds[i], h.itemIds[j])
          t.pair.set(k, (t.pair.get(k) ?? 0) + w)
        }
    }
    if (h.worn && days <= 14) t.worn14.push(new Set(h.itemIds))
    if (h.rating < 0) t.disliked.push(new Set(h.itemIds))
  }
  return t
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

// ————— Contesto derivato da meteo, occasione e mood —————
interface Ctx {
  feel: number
  rain: boolean
  wind: boolean
  seasons: Season[]
  /** Dove puntare dentro l'armadio: 0 = capi più rilassati, 1 = più curati */
  level: number
  /** Formalità minima e massima disponibili per ogni slot */
  range: Map<Slot, [number, number]>
  look: LookKind
  occasion: Occasion
  /** Vincoli obbligatori di oggi */
  hc: HardContext
  moodColor: number // >0 vuole colore, <0 vuole sobrietà
  moodComfort: boolean
  moodDressy: boolean
  moodTonal: boolean
  moodBlack: boolean
  /** Il mood scelto, così com'è (per la nota) */
  moodText: string
  needs: Set<Slot>
  /** Escursione termica forte: vestirsi a strati */
  layered: boolean
  tMax: number
  prefs: StylePrefs
  taste: Taste
  avgWear: number
}

function seasonsFor(feel: number): Season[] {
  if (feel <= 8) return ['inverno']
  if (feel <= 14) return ['autunno', 'inverno', 'primavera']
  if (feel <= 20) return ['primavera', 'autunno']
  if (feel <= 25) return ['primavera', 'estate']
  return ['estate']
}

const STYLE_EFFECT: Record<string, { form: number; color: number }> = {
  classico: { form: 0.5, color: -0.5 },
  minimal: { form: 0, color: -1 },
  casual: { form: -0.5, color: 0 },
  sportivo: { form: -1, color: 0 },
  audace: { form: 0, color: 1 },
}

function buildCtx({ weather, occasion, tone, indoor = false, mood, history, prefs, items }: StylistInput, today: string): Ctx {
  const w = weather ?? { tMin: 14, tMax: 20, precipProb: 0, precipSum: 0, wind: 0, code: 0 }
  const rain = isRainy(w)
  const wind = isWindy(w)
  const feel = feelOf(w)
  const rc = resolveContext(occasion, tone)
  const m = mood.toLowerCase()
  const has = (...k: string[]) => k.some((x) => m.includes(x))
  const p = prefs ?? { style: null, favColors: [], avoidColors: [] }
  const eff = (p.style && STYLE_EFFECT[p.style]) || { form: 0, color: 0 }
  // Il mood del giorno vince sullo stile di base
  const moodColor = has('color', 'allegr', 'vivac', 'osare', 'audac', 'estiv', 'pop') ? 1 : has('minimal', 'sobri', 'scur', 'total black', 'nero', 'neutr', 'discret', 'pulit') ? -1 : eff.color
  const needs = new Set<Slot>(['top', 'sotto', 'scarpe'])
  const look = rc.look
  // Strati in base al clima: col mite basta uno strato, col freddo due (al chiuso serve meno)
  if (indoor ? feel < 10 : feel < 16 || (w.feelMin ?? w.tMin) < 9) needs.add('maglia')
  if (rain || (wind && w.tMax < 20) || feel < 13 || w.tMin < 6 || (look === 'elegante' && w.tMin < 12)) needs.add('capospalla')
  needs.add('accessorio') // facoltativo: viene aggiunto solo se c'è qualcosa di adatto
  const moodComfort = has('comod', 'comfy', 'rilass', 'pigr', 'morbid')
  const moodDressy = has('elegan', 'chic', 'raffinat', 'importante', 'colpo')
  // Livello di eleganza relativo al TUO armadio: look + stile personale + mood
  const level = clamp(rc.level + eff.form * 0.15 + (moodComfort ? -0.35 : 0) + (moodDressy ? 0.35 : 0), 0, 1)
  const range = new Map<Slot, [number, number]>()
  for (const it of items) {
    const sl = slotOf(it.category)
    const r = range.get(sl)
    range.set(sl, r ? [Math.min(r[0], it.formality), Math.max(r[1], it.formality)] : [it.formality, it.formality])
  }
  return {
    feel, rain, wind, seasons: seasonsFor(feel), level, range, look,
    occasion: rc.occasion,
    hc: { feel, rain, shortsOk: rc.shortsOk, indoor },
    moodColor, moodComfort, moodDressy,
    moodTonal: has('tono su tono', 'monocrom', 'total'),
    moodBlack: has('total black', 'tutto nero'),
    moodText: m,
    needs,
    layered: w.tMax - w.tMin >= 9 && (needs.has('maglia') || needs.has('capospalla')),
    tMax: w.tMax,
    prefs: p,
    taste: learnTaste(history, today),
    avgWear: items.length ? items.reduce((a, b) => a + b.wearCount, 0) / items.length : 0,
  }
}

// ————— Colori —————
const strongColors = (it: Item) =>
  [it.colorPrimary, it.colorSecondary].filter((c): c is string => !!c && !colorById(c)?.neutral)

function hueDist(a: string, b: string) {
  const ha = colorById(a)?.hue, hb = colorById(b)?.hue
  if (ha == null || hb == null) return null
  const d = Math.abs(ha - hb) % 360
  return d > 180 ? 360 - d : d
}

function colorScore(cand: Item, chosen: Item[], ctx: Ctx): number {
  const before = new Set(chosen.flatMap(strongColors))
  const mine = strongColors(cand)
  const after = new Set([...before, ...mine])
  let s = 0
  if (after.size > 2) s -= 7 // regola d'oro: max 1-2 colori forti
  if (mine.includes('multicolore') && chosen.some((c) => strongColors(c).includes('multicolore'))) s -= 6
  for (const a of mine) {
    for (const b of before) {
      if (a === b) { s += 1.2; continue } // ripresa dello stesso colore: elegante
      const d = hueDist(a, b)
      if (d == null) continue
      if (d < 40) s += 0.8 // analoghi
      else if (d > 150) s += 0.3 // complementari: ok ma audaci
      else s -= 1.5
    }
  }
  if (ctx.moodColor > 0) s += mine.length ? 3 : -0.8
  if (ctx.moodColor < 0) s += mine.length ? -3.5 : 1
  if (ctx.moodBlack) s += cand.colorPrimary === 'nero' ? 4.5 : cand.colorPrimary === 'antracite' ? 2 : cand.category === 'accessori' ? 0 : -2.5
  // Tono su tono: stessa famiglia di colore dei capi già scelti
  if (ctx.moodTonal && !ctx.moodBlack && chosen.length) {
    const near = chosen.some((c) => c.colorPrimary === cand.colorPrimary || (hueDist(c.colorPrimary, cand.colorPrimary) ?? 99) < 40 ||
      (BROWN.includes(c.colorPrimary) && BROWN.includes(cand.colorPrimary)) || (['grigio', 'antracite', 'nero'].includes(c.colorPrimary) && ['grigio', 'antracite', 'nero'].includes(cand.colorPrimary)))
    s += near ? 2.5 : -1
  }
  // Il mio stile: colori preferiti e da evitare
  const { favColors, avoidColors, style } = ctx.prefs
  if (favColors.includes(cand.colorPrimary)) s += 1.2
  if (cand.colorSecondary && favColors.includes(cand.colorSecondary)) s += 0.5
  if (avoidColors.includes(cand.colorPrimary)) s -= 5
  if (cand.colorSecondary && avoidColors.includes(cand.colorSecondary)) s -= 2
  if (style === 'minimal' && mine.includes('multicolore')) s -= 3
  return s
}

// ————— Abbinamento tra capi: il "buon senso" dello stylist —————
const BROWN = ['marrone', 'cammello', 'beige']
const isSport = (it: Item) => hasTag(it, 'sport') || (it.material.toLowerCase().includes('tecnico') && it.formality <= 1)
const core = (list: Item[]) => list.filter((i) => i.category !== 'accessori')

function pairScore(it: Item, slot: Slot, chosen: Item[], ctx: Ctx): number {
  let s = 0
  const cs = core(chosen)
  // La maglia sotto felpe e maglioni si vede appena: conta poco per la coerenza di stile
  const underLayer = slot === 'top' && chosen.some((c) => c.category === 'maglia')
  // Coerenza di stile: niente tuta con il cappotto elegante
  if (cs.length && slot !== 'accessorio' && !underLayer) {
    const mean = cs.reduce((a, b) => a + b.formality, 0) / cs.length
    s -= Math.max(0, Math.abs(it.formality - mean) - 1) * 2.5
  }
  const bottom = chosen.find((c) => c.category === 'pantaloni' || c.category === 'shorts')
  const knit = chosen.find((c) => c.category === 'maglia')
  const shoes = chosen.find((c) => c.category === 'scarpe')
  // Sovrapposizioni: il dolcevita non va sopra camicie o polo (sotto va una t-shirt)
  // Denim su denim
  if (it.colorPrimary === 'denim' && chosen.some((c) => c.colorPrimary === 'denim')) s -= 4
  // Contrasto tra parte alta (visibile) e pantaloni
  const visibleUpper = slot === 'maglia' || (slot === 'top' && !knit)
  if (visibleUpper && bottom) {
    if (it.colorPrimary === bottom.colorPrimary && it.colorPrimary !== 'nero' && !ctx.moodTonal) s -= 3
    const pair = [it.colorPrimary, bottom.colorPrimary]
    if (pair.includes('nero') && pair.includes('navy')) s -= 1.5
  }
  // Scarpe: niente marrone con il pantalone nero elegante; in palestra solo scarpe sportive
  if (slot === 'scarpe' && bottom) {
    const formalDark = ['nero', 'antracite'].includes(bottom.colorPrimary) && bottom.formality >= 4
    if (formalDark && BROWN.includes(it.colorPrimary)) s -= 5
    if (formalDark && it.colorPrimary === 'nero') s += 1
  }
  // Cintura / accessori in pelle intonati alle scarpe
  if (slot === 'accessorio' && hasTag(it, 'cintura') && shoes && !isSport(shoes)) {
    s += BROWN.includes(it.colorPrimary) === BROWN.includes(shoes.colorPrimary) ? 1.5 : -5
  }
  // Capi leggeri (canotte, sandali): sotto i 16° sono esclusi dai vincoli; tra 16° e 19° meglio di no
  if (hasTag(it, 'leggero') && ctx.feel < 19) s -= 3
  // Capi tecnici da sport: benvenuti nel look sportivo, stonano in quelli curati
  if (slot !== 'accessorio' && slot !== 'capospalla' && isSport(it)) {
    if (ctx.look === 'sportivo') s += 2
    else if (ctx.look === 'elegante') s -= 6
    else if (ctx.look === 'smart') s -= 4
    else s -= 1.5
  }
  return s
}

// ————— Punteggio di un capo per uno slot —————
const WARM = ['lana', 'cashmere', 'piumino', 'velluto']
const LIGHT = ['lino', 'seta']
const RAIN_BAD = ['camoscio', 'tela', 'seta']

function itemScore(it: Item, slot: Slot, chosen: Item[], ctx: Ctx, today: string): number {
  let s = 0
  const mat = it.material.toLowerCase()
  // Eleganza RELATIVA al tuo armadio: "Elegante" sceglie i capi più curati che hai,
  // "Casual" quelli più rilassati. Mai esclusioni secche: un look si trova sempre.
  const [lo, hi] = ctx.range.get(slot) ?? [it.formality, it.formality]
  const target = lo + ctx.level * (hi - lo)
  const underLayer = slot === 'top' && chosen.some((c) => c.category === 'maglia')
  s -= Math.abs(it.formality - target) * (underLayer ? 0.4 : 2.2)
  // Comodo: felpe, tute e sneakers; niente capi rigidi
  if (ctx.moodComfort && slot !== 'accessorio') s += it.formality <= 2 ? 1 : it.formality >= 4 ? -1.5 : 0
  // Stagione
  if (it.seasons.length) s += it.seasons.some((x) => ctx.seasons.includes(x)) ? 2 : -4
  // Materiali vs temperatura e pioggia
  if (WARM.some((m) => mat.includes(m))) s += ctx.feel < 12 ? 1.5 : ctx.feel > 20 ? -4 : 0
  if (LIGHT.some((m) => mat.includes(m))) s += ctx.feel > 22 ? 1.5 : ctx.feel < 14 ? -3 : 0
  if (ctx.rain && (slot === 'scarpe' || slot === 'capospalla') && RAIN_BAD.some((m) => mat.includes(m))) s -= 4
  if (ctx.rain && slot === 'capospalla' && (mat.includes('tecnico') || mat.includes('piumino') || hasTag(it, 'pioggia'))) s += 2
  if (slot === 'capospalla' && ctx.feel < 6 && mat.includes('piumino')) s += 2
  // Shorts solo se fa caldo e il contesto lo permette
  // (sotto i 19° o se l'occasione non li ammette sono esclusi dai vincoli obbligatori)
  if (it.category === 'shorts') {
    if (ctx.feel < 21) s -= 3
    s += { casual: 1.5, sportivo: 2, smart: -3, elegante: -8 }[ctx.look]
  }
  // Occasioni in cui conta stare comodi (viaggio, relax, sport): premia i capi morbidi
  if (slot !== 'accessorio' && ctx.occasion.comfort >= 0.7) s += (ctx.occasion.comfort - 0.6) * (it.formality <= 2 ? 2 : it.formality >= 4 ? -2 : 0)
  // Colori e abbinamento con gli altri capi
  s += colorScore(it, chosen, ctx)
  s += pairScore(it, slot, chosen, ctx)
  // A strati: con forte escursione termica lo strato esterno deve potersi togliere
  if (ctx.layered && ctx.tMax >= 16) {
    if (slot === 'capospalla' && (mat.includes('piumino') || resolveType(it)?.id === 'cappotto')) s -= 2
    if (slot === 'maglia' && ['cardigan', 'maglioncino', 'gilet-maglia'].includes(resolveType(it)?.id ?? '')) s += 1
  }
  // Gusti imparati da like/dislike
  s += taste(it, chosen, ctx)
  // Varietà: evita i capi appena indossati, rispolvera quelli dimenticati
  if (it.lastWorn) {
    const days = (Date.parse(today) - Date.parse(it.lastWorn)) / 86400000
    if (days < 1) s -= 4
    else if (days < 3) s -= 2
    else if (days > 21) s += 0.8
  } else if (it.wearCount === 0) s += 0.6
  s -= clamp((it.wearCount - ctx.avgWear) * 0.08, -1, 1.5)
  return s
}

function taste(it: Item, chosen: Item[], ctx: Ctx): number {
  const t = ctx.taste
  let s = clamp(t.item.get(it.id) ?? 0, -3, 3)
  for (const c of chosen) s += clamp(t.pair.get(pairKey(it.id, c.id)) ?? 0, -2, 2) * 0.8
  // Anti-ripetizione: niente outfit (quasi) uguali a quelli degli ultimi 14 giorni
  const ids = new Set([...core(chosen).map((c) => c.id), it.id])
  const overlap = (set: Set<string>) => [...ids].filter((id) => set.has(id)).length
  if (it.category !== 'accessori') {
    if (t.worn14.some((w) => overlap(w) >= 3)) s -= 4
    if (t.disliked.some((d) => overlap(d) >= 3)) s -= 5
  }
  return s
}

/** Estrazione pesata: i migliori vincono quasi sempre, ma con un po' di sorpresa */
function weightedPick<T>(list: { v: T; score: number }[], temperature = 1.3): T | undefined {
  if (!list.length) return undefined
  const max = Math.max(...list.map((x) => x.score))
  const w = list.map((x) => Math.exp((x.score - max) / temperature))
  const sum = w.reduce((a, b) => a + b, 0)
  let r = Math.random() * sum
  for (let i = 0; i < list.length; i++) {
    r -= w[i]
    if (r <= 0) return list[i].v
  }
  return list[list.length - 1].v
}

const PICK_ORDER: Slot[] = ['sotto', 'maglia', 'top', 'capospalla', 'scarpe', 'accessorio']

interface Candidate {
  picks: Pick[]
  chosen: Item[]
  missing: Slot[]
  quality: number // bontà dell'outfit: colori, abbinamenti, meteo, look, mood, gusti
}

/** Un outfit costruito capo per capo, pescando con un po' di libertà */
function buildOne(input: StylistInput, ctx: Ctx, today: string, temperature: number): Candidate {
  const chosen: Item[] = []
  const picks: Pick[] = []
  const missing: Slot[] = []
  let quality = 0
  // Il capo di partenza va per primo: tutto il resto si abbina a lui
  const anchor = input.anchor
  const anchorSlot = anchor ? slotOf(anchor.category) : null
  if (anchor && anchorSlot) {
    chosen.push(anchor)
    picks.push({ slot: anchorSlot, itemId: anchor.id })
  }
  for (const slot of PICK_ORDER) {
    if (!ctx.needs.has(slot) || slot === anchorSlot) continue
    // Vincoli obbligatori prima di tutto: i capi esclusi non entrano neanche in gara
    const cands = input.items.filter((it) => SLOT_CATS[slot].includes(it.category) && itemAllowed(it, ctx.hc) && chosen.every((c) => pairAllowed(c, it)))
    if (!cands.length) {
      if (slot !== 'accessorio') missing.push(slot)
      continue
    }
    const scored = cands.map((it) => ({ v: it, score: itemScore(it, slot, chosen, ctx, today) }))
    if (slot === 'accessorio' && Math.max(...scored.map((x) => x.score)) < -2) continue
    const it = weightedPick(scored, temperature)
    if (it) {
      chosen.push(it)
      picks.push({ slot, itemId: it.id })
      // Ogni capo è valutato insieme a quelli già scelti: la somma misura tutto l'outfit
      if (slot !== 'accessorio') quality += scored.find((x) => x.v === it)!.score
    }
  }
  return { picks: sortPicks(picks), chosen, missing, quality }
}

/** Quanto un outfit somiglia a quelli appena proposti (il più recente pesa di più) */
function repetition(c: Candidate, recent: string[][]): number {
  const ids = c.chosen.filter((x) => x.category !== 'accessori').map((x) => x.id)
  let pen = 0
  recent.slice(0, 8).forEach((r, i) => {
    const w = Math.pow(0.7, i)
    const shared = ids.filter((id) => r.includes(id)).length
    pen += w * (shared >= ids.length ? 9 : shared * 1.7)
  })
  return pen
}

/**
 * Lo stylist non pesca a caso: costruisce tante combinazioni diverse, le confronta
 * e tiene la migliore. "Prossimo" dà la migliore tra quelle non appena viste.
 */
export function generateRules(input: StylistInput, today: string): OutfitResult {
  const ctx = buildCtx(input, today)
  if (input.anchor) ctx.needs.add(slotOf(input.anchor.category))
  const seen = new Map<string, Candidate>()
  for (let k = 0; k < 60; k++) {
    const c = buildOne(input, ctx, today, k < 4 ? 0.35 : 1.1)
    const key = c.picks.map((p) => p.itemId).sort().join()
    if (!seen.has(key)) seen.set(key, c)
  }
  const recent = input.recent ?? []
  // Ultimo controllo dei vincoli sull'outfit intero (se nessuno li rispetta, tengo comunque il migliore)
  const all = [...seen.values()]
  const valid = all.filter((c) => violations(c.chosen, ctx.hc, { wardrobe: input.items }).length === 0)
  const ranked = (valid.length ? valid : all).map((c) => ({ c, score: c.quality - repetition(c, recent) })).sort((a, b) => b.score - a.score)
  // Tra quelli praticamente alla pari (scarto < 0.6) scelgo a caso: un filo di sorpresa, mai a scapito della qualità
  const best = ranked[0].score
  const top = ranked.filter((x) => best - x.score < 0.6)
  const win = top[Math.floor(Math.random() * top.length)].c
  return { picks: win.picks, reason: explain(win.chosen, ctx, input.weather, today, input.anchor), engine: 'regole', missing: win.missing }
}

/** Sostituisce un solo capo tenendo fermi gli altri */
export function swapRules(input: StylistInput, current: Pick[], slot: Slot, exclude: Set<string>, today: string): Pick[] {
  const ctx = buildCtx(input, today)
  const byId = new Map(input.items.map((i) => [i.id, i]))
  const others = current.filter((p) => p.slot !== slot).map((p) => byId.get(p.itemId)).filter((x): x is Item => !!x)
  const cur = current.find((p) => p.slot === slot)?.itemId
  const ok = (it: Item) => SLOT_CATS[slot].includes(it.category) && it.id !== cur && itemAllowed(it, ctx.hc) && others.every((o) => pairAllowed(o, it))
  let cands = input.items.filter((it) => ok(it) && !exclude.has(it.id))
  // Finiti i nuovi candidati si ricomincia il giro
  if (!cands.length) cands = input.items.filter(ok)
  const it = weightedPick(cands.map((v) => ({ v, score: itemScore(v, slot, others, ctx, today) })), 0.8)
  if (!it) return current
  return sortPicks([...current.filter((p) => p.slot !== slot), { slot, itemId: it.id }])
}

export const sortPicks = (p: Pick[]) => [...p].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))

const itemName = (it: Item) =>
  (it.name || `${resolveType(it)?.label ?? categoryLabel(it.category)} ${colorById(it.colorPrimary)?.label.toLowerCase() ?? ''}`).trim().toLowerCase()

function explain(chosen: Item[], ctx: Ctx, w: WeatherSnapshot | null, today: string, anchor?: Item): string {
  const parts: string[] = []
  if (anchor) parts.push(`Tutto costruito attorno a ${itemName(anchor)}.`)
  // Il look e il mood scelti: dico come li ho interpretati
  const LOOK_NOTE: Record<string, string> = {
    elegante: 'Versione elegante: i capi più curati che hai.',
    smart: 'Smart casual: curato senza essere formale.',
    sportivo: 'Sportivo: comodo e pronto a muoversi.',
  }
  // Le note dei mood dicono la verità: se nell'armadio pulito manca il materiale, lo ammetto
  const blacks = core(chosen).filter((c) => c.colorPrimary === 'nero').length
  const colored = chosen.some((c) => strongColors(c).length > 0)
  const MOOD_NOTE: [string, string][] = [
    ['total black', blacks >= 2 ? 'Total black, come chiesto.' : blacks === 1 ? 'Nero dove possibile: non hai abbastanza capi neri puliti per un total black.' : 'Niente capi neri puliti: il total black oggi non riesco a farlo.'],
    ['colore', colored ? 'Con il colore in primo piano.' : 'Non ho capi colorati puliti da proporti: resto sui neutri.'],
    ['sobrio', 'Toni sobri.'],
    ['tono su tono', 'Tono su tono.'],
    ['comodo', 'Comodità prima di tutto.'],
    ['chic', 'Con un tocco chic.'],
  ]
  const intro = [LOOK_NOTE[ctx.look] ?? '', ...MOOD_NOTE.filter(([k]) => ctx.moodText.includes(k)).map(([, v]) => v)].filter(Boolean)
  if (intro.length) parts.push(intro.join(' '))
  // 1. Il meteo e gli strati
  if (w) {
    const outer = chosen.find((c) => c.category === 'giacca') ?? chosen.find((c) => c.category === 'maglia')
    if (ctx.rain) parts.push('Pioggia in arrivo: niente camoscio, e un capospalla che protegga.')
    else if (ctx.layered && outer) parts.push(`Escursione termica (${w.tMin}° → ${w.tMax}°): vestiti a strati, nel pomeriggio puoi togliere ${itemName(outer)}.`)
    else if (ctx.feel < 10) parts.push(`Giornata fredda (${w.tMin}°–${w.tMax}°): strati caldi e materiali pesanti.`)
    else if (ctx.feel > 24) parts.push(`Caldo (${w.tMax}°): tessuti leggeri e silhouette ariose.`)
    else parts.push(`Clima mite (${w.tMin}°–${w.tMax}°): ${ctx.needs.has('maglia') ? 'uno strato in più per la mattina.' : 'basta un layering leggero.'}`)
  }
  // 2. La storia dei colori
  const strong = [...new Set(chosen.flatMap(strongColors))].map((c) => colorById(c)?.label.toLowerCase())
  if (!strong.length) parts.push('Palette tutta neutra, pulita e facile.')
  else if (strong.length === 1) parts.push(`Base neutra con un solo accento: ${strong[0]}.`)
  else parts.push(`Due colori forti in dialogo: ${strong.join(' e ')}, il resto neutro.`)
  // 3. Una nota personale: gusti imparati o capi da rispolverare
  const t = ctx.taste
  let bestPair: [Item, Item, number] | null = null
  for (let i = 0; i < chosen.length; i++)
    for (let j = i + 1; j < chosen.length; j++) {
      const v = t.pair.get(pairKey(chosen[i].id, chosen[j].id)) ?? 0
      if (v >= 0.9 && (!bestPair || v > bestPair[2])) bestPair = [chosen[i], chosen[j], v]
    }
  const rest = chosen.filter((c) => c !== anchor) // il capo di partenza è già citato
  const loved = rest.filter((c) => (t.item.get(c.id) ?? 0) >= 0.9).sort((a, b) => (t.item.get(b.id) ?? 0) - (t.item.get(a.id) ?? 0))[0]
  const forgotten = rest.find((c) => c.lastWorn && (Date.parse(today) - Date.parse(c.lastWorn)) / 86400000 > 21)
  const fresh = rest.find((c) => !c.lastWorn && c.wearCount === 0 && c.category !== 'accessori')
  if (bestPair) parts.push(`${cap(itemName(bestPair[0]))} con ${itemName(bestPair[1])}: un abbinamento che ti è già piaciuto.`)
  else if (loved) parts.push(`Riprendo ${itemName(loved)}, che ti piace.`)
  else if (forgotten) parts.push(`Rispolvero ${itemName(forgotten)}, che non metti da un po’.`)
  else if (fresh) parts.push(`Prima uscita per ${itemName(fresh)}.`)
  return parts.join(' ')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
