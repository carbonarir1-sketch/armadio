// ————— Motore 2.0: ricerca —————
// 1. Contesto e vincoli obbligatori (i capi esclusi non entrano neanche in gara).
// 2. Formule realizzabili con il TUO armadio, ordinate per occasione, meteo, creatività e mood.
// 3. Per ogni formula e struttura di strati: beam search su ruoli, guidata da punteggi dei capi e delle coppie
//    (precalcolati); gli outfit completi si valutano con il punteggio globale (score.ts).
//    Per i test c'è anche la ricerca esaustiva, per misurare quanto la beam si avvicina all'ottimo.
// 4. Accessorio facoltativo, solo se migliora l'outfit.
// 5. Soglia di qualità, poi varietà MMR: un mazzo di proposte buone E diverse tra loro.

import type { Item, WeatherSnapshot } from '../../db/db'
import { SLOT_CATS, sortPicks, type Pick, type Slot } from '../../lib/outfit'
import { pairAllowed, violations } from '../constraints'
import { buildCtx, featsOfPicks, type Ctx, type EngineInput, type VariationKind } from './ctx'
import { explain, faithful } from './explain'
import { STYLE_IDS, styleCos, type Feat, type StyleVec } from './features'
import { FORMULAS, formulaById, type Formula } from './formulas'
import { levelFit, outfitSimilarity, pairCompat, roleFit, scoreOutfit, type Breakdown, type ScoreOpts } from './score'

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const gauss = (d: number, s: number) => Math.exp(-((d / s) ** 2))

export interface Proposal {
  picks: Pick[]
  /** faithful = l'outfit rispetta davvero la formula; altrimenti ne è solo ispirato */
  formula: { id: string; label: string; faithful: boolean } | null
  score: Breakdown
  /** Punteggio usato per ordinare (totale + adattamento della formula + variazione) */
  rank: number
  reason: string
  missing: Slot[]
}
export interface ComposeResult {
  proposals: Proposal[]
  /** La variazione chiesta non è realizzabile con i capi puliti: è la più vicina possibile */
  unmet?: boolean
  /** Statistiche della ricerca (per il banco di prova) */
  stats: { formulas: string[]; evaluated: number; candidates: number; ms: number }
}
export interface ComposeOpts {
  variation?: { kind: VariationKind; base: Pick[] }
  /** Quante proposte nel mazzo */
  k?: number
  mode?: 'beam' | 'esaustiva'
  beamWidth?: number
  score?: ScoreOpts
  /** Riusa le caratteristiche dei capi tra una chiamata e l'altra */
  featCache?: Map<string, Feat>
  /** Il meteo, per la spiegazione */
  weather?: WeatherSnapshot | null
  /** Un filo di casualità tra outfit alla pari (default sì; no per gli esperimenti) */
  jitter?: boolean
}

export const BEAM_WIDTH = 80
const SEARCH_ORDER: Slot[] = ['sotto', 'top', 'maglia', 'capospalla', 'scarpe']
const PREF_STYLE: Record<string, Partial<StyleVec>> = {
  classico: { classico: 1, sartoriale: 0.5 },
  minimal: { minimal: 1 },
  casual: { streetwear: 0.5, workwear: 0.4, minimal: 0.3 },
  sportivo: { sportivo: 1, streetwear: 0.4 },
}
const isDark = (f: Feat) => (f.palette[0]?.L ?? 1) < 0.33 && (f.palette[0]?.C ?? 0) < 0.06
const isChroma = (f: Feat) => f.palette.some((p) => !p.neutral && p.C >= 0.035 && p.share >= 0.3)

// ————— Quali formule provare oggi —————
function rankFormulas(ctx: Ctx, variation?: { kind: VariationKind; base: Feat[] }): { f: Formula; w: number }[] {
  const core = ctx.feats.filter((x) => x.slot !== 'accessorio')
  const sportOcc = !!ctx.occasion.sport || ctx.look === 'sportivo'
  const out: { f: Formula; w: number }[] = []
  for (const f of FORMULAS) {
    let w0 = 1
    if (sportOcc && !f.sport) continue
    if (f.sport && !sportOcc) {
      if (ctx.level > 0.4) continue
      w0 = 0.55 // fuori dallo sport, l'athleisure è un'opzione, non la regola
    }
    const [lo, hi] = f.level
    let w = w0 * (ctx.level < lo ? gauss(lo - ctx.level, 0.15) : ctx.level > hi ? gauss(ctx.level - hi, 0.15) : 1)
    if (f.feel) w *= ctx.feel < f.feel[0] ? gauss(f.feel[0] - ctx.feel, 4) : ctx.feel > f.feel[1] ? gauss(ctx.feel - f.feel[1], 4) : 1.1
    // Il tuo armadio la sostiene? Servono almeno un top e un sotto adatti
    const fit = (slot: Slot) => [...(ctx.bySlot.get(slot) ?? []), ...ctx.locked.filter((l) => l.slot === slot)].filter((x) => roleFit(x, f) >= 0.6).length
    const tops = fit('top') + fit('maglia'), bottoms = fit('sotto')
    if (!tops || !bottoms) w *= 0.25
    else w *= Math.min(1, 0.55 + 0.15 * Math.min(tops, bottoms))
    if (f.palette === 'nero' && core.filter(isDark).length < 3) w *= 0.15
    if (f.palette === 'contrasto' && new Set(core.filter(isChroma).map((x) => x.it.colorPrimary)).size < 2) w *= 0.15
    if (f.statement && !core.some((x) => x.presence >= 0.55)) w *= 0.2
    // Affinità con lo stile del tuo armadio
    if (Object.keys(f.styles).length) w *= 0.6 + 0.4 * (core.reduce((s, x) => s + styleCos(x.styles, f.styles), 0) / (core.length || 1))
    else w *= 0.8
    // Creatività
    w *= ctx.creativity === 'sicuro' ? 1 - 0.6 * f.creative : ctx.creativity === 'creativo' ? 0.55 + 0.45 * f.creative : 1 - 0.3 * Math.abs(f.creative - 0.3)
    // Mood
    if (ctx.mood.black) w *= f.id === 'total-black' ? 3 : f.palette === 'scuri' ? 1.3 : 0.8
    if (ctx.mood.tonal) w *= f.palette === 'tono' ? 1.6 : 0.9
    if (ctx.mood.color > 0) w *= ['color-block', 'statement', 'preppy'].includes(f.id) ? 1.5 : f.palette === 'neutri' ? 0.8 : 1
    if (ctx.mood.color < 0) w *= ['color-block', 'statement'].includes(f.id) ? 0.3 : f.palette === 'neutri' || f.palette === 'tono' ? 1.2 : 1
    if (ctx.mood.comfort) w *= ['weekend', 'athleisure', 'streetwear', 'scandi'].includes(f.id) ? 1.4 : 0.9
    if (ctx.mood.chic) w *= ['quiet-luxury', 'minimal-evening', 'old-money', 'relaxed-tailoring'].includes(f.id) ? 1.4 : 0.9
    // Il mio stile
    const ps = ctx.prefs.style
    if (ps && PREF_STYLE[ps] && Object.keys(f.styles).length) w *= 0.85 + 0.3 * styleCos(f.styles as StyleVec, PREF_STYLE[ps])
    if (ps === 'audace') w *= 0.8 + 0.4 * f.creative
    // Variazioni
    if (variation) {
      const k = variation.kind
      if (k === 'streetwear') w *= 0.4 + (f.styles.streetwear ?? 0) * 1.2
      if (k === 'minimal') w *= 0.4 + (f.styles.minimal ?? 0) * 1.2
      if (k === 'colore') w *= f.palette === 'accento' || f.palette === 'contrasto' || f.statement ? 1.4 : 0.8
      if (k === 'palette' || k === 'scarpe') w = Math.max(w, 0.05)
    }
    if (w > 0.03) out.push({ f, w })
  }
  out.sort((a, b) => b.w - a.w)
  const n = ctx.creativity === 'sicuro' ? 5 : ctx.creativity === 'creativo' ? 8 : 6
  return out.slice(0, n)
}

// ————— Strutture di strati da provare —————
function structures(ctx: Ctx, fixed: Map<Slot, Feat>): { slots: Slot[]; missing: Slot[] }[] {
  const has = (s: Slot) => fixed.has(s) || (ctx.bySlot.get(s)?.length ?? 0) > 0
  const missing = [...ctx.required].filter((s) => !has(s))
  const base = [...ctx.required].filter(has)
  for (const s of fixed.keys()) if (!base.includes(s) && s !== 'accessorio') base.push(s)
  const opt = (['maglia', 'capospalla'] as Slot[]).filter((s) => ctx.optional.has(s) && !base.includes(s) && has(s))
  const out: { slots: Slot[]; missing: Slot[] }[] = []
  const combos = opt.length === 2 ? [[], [opt[0]], [opt[1]], opt] : opt.length === 1 ? [[], opt] : [[]]
  for (const c of combos) out.push({ slots: SEARCH_ORDER.filter((s) => base.includes(s) || c.includes(s)), missing })
  return out
}

// ————— Punteggi rapidi per guidare la ricerca —————
function unary(x: Feat, f: Formula, ctx: Ctx): number {
  let u = 0.3 * roleFit(x, f) + 0.2 * (Object.keys(f.styles).length ? styleCos(x.styles, f.styles) : 0.6) + 0.25 * levelFit(x, ctx)
  let wth = x.it.seasons.length && !x.it.seasons.some((s) => ctx.seasons.includes(s)) ? 0.4 : 1
  if (ctx.rain && x.rainBad && (x.slot === 'scarpe' || x.slot === 'capospalla')) wth -= 0.5
  if (ctx.feel > 22 && x.warmth >= 0.6) wth -= 0.5
  u += 0.15 * clamp(wth)
  const mf = x.form < f.form[0] ? gauss(f.form[0] - x.form, 1) : x.form > f.form[1] ? gauss(x.form - f.form[1], 1) : 1
  u += 0.1 * mf
  const p0 = x.palette[0]
  if (p0) {
    const strat = ctx.mood.black ? 'nero' : f.palette
    if (strat === 'nero') u += isDark(x) ? 0.15 : x.slot === 'accessorio' ? 0 : -0.1
    if (strat === 'chiari') u += p0.L > 0.7 ? 0.06 : p0.L < 0.4 ? -0.05 : 0
    if (strat === 'scuri') u += p0.L < 0.42 ? 0.05 : 0
    if (ctx.mood.color > 0 && isChroma(x)) u += 0.08
    if (ctx.mood.color < 0 && isChroma(x)) u -= 0.08
  }
  if (ctx.prefs.avoidColors.includes(x.it.colorPrimary)) u -= 0.3
  u += 0.06 * Math.tanh((ctx.taste.item.get(x.id) ?? 0) / 2)
  if (x.it.lastWorn && (Date.parse(ctx.today) - Date.parse(x.it.lastWorn)) / 86400000 < 1) u -= 0.08
  return u
}
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}
function pairColor(a: Feat, b: Feat): number {
  const pa = a.palette[0], pb = b.palette[0]
  if (!pa || !pb) return 0.8
  const ca = !pa.neutral && pa.C >= 0.035, cb = !pb.neutral && pb.C >= 0.035
  if (ca && cb) {
    const d = hueDist(pa.h, pb.h)
    return d < 45 ? 0.9 : d >= 150 ? 0.72 : 0.42
  }
  if (ca || cb) return 0.9
  return Math.abs(pa.L - pb.L) < 0.08 && pa.label !== pb.label ? 0.72 : 0.85
}

interface Partial_ {
  items: Feat[]
  u: number
  p: number
  np: number
  score: number
}

function beamSearch(ctx: Ctx, f: Formula, slots: Slot[], fixed: Map<Slot, Feat>, width: number, cache: SearchCache): Feat[][] {
  const start = [...fixed.values()].filter((x) => x.slot !== 'accessorio')
  let partials: Partial_[] = [{ items: start, u: start.reduce((s, x) => s + cache.unary(x, f), 0), p: 0, np: 0, score: 0 }]
  for (const slot of slots) {
    if (fixed.has(slot)) continue
    const cands = ctx.bySlot.get(slot) ?? []
    const next: Partial_[] = []
    for (const part of partials)
      for (const c of cands) {
        if (!part.items.every((x) => pairAllowed(x.it, c.it))) continue
        let p = part.p, np = part.np
        for (const x of part.items) {
          p += cache.pair(x, c)
          np++
        }
        const u = part.u + cache.unary(c, f)
        const n = part.items.length + 1
        next.push({ items: [...part.items, c], u, p, np, score: u / n + (np ? p / np : 0.8) })
      }
    if (!next.length) continue
    next.sort((a, b) => b.score - a.score)
    // Beam con varietà: nessun capo può occupare più del 40% del fascio (altrimenti tutto converge sullo stesso pantalone)
    const cap = Math.max(2, Math.ceil(width * 0.4))
    const uses = new Map<string, number>()
    const kept: Partial_[] = []
    for (const p of next) {
      if (kept.length >= width) break
      if (p.items.some((x) => !fixed.has(x.slot) && (uses.get(x.id) ?? 0) >= cap)) continue
      for (const x of p.items) uses.set(x.id, (uses.get(x.id) ?? 0) + 1)
      kept.push(p)
    }
    partials = kept
  }
  return partials.map((p) => p.items)
}

function exhaustive(ctx: Ctx, slots: Slot[], fixed: Map<Slot, Feat>): Feat[][] {
  let acc: Feat[][] = [[...fixed.values()].filter((x) => x.slot !== 'accessorio')]
  for (const slot of slots) {
    if (fixed.has(slot)) continue
    const cands = ctx.bySlot.get(slot) ?? []
    if (!cands.length) continue
    const next: Feat[][] = []
    for (const o of acc) for (const c of cands) if (o.every((x) => pairAllowed(x.it, c.it))) next.push([...o, c])
    acc = next
  }
  return acc
}

class SearchCache {
  private u = new Map<string, number>()
  private pc = new Map<string, number>()
  constructor(private ctx: Ctx) {}
  unary(x: Feat, f: Formula) {
    const k = f.id + '|' + x.id
    let v = this.u.get(k)
    if (v == null) this.u.set(k, (v = unary(x, f, this.ctx)))
    return v
  }
  pair(a: Feat, b: Feat) {
    const k = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id
    let v = this.pc.get(k)
    if (v == null) this.pc.set(k, (v = 0.6 * pairCompat(a, b) + 0.4 * pairColor(a, b)))
    return v
  }
}

// ————— Variazioni a un tocco —————
const meanOf = (o: Feat[], fn: (x: Feat) => number) => {
  const core = o.filter((x) => x.slot !== 'accessorio')
  return core.reduce((s, x) => s + fn(x), 0) / (core.length || 1)
}
const upperWarmth = (o: Feat[]) => o.filter((x) => ['top', 'maglia', 'capospalla'].includes(x.slot)).reduce((s, x) => s + x.warmth, 0)
const styleMean = (o: Feat[], k: (typeof STYLE_IDS)[number]) => meanOf(o, (x) => x.styles[k])

function variationCheck(kind: VariationKind, o: Feat[], s: Breakdown, base: Feat[], bs: Breakdown): { met: boolean; bonus: number } {
  const ids = new Set(base.filter((x) => x.slot !== 'accessorio').map((x) => x.id))
  const shared = o.filter((x) => x.slot !== 'accessorio' && ids.has(x.id)).length
  const keep = Math.min(0.075, 0.025 * shared) // resta una variazione, non un outfit nuovo
  switch (kind) {
    case 'elegante': return { met: meanOf(o, (x) => x.form) >= meanOf(base, (x) => x.form) + 0.3, bonus: keep }
    case 'casual': return { met: meanOf(o, (x) => x.form) <= meanOf(base, (x) => x.form) - 0.3, bonus: keep }
    case 'colore': return { met: s.harmony.chromaW >= bs.harmony.chromaW + 0.08, bonus: keep }
    case 'minimal': return { met: styleMean(o, 'minimal') - s.harmony.chromaW > styleMean(base, 'minimal') - bs.harmony.chromaW + 0.04, bonus: keep }
    case 'streetwear': return { met: styleMean(o, 'streetwear') >= styleMean(base, 'streetwear') + 0.08, bonus: keep }
    case 'comodo': return { met: meanOf(o, (x) => (x.soft ? 1 : 0)) >= Math.min(1, meanOf(base, (x) => (x.soft ? 1 : 0)) + 0.2), bonus: keep }
    case 'caldo': return { met: upperWarmth(o) >= upperWarmth(base) + 0.25, bonus: keep }
    case 'leggero': return { met: upperWarmth(o) <= upperWarmth(base) - 0.2, bonus: keep }
    case 'scarpe': return { met: true, bonus: 0 }
    case 'palette': {
      const pal = (l: Feat[]) => new Set(l.filter((x) => x.slot !== 'accessorio').map((x) => x.it.colorPrimary))
      const a = pal(o), b = pal(base)
      const inter = [...a].filter((c) => b.has(c)).length
      const sim = inter / (a.size + b.size - inter || 1)
      return { met: shared <= 1 && sim >= 0.5, bonus: 0.1 * sim }
    }
  }
}

// ————— Il punto d'ingresso: un mazzo di proposte —————
interface Cand {
  o: Feat[]
  f: Formula | null
  s: Breakdown
  rank: number
  key: string
}

export function compose(input: EngineInput, today: string, opts: ComposeOpts = {}): ComposeResult {
  const t0 = performance.now()
  const ctx = buildCtx(input, today, opts.featCache)
  const k = opts.k ?? 8
  let variation: { kind: VariationKind; base: Feat[] } | undefined
  let baseScore: Breakdown | null = null
  const fixed = new Map<Slot, Feat>()
  for (const l of ctx.locked) fixed.set(l.slot, l)
  const excluded = new Set<string>()
  if (opts.variation) {
    const base = featsOfPicks(ctx, opts.variation.base, [...input.items, ...(input.locked ?? [])], input.profiles)
    variation = { kind: opts.variation.kind, base }
    const kind = opts.variation.kind
    if (kind === 'scarpe') {
      for (const x of base) if (x.slot !== 'scarpe' && x.slot !== 'accessorio') fixed.set(x.slot, x)
      base.filter((x) => x.slot === 'scarpe').forEach((x) => excluded.add(x.id))
    }
    if (kind === 'elegante') ctx.level = clamp(ctx.level + 0.3)
    if (kind === 'casual') ctx.level = clamp(ctx.level - 0.3)
    if (kind === 'colore') ctx.mood.color = 1
    if (kind === 'minimal') ctx.mood.color = Math.min(ctx.mood.color, 0)
    if (kind === 'comodo') ctx.mood.comfort = true
    if (excluded.size) for (const [s, l] of ctx.bySlot) ctx.bySlot.set(s, l.filter((x) => !excluded.has(x.id)))
  }
  const formulas = rankFormulas(ctx, variation)
  const maxW = formulas[0]?.w ?? 1
  if (variation) baseScore = scoreOutfit(variation.base, formulas[0]?.f ?? null, ctx, opts.score)
  const cache = new SearchCache(ctx)
  const structs = structures(ctx, fixed)
  const missing = structs[0]?.missing ?? []
  const pool = new Map<string, Cand>()
  let evaluated = 0
  const width = opts.beamWidth ?? BEAM_WIDTH
  const consider = (o: Feat[], f: Formula | null, fw: number) => {
    const key = o.map((x) => x.id).sort().join()
    const s = scoreOutfit(o, f, ctx, opts.score)
    evaluated++
    // La formula giusta per oggi pesa un poco anche a parità di outfit
    let rank = s.total + 0.03 * (fw / maxW) + (opts.jitter === false ? 0 : (Math.random() - 0.5) * 0.006)
    if (variation && baseScore) {
      const v = variationCheck(variation.kind, o, s, variation.base, baseScore)
      rank += v.bonus - (v.met ? 0 : 0.5)
    }
    const prev = pool.get(key)
    if (!prev || rank > prev.rank) pool.set(key, { o, f, s, rank, key })
  }
  for (const { f, w } of formulas)
    for (const st of structs) {
      const outs = opts.mode === 'esaustiva' ? exhaustive(ctx, st.slots, fixed) : beamSearch(ctx, f, st.slots, fixed, width, cache)
      for (const o of outs) consider(o, f, w)
    }
  // Vincoli sull'outfit intero e niente doppioni della variazione di partenza
  const lockedIds = ctx.locked.map((l) => l.id)
  const baseKey = variation ? variation.base.filter((x) => x.slot !== 'accessorio').map((x) => x.id).sort().join() : null
  let cands = [...pool.values()].filter((c) => c.key !== baseKey && violations(c.o.map((x) => x.it), ctx.hc, { wardrobe: input.items, locked: lockedIds }).length === 0)
  if (!cands.length) cands = [...pool.values()]
  cands.sort((a, b) => b.rank - a.rank)
  // Accessorio facoltativo: solo se migliora davvero
  const accs = fixed.has('accessorio') ? [] : ctx.bySlot.get('accessorio') ?? []
  const fixedAcc = fixed.get('accessorio')
  for (const c of cands.slice(0, 60)) {
    if (fixedAcc) {
      c.o = [...c.o, fixedAcc]
      c.s = scoreOutfit(c.o, c.f, ctx, opts.score)
      continue
    }
    let best: { o: Feat[]; s: Breakdown } | null = null
    for (const a of accs) {
      const o = [...c.o, a]
      const s = scoreOutfit(o, c.f, ctx, opts.score)
      evaluated++
      if (s.total > (best?.s.total ?? c.s.total) + 0.003) best = { o, s }
    }
    if (best) {
      c.rank += best.s.total - c.s.total
      c.o = best.o
      c.s = best.s
    }
  }
  cands.sort((a, b) => b.rank - a.rank)
  const unmet = variation && baseScore ? !cands.some((c) => variationCheck(variation!.kind, c.o, c.s, variation!.base, baseScore!).met) : undefined

  // Soglia di qualità: la varietà non può far passare un outfit scadente
  const bestQ = Math.max(...cands.slice(0, 40).map((c) => c.s.quality), 0)
  const floor = Math.max(0.5, bestQ - 0.1)
  const eligible = cands.filter((c) => c.s.quality >= floor).slice(0, 150)
  const pick = eligible.length ? eligible : cands.slice(0, 20)
  const deck = mmr(pick, k, ctx.creativity === 'sicuro' ? 0.75 : ctx.creativity === 'creativo' ? 0.45 : 0.6, new Set([...fixed.values()].map((x) => x.id)))
  const proposals = deck.map((c) => toProposal(c, ctx, missing, opts.weather ?? input.weather))
  return { proposals, unmet, stats: { formulas: formulas.map((x) => x.f.id), evaluated, candidates: pool.size, ms: performance.now() - t0 } }
}

function mmr(cands: Cand[], k: number, lambda: number, fixed: Set<string>): Cand[] {
  if (!cands.length) return []
  const hi = cands[0].rank, lo = cands[cands.length - 1].rank
  const norm = (r: number) => (hi - lo > 1e-6 ? (r - lo) / (hi - lo) : 1)
  const sel: Cand[] = [cands[0]]
  const rest = cands.slice(1)
  // Nessun capo (tranne quelli bloccati) in più di metà del mazzo: sfogliando si vedono capi diversi
  const cap = Math.max(2, Math.ceil(k / 2))
  const uses = new Map<string, number>()
  const count = (c: Cand) => c.o.forEach((x) => x.slot !== 'accessorio' && uses.set(x.id, (uses.get(x.id) ?? 0) + 1))
  count(cands[0])
  while (sel.length < k && rest.length) {
    let bi = -1, bv = -Infinity
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i]
      if (c.o.some((x) => x.slot !== 'accessorio' && !fixed.has(x.id) && (uses.get(x.id) ?? 0) >= cap)) continue
      const sim = Math.max(...sel.map((s) => outfitSimilarity(c.o, s.o, c.f?.id, s.f?.id)))
      if (sim >= 0.85) continue
      const v = lambda * norm(c.rank) - (1 - lambda) * sim
      if (v > bv) { bv = v; bi = i }
    }
    if (bi < 0) break
    const c = rest.splice(bi, 1)[0]
    count(c)
    sel.push(c)
  }
  return sel
}

function toProposal(c: Cand, ctx: Ctx, missing: Slot[], weather: WeatherSnapshot | null): Proposal {
  const picks = sortPicks(c.o.map((x) => ({ slot: x.slot, itemId: x.id })))
  return {
    picks,
    formula: c.f ? { id: c.f.id, label: c.f.label, faithful: faithful(c.f, c.s) } : null,
    score: c.s,
    rank: c.rank,
    reason: explain(c.o, c.f, c.s, ctx, weather, { locked: ctx.locked }),
    missing,
  }
}

// ————— Rivaluta un outfit (dopo una sostituzione a mano) —————
export function describe(input: EngineInput, today: string, picks: Pick[], formulaId?: string): Proposal {
  const ctx = buildCtx(input, today)
  const o = featsOfPicks(ctx, picks, [...input.items, ...(input.locked ?? [])], input.profiles)
  const f = formulaById(formulaId) ?? null
  const s = scoreOutfit(o, f, ctx)
  return toProposal({ o, f, s, rank: s.total, key: '' }, ctx, [], input.weather)
}

// ————— Sostituzioni ordinate: come cambia l'outfit intero con ogni alternativa —————
export interface Alternative {
  itemId: string | null
  total: number
  delta: number
  quality: number
  /** Cosa migliora (o peggiora) di più, in parole */
  note: string | null
}
const PART_TEXT: Record<string, [string, string]> = {
  colore: ['colori più armoniosi', 'colori meno armoniosi'],
  coerenza: ['stile più coerente', 'stile meno coerente'],
  silhouette: ['proporzioni migliori', 'proporzioni meno riuscite'],
  coppie: ['abbinamento più naturale', 'abbinamento più forzato'],
  formula: ['più fedele al look', 'meno fedele al look'],
  termico: ['più adatto alla temperatura', 'meno adatto alla temperatura'],
  livello: ['più in tono con l’occasione', 'meno in tono con l’occasione'],
  meteo: ['meglio con il meteo', 'peggio con il meteo'],
  texture: ['texture più interessanti', 'texture più piatte'],
  gerarchia: ['gerarchia più chiara', 'troppi protagonisti'],
}
export function alternatives(input: EngineInput, today: string, picks: Pick[], slot: Slot, formulaId?: string): Alternative[] {
  const ctx = buildCtx(input, today)
  const all = [...input.items, ...(input.locked ?? [])]
  const cur = featsOfPicks(ctx, picks, all, input.profiles)
  const others = cur.filter((x) => x.slot !== slot)
  const current = cur.find((x) => x.slot === slot)
  const f = formulaById(formulaId) ?? null
  const base = scoreOutfit(cur, f, ctx)
  const lockedIds = ctx.locked.map((l) => l.id).filter((id) => others.some((o) => o.id === id))
  const opts: (Feat | null)[] = (ctx.bySlot.get(slot) ?? []).filter((x) => x.id !== current?.id && SLOT_CATS[slot].includes(x.it.category))
  if (current && (!ctx.required.has(slot) || slot === 'accessorio')) opts.push(null)
  const out: Alternative[] = []
  for (const c of opts) {
    if (c && !others.every((o) => pairAllowed(o.it, c.it))) continue
    const o = c ? [...others, c] : others
    if (violations(o.map((x) => x.it), ctx.hc, { wardrobe: input.items, locked: lockedIds }).length) continue
    const s = scoreOutfit(o, f, ctx)
    const d = s.total - base.total
    let note: string | null = null
    let bk = '', bv = 0
    for (const [key, v] of Object.entries(s.parts)) {
      const dv = v - (base.parts as Record<string, number>)[key]
      if (PART_TEXT[key] && (d >= 0 ? dv > bv : dv < bv)) { bv = dv; bk = key }
    }
    if (bk && Math.abs(bv) >= 0.04) note = PART_TEXT[bk][d >= 0 ? 0 : 1]
    out.push({ itemId: c?.id ?? null, total: s.total, delta: d, quality: s.quality, note })
  }
  return out.sort((a, b) => b.total - a.total)
}

export type { Item }
