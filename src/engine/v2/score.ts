// ————— Motore 2.0: punteggio separato e leggibile —————
// Ogni parte è tra 0 e 1 ed è una MEDIA pesata: un outfit con più capi non vince solo perché ne ha di più.
//   Qualità   = colore, silhouette, coerenza, gerarchia, texture, formula, coppie
//   Contesto  = livello di cura, comfort termico, meteo, occasione, stagione
//   Preferenza= gusti imparati dai voti e "Il mio stile"
//   Rotazione = capi appena messi, outfit appena proposti, capi dimenticati (conta solo a parità di qualità)

import { pairKey } from '../../lib/outfit'
import type { Ctx } from './ctx'
import { warmthNeed } from './ctx'
import { STYLE_IDS, embCos, styleCos, type Feat, type Patch, type StyleVec } from './features'
import type { Formula } from './formulas'

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const gauss = (d: number, s: number) => Math.exp(-((d / s) ** 2))

export interface Breakdown {
  quality: number
  context: number
  preference: number
  rotation: number
  total: number
  parts: {
    colore: number
    silhouette: number
    coerenza: number
    gerarchia: number
    texture: number
    formula: number
    coppie: number
    livello: number
    termico: number
    meteo: number
    occasione: number
    stagione: number
  }
  /** Quanto ci fidiamo dei dati usati (0–1) */
  confidence: number
  harmony: Harmony
  /** Capo protagonista, se c'è */
  hero?: string
}

export interface Harmony {
  kind: string
  /** La strategia cromatica della formula è rispettata */
  strategyOk: boolean
  /** Colori forti che contano, già con il nome */
  accents: string[]
  /** Peso visivo totale dei colori forti (0–1) */
  chromaW: number
}

// ————— Peso visivo: quanto si vede ogni capo nella composizione —————
export function areas(o: Feat[], indoor: boolean): Map<string, number> {
  const has = (s: string) => o.some((f) => f.slot === s)
  const coat = has('capospalla'), knit = has('maglia')
  const w = new Map<string, number>()
  for (const f of o) {
    let a = 0
    switch (f.slot) {
      case 'capospalla': a = indoor ? 0.2 : 0.36; break
      case 'maglia': a = coat ? (indoor ? 0.26 : 0.12) : 0.34; break
      case 'top': a = knit ? 0.05 : coat ? (indoor ? 0.3 : 0.12) : 0.38; break
      case 'sotto': a = f.it.category === 'shorts' ? 0.24 : 0.32; break
      case 'scarpe': a = 0.08; break
      case 'accessorio': a = f.type === 'sciarpa' ? 0.06 : 0.025; break
    }
    w.set(f.id, a)
  }
  const sum = [...w.values()].reduce((x, y) => x + y, 0) || 1
  for (const [k, v] of w) w.set(k, v / sum)
  return w
}

const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}
/** Colore "forte": non neutro e abbastanza saturo da farsi notare */
const isAccent = (p: Patch) => !p.neutral && p.C >= 0.035
const WARM_NEUTRAL = new Set(['beige', 'cammello', 'marrone', 'oliva', 'panna'])
const COOL_NEUTRAL = new Set(['navy', 'grigio', 'antracite', 'denim'])
const LABEL_IT: Record<string, string> = {
  azzurro: 'azzurro', blu: 'blu', verde: 'verde', salvia: 'salvia', rosso: 'rosso', bordeaux: 'bordeaux', rosa: 'rosa',
  arancio: 'arancio', terracotta: 'terracotta', giallo: 'giallo', senape: 'senape', viola: 'viola', lilla: 'lilla', multicolore: 'fantasia',
}

// ————— Colore sull'intero outfit, pesato per superficie visibile —————
export function colorScore(o: Feat[], area: Map<string, number>, f: Formula | null, ctx: Ctx): { score: number; harmony: Harmony } {
  const patches: { p: Patch; w: number; slot: string }[] = []
  for (const it of o) {
    const a = area.get(it.id) ?? 0
    for (const p of it.palette) patches.push({ p, w: a * p.share, slot: it.slot })
  }
  const loud = (p: Patch) => 0.5 + 0.5 * clamp(p.C / 0.12)
  const acc = patches.filter((x) => isAccent(x.p))
  const chromaW = acc.reduce((s, x) => s + x.w * loud(x.p), 0)
  // Gruppi di tinte vicine (entro 35°)
  const clusters: { h: number; w: number; label: string }[] = []
  for (const x of [...acc].sort((a, b) => b.w - a.w)) {
    const c = clusters.find((k) => hueDist(k.h, x.p.h) < 35)
    if (c) c.w += x.w
    else clusters.push({ h: x.p.h, w: x.w, label: x.p.label })
  }
  const big = clusters.filter((c) => c.w >= 0.04)
  const major = patches.filter((x) => x.w >= 0.06)
  const Ls = major.map((x) => x.p.L)
  const Lrange = Ls.length ? Math.max(...Ls) - Math.min(...Ls) : 0
  const Lmean = patches.reduce((s, x) => s + x.p.L * x.w, 0) / (patches.reduce((s, x) => s + x.w, 0) || 1)
  const darkW = patches.filter((x) => x.p.label === 'nero' || x.p.label === 'antracite' || (x.p.L < 0.25 && x.p.C < 0.03)).reduce((s, x) => s + x.w, 0)
  const warmW = patches.filter((x) => WARM_NEUTRAL.has(x.p.label) || (isAccent(x.p) && x.p.h >= 20 && x.p.h <= 110 && x.p.C < 0.13)).reduce((s, x) => s + x.w, 0)
  const coolW = patches.filter((x) => COOL_NEUTRAL.has(x.p.label)).reduce((s, x) => s + x.w, 0)
  // Tono su tono: tutto vicino per tinta (o tutto neutro della stessa famiglia) con luminosità diverse
  const sameFamily = (() => {
    const chroma = major.filter((x) => x.p.C >= 0.03)
    if (chroma.length >= 2 && chroma.length === major.length) return chroma.every((x) => hueDist(x.p.h, chroma[0].p.h) < 40)
    if (!chroma.length && major.length >= 2) return warmW > 0.75 || coolW > 0.75 || darkW > 0.8
    return false
  })()

  let score: number, kind: string
  if (darkW >= 0.8) { score = 0.84; kind = 'total black' }
  else if (big.length === 0) {
    if (sameFamily) { score = 0.84; kind = 'tono su tono' }
    else if (warmW > 0.45 && coolW < 0.2) { score = 0.82; kind = 'neutri caldi' }
    else if (coolW > 0.45 && warmW < 0.2) { score = 0.8; kind = 'neutri freddi' }
    else { score = 0.78; kind = 'neutri' }
    if (Lrange < 0.12 && !sameFamily) score -= 0.08 // tutto della stessa luminosità: piatto
    if (Lrange > 0.55) { score += 0.03; kind += ', alto contrasto' }
  } else if (big.length === 1) {
    if (chromaW <= 0.35) { score = 0.88; kind = 'neutri con un accento' }
    else if (sameFamily) { score = 0.85; kind = 'tono su tono' }
    else { score = 0.8; kind = 'colore protagonista' }
  } else if (big.length === 2) {
    const d = hueDist(big[0].h, big[1].h)
    const small = Math.min(big[0].w, big[1].w)
    if (d < 45) { score = 0.82; kind = 'colori analoghi' }
    else if (d >= 150) { score = 0.72; kind = 'complementari' }
    else if (d >= 115) { score = 0.62; kind = 'complementari divisi' }
    else { score = small < 0.07 ? 0.6 : 0.42; kind = 'due colori in contrasto' }
  } else { score = 0.36; kind = 'molti colori' }

  // Ripetere un colore in alto e in basso (bookending) lega l'outfit
  const lab = (s: string) => new Set(o.filter((x) => x.slot === s).flatMap((x) => x.palette.filter((p) => p.share > 0.2).map((p) => p.label)))
  const up = new Set([...lab('capospalla'), ...lab('maglia'), ...lab('top')])
  const down = new Set([...lab('scarpe'), ...lab('accessorio')])
  if ([...down].some((l) => up.has(l) && l !== 'nero' && l !== 'bianco')) score += 0.03
  // Due fantasie insieme: difficili
  const patterned = o.filter((x) => x.pattern && x.pattern !== 'unita' && x.slot !== 'accessorio' && (area.get(x.id) ?? 0) > 0.06)
  if (patterned.length >= 2) score -= 0.15

  // Strategia della formula
  const strat = ctx.mood.black ? 'nero' : ctx.mood.tonal ? 'tono' : f?.palette ?? 'libero'
  let ok = true
  switch (strat) {
    case 'neutri': ok = chromaW <= 0.15; score += big.length === 0 ? 0.06 : chromaW > 0.3 ? -0.12 : 0; break
    case 'accento': ok = big.length === 1 && chromaW <= 0.35; score += ok ? 0.08 : big.length === 0 ? -0.02 : -0.04; break
    case 'tono': ok = sameFamily || kind === 'colori analoghi'; score += ok ? 0.1 : -0.06; break
    case 'nero': {
      ok = darkW >= 0.7
      score += 0.2 * darkW - 0.12
      // Chi chiede il total black lo vuole anche nei dettagli: anche la maglia che spunta sotto conta
      if (ctx.mood.black) score -= 0.05 * o.filter((x) => x.slot !== 'accessorio' && !['nero', 'antracite'].includes(x.palette[0]?.label ?? '')).length
      break
    }
    case 'scuri': ok = Lmean < 0.45 && chromaW <= 0.25; score += Lmean < 0.42 ? 0.06 : Lmean > 0.65 ? -0.08 : 0; score -= chromaW > 0.25 ? 0.06 : 0; break
    case 'chiari': ok = Lmean > 0.6; score += Lmean > 0.66 ? 0.07 : Lmean < 0.4 ? -0.08 : 0; break
    case 'terrosi': ok = warmW > 0.3; score += warmW > 0.4 ? 0.08 : warmW < 0.1 ? -0.05 : 0; break
    case 'contrasto': ok = big.length === 2; score += ok ? 0.16 : big.length === 1 && chromaW > 0.25 ? 0.05 : -0.08; break
  }
  // Mood "voglia di colore" / "sobrio"
  if (ctx.mood.color > 0) score += chromaW >= 0.12 ? 0.1 : -0.1
  if (ctx.mood.color < 0) score += chromaW > 0.15 ? -0.15 : 0.04
  const accents = [...new Set(big.map((c) => c.label))].map((l) => LABEL_IT[l] ?? l)
  return { score: clamp(score), harmony: { kind, strategyOk: ok, accents, chromaW } }
}

// ————— Silhouette e proporzioni —————
const CHUNKY = new Set(['scarponcini', 'stivali', 'stivaletti', 'running'])
const SLEEK = new Set(['stringate', 'mocassini', 'espadrillas', 'decollete'])
export function silhouetteScore(o: Feat[], f: Formula | null): { score: number; conf: number } {
  const bottom = o.find((x) => x.slot === 'sotto')
  const upper = o.find((x) => x.slot === 'maglia') ?? o.find((x) => x.slot === 'top')
  const shoes = o.find((x) => x.slot === 'scarpe')
  if (!bottom || !upper) return { score: 0.65, conf: 0 }
  const wide = bottom.leg === 'ampia', slim = bottom.leg === 'stretta'
  const big = upper.boxy, crop = upper.cropped
  const rule = f?.silhouette ?? 'libera'
  let s = 0.75
  if (rule === 'bilanciata' || rule === 'pulita') {
    if (wide && big) s = crop ? 0.72 : 0.45
    else if (wide || big) s = rule === 'pulita' && big ? 0.65 : 0.85
    else s = slim && rule === 'bilanciata' ? 0.75 : 0.82
  } else if (rule === 'rilassata') {
    if (wide && (big || crop)) s = 0.92
    else if (wide || big) s = 0.85
    else s = slim ? 0.6 : 0.72
  }
  if (shoes) {
    if (wide && CHUNKY.has(shoes.type ?? '')) s += 0.04
    if (wide && SLEEK.has(shoes.type ?? '') && rule === 'rilassata') s -= 0.06
  }
  const conf = Math.max(bottom.shapeConf, upper.shapeConf)
  return { score: clamp(0.7 + (s - 0.7) * clamp(conf + 0.25)), conf }
}

// ————— Coerenza di stile e formalità —————
function visibleCore(o: Feat[]): Feat[] {
  const knit = o.some((x) => x.slot === 'maglia')
  return o.filter((x) => x.slot !== 'accessorio' && !(x.slot === 'top' && knit))
}
export function coherenceScore(o: Feat[], f: Formula | null): number {
  const core = visibleCore(o)
  if (core.length < 2) return 0.7
  const fs = core.map((x) => x.form)
  const spread = Math.max(...fs) - Math.min(...fs)
  let fc = 1 - clamp((spread - 1) / 2.5)
  if (f?.highLow) fc = spread >= 1.5 && spread <= 3 ? 1 : spread < 1 ? 0.6 : fc
  let sc = 0, n = 0
  for (let i = 0; i < core.length; i++)
    for (let j = i + 1; j < core.length; j++) {
      sc += styleCos(core[i].styles, core[j].styles)
      n++
    }
  sc = n ? sc / n : 0.6
  // Capi tecnici da sport fuori da un look sportivo stonano
  const sporty = core.filter((x) => x.sport >= 0.6 && x.slot !== 'scarpe').length
  const sportPen = f?.sport ? 0 : sporty * 0.18
  return clamp(0.6 * fc + 0.4 * (0.3 + 0.7 * sc) - sportPen)
}

// ————— Gerarchia: un protagonista, il resto lo serve —————
export function hierarchyScore(o: Feat[], area: Map<string, number>, f: Formula | null): { score: number; hero?: Feat } {
  const heroes = o.filter((x) => x.slot !== 'accessorio' && x.presence >= 0.55 && (area.get(x.id) ?? 0) >= 0.05).sort((a, b) => b.presence - a.presence)
  const n = heroes.length
  let s: number
  if (f?.statement) s = n === 1 ? 1 : n === 0 ? 0.45 : 0.35
  else if (f && (f.styles.minimal ?? 0) >= 0.8) s = n === 0 ? 0.9 : n === 1 ? 0.85 : n === 2 ? 0.45 : 0.25
  else s = n === 0 ? 0.8 : n === 1 ? 0.95 : n === 2 ? 0.55 : 0.3
  return { score: s, hero: n >= 1 ? heroes[0] : undefined }
}

// ————— Texture: superfici diverse rendono vivo un outfit neutro —————
export function textureScore(o: Feat[], f: Formula | null, chromaW: number): number {
  const core = visibleCore(o)
  const surf = new Set(core.map((x) => x.surface ?? 'liscia'))
  let s = surf.size >= 3 ? 0.9 : surf.size === 2 ? 0.8 : 0.6
  if (surf.size >= 2 && chromaW < 0.1) s += 0.05 // nei look neutri la texture fa il lavoro del colore
  const denim = core.filter((x) => x.surface === 'denim')
  if (denim.length >= 2) {
    const washes = new Set(denim.map((x) => x.denimWash ?? x.it.colorPrimary))
    if (f?.denim) s = washes.size >= 2 ? 0.85 : 0.6
    else s = washes.size >= 2 ? 0.55 : 0.35
  }
  const fleece = core.filter((x) => x.surface === 'felpata').length
  if (fleece >= 2 && !f?.sport) s -= 0.15
  return clamp(s)
}

// ————— Adesione alla formula —————
export function roleFit(x: Feat, f: Formula): number {
  if (f.avoid?.includes(x.type ?? '')) return 0
  const pref = f.roles[x.slot]
  if (pref?.includes(x.type ?? '')) return 1
  return 0.45 + 0.4 * styleCos(x.styles, f.styles)
}
export function formulaScore(o: Feat[], f: Formula | null): number {
  if (!f) return 0.6
  const core = o.filter((x) => x.slot !== 'accessorio')
  const roles = core.reduce((s, x) => s + roleFit(x, f), 0) / (core.length || 1)
  const mean = {} as StyleVec
  for (const k of STYLE_IDS) mean[k] = core.reduce((s, x) => s + x.styles[k], 0) / (core.length || 1)
  const style = Object.keys(f.styles).length ? styleCos(mean, f.styles) : 0.7
  const vis = visibleCore(o)
  const mf = vis.reduce((s, x) => s + x.form, 0) / (vis.length || 1)
  const band = mf < f.form[0] ? gauss(f.form[0] - mf, 0.7) : mf > f.form[1] ? gauss(mf - f.form[1], 0.7) : 1
  let s = 0.4 * roles + 0.3 * style + 0.3 * band
  if (f.thirdPiece && !o.some((x) => x.slot === 'capospalla' || x.slot === 'maglia')) s -= 0.1
  if (f.sport && !core.some((x) => x.sport >= 0.5)) s -= 0.15
  return clamp(s)
}

// ————— Coppie di capi: il buon senso dello stylist (non dipende dalla formula) —————
const BROWN = new Set(['marrone', 'cammello', 'beige'])
const LOOP_LESS = new Set(['tuta', 'leggings', 'shorts-sport', 'costume'])
export function pairCompat(a: Feat, b: Feat): number {
  const [x, y] = a.slot < b.slot ? [a, b] : [b, a] // ordine stabile per slot
  const t = (f: Feat) => f.type ?? ''
  const pair = (s1: string, s2: string) => (x.slot === s1 && y.slot === s2 ? [x, y] : y.slot === s1 && x.slot === s2 ? [y, x] : null)
  let s = 0.8
  // Scarpe e parte sotto
  const sb = pair('scarpe', 'sotto')
  if (sb) {
    const [sh, bo] = sb
    if (t(bo) === 'sartoriale') s = ['running', 'infradito', 'scarponcini'].includes(t(sh)) ? 0.15 : t(sh) === 'sneakers' ? 0.62 : SLEEK.has(t(sh)) || t(sh) === 'stivaletti' ? 1 : 0.6
    else if (t(bo) === 'tuta' || t(bo) === 'leggings') s = ['mocassini', 'stringate', 'stivaletti', 'stivali'].includes(t(sh)) ? 0.2 : ['running', 'sneakers'].includes(t(sh)) ? 1 : 0.6
    else if (bo.it.category === 'shorts') s = ['stivaletti', 'stivali', 'stringate', 'scarponcini'].includes(t(sh)) ? 0.15 : t(sh) === 'mocassini' ? 0.7 : 1
    else if (t(bo) === 'jeans') s = t(sh) === 'stringate' ? 0.6 : t(sh) === 'infradito' ? 0.5 : 0.9
    else if (t(bo) === 'chino') s = t(sh) === 'running' ? 0.5 : 0.9
    else if (t(bo) === 'cargo') s = SLEEK.has(t(sh)) ? 0.45 : 0.9
  }
  // Capospalla e strati sotto
  const cm = pair('capospalla', 'maglia') ?? pair('capospalla', 'top')
  if (cm) {
    const [co, inn] = cm
    if (t(co) === 'blazer') s = t(inn) === 'felpa-cappuccio' ? 0.45 : t(inn) === 'top-sport' ? 0.1 : ['t-shirt', 'maglia-ml', 'dolcevita', 'camicia', 'polo', 'maglioncino', 'polo-maglia'].includes(t(inn)) ? 1 : 0.75
    else if (t(co) === 'cappotto') s = t(inn) === 'felpa-cappuccio' ? 0.62 : t(inn) === 'top-sport' ? 0.2 : 0.9
    else if (t(co) === 'impermeabile' || t(co) === 'piumino') s = inn.form >= 4 ? 0.55 : 0.85
    else s = Math.abs(co.form - inn.form) > 2.5 ? 0.55 : 0.85
  }
  const cb = pair('capospalla', 'sotto')
  if (cb) {
    const [co, bo] = cb
    if (t(co) === 'blazer') s = ['tuta', 'leggings', 'shorts-sport'].includes(t(bo)) ? 0.2 : t(bo) === 'cargo' ? 0.55 : 0.9
    else if (['piumino', 'parka'].includes(t(co)) && t(bo) === 'sartoriale') s = 0.55
    else if (t(co) === 'cappotto' && bo.it.category === 'shorts') s = 0.2
    else s = Math.abs(co.form - bo.form) > 2.5 ? 0.55 : 0.85
  }
  // Maglia sopra la maglia: cosa va sotto cosa
  const mt = pair('maglia', 'top')
  if (mt) {
    const [kn, tp] = mt
    if (t(tp) === 'camicia' || t(tp) === 'camicia-jeans' || t(tp) === 'camicia-flanella') s = ['maglioncino', 'cardigan', 'gilet-maglia', 'maglione'].includes(t(kn)) ? 1 : t(kn) === 'felpa' ? 0.8 : t(kn) === 'felpa-cappuccio' ? 0.6 : t(kn) === 'polo-maglia' ? 0.4 : 0.75
    else if (t(tp) === 'polo') s = t(kn) === 'polo-maglia' ? 0.35 : 0.7
    else if (t(tp) === 'top-sport') s = kn.sport >= 0.5 ? 0.9 : 0.4
    else s = 0.9
  }
  // Parte alta e sotto (quando si vedono insieme)
  const tb = pair('sotto', 'top') ?? pair('maglia', 'sotto')
  if (tb) {
    const [p, q] = tb
    const up = p.slot === 'sotto' ? q : p, bo = p.slot === 'sotto' ? p : q
    if (t(up) === 'top-sport' && ['sartoriale', 'chino'].includes(t(bo))) s = 0.1
    else if (['camicia', 'dolcevita'].includes(t(up)) && ['tuta', 'leggings', 'shorts-sport'].includes(t(bo))) s = 0.3
    else s = Math.abs(up.form - bo.form) > 2.5 ? 0.5 : 0.85
  }
  // Accessori
  const acc = x.slot === 'accessorio' ? x : y.slot === 'accessorio' ? y : null
  if (acc) {
    const other = acc === x ? y : x
    s = 0.8
    if (t(acc) === 'cintura') {
      if (other.slot === 'sotto' && LOOP_LESS.has(t(other))) s = 0.1
      if (other.slot === 'scarpe' && other.sport < 0.5) s = BROWN.has(acc.it.colorPrimary) === BROWN.has(other.it.colorPrimary) ? 1 : 0.3
    }
    if (t(acc) === 'cravatta') s = other.slot === 'top' ? (t(other) === 'camicia' ? 1 : 0.05) : 0.8
    if (t(acc) === 'cappellino' && (other.form >= 4 || t(other) === 'blazer')) s = 0.3
    if (t(acc) === 'zaino' && other.form >= 4.2) s = 0.45
  }
  // Denim su denim e capi gemelli
  if (x.surface === 'denim' && y.surface === 'denim' && x.slot !== 'scarpe' && y.slot !== 'scarpe') s = Math.min(s, 0.6)
  return s
}

// ————— Contesto: livello di cura, comfort termico, meteo, occasione, stagione —————
export function levelFit(x: Feat, ctx: Ctx): number {
  const r = ctx.range.get(x.slot)
  if (!r) return 0.8
  const target = r[0] + ctx.level * (r[1] - r[0])
  return gauss(x.form - target, 1.1)
}
export function contextScore(o: Feat[], ctx: Ctx) {
  const vis = visibleCore(o)
  const knit = o.some((x) => x.slot === 'maglia')
  const core = o.filter((x) => x.slot !== 'accessorio')
  const lw = core.reduce((s, x) => s + levelFit(x, ctx) * (x.slot === 'top' && knit ? 0.3 : 1), 0)
  const ln = core.reduce((s, x) => s + (x.slot === 'top' && knit ? 0.3 : 1), 0)
  const livello = ln ? lw / ln : 0.7
  // Comfort termico della parte alta
  const upper = o.filter((x) => x.slot === 'top' || x.slot === 'maglia' || x.slot === 'capospalla')
  const W = upper.reduce((s, x) => s + x.warmth, 0) + (o.some((x) => x.type === 'sciarpa') ? 0.1 : 0)
  const need = warmthNeed(ctx.feel)
  const over = ctx.feel >= 24 ? 0.25 : ctx.layered && o.some((x) => x.slot === 'capospalla' || x.slot === 'maglia') ? 0.8 : 0.6
  const d = W - need
  let termico = d < 0 ? gauss(d, 0.35) : gauss(d, over)
  if (ctx.indoor) {
    const inner = upper.filter((x) => x.slot !== 'capospalla').reduce((s, x) => s + x.warmth, 0)
    const di = inner - warmthNeed(Math.max(ctx.feel, 19))
    termico = 0.5 * termico + 0.5 * (di < 0 ? gauss(di, 0.35) : gauss(di, 0.5))
  }
  const bottom = o.find((x) => x.slot === 'sotto')
  if (bottom && ctx.feel >= 25 && bottom.it.category === 'pantaloni' && !/lino/.test(bottom.it.material.toLowerCase())) termico -= ctx.hc.shortsOk ? 0.2 : 0.08
  // Pioggia e vento
  let meteo = 1
  const coat = o.find((x) => x.slot === 'capospalla')
  const shoes = o.find((x) => x.slot === 'scarpe')
  if (ctx.rain && !ctx.indoor) {
    meteo = coat ? (coat.rainOk ? 1 : 0.65) : 0.25
    if (shoes?.rainBad) meteo -= 0.35
    if (o.some((x) => x.it.material.toLowerCase().includes('camoscio'))) meteo -= 0.2
  }
  if (ctx.wind && !ctx.indoor && !coat && ctx.feel < 20) meteo -= 0.25
  // Occasione: comodità e praticità
  const occ = ctx.occasion
  const softFrac = vis.filter((x) => x.soft).length / (vis.length || 1)
  let occasione = 1 - occ.comfort * 0.45 * (1 - softFrac)
  if (ctx.mood.comfort) occasione -= 0.3 * (1 - softFrac)
  if (occ.practical >= 0.8 && shoes && ['stringate', 'decollete'].includes(shoes.type ?? '')) occasione -= 0.3
  if (occ.sport && !core.some((x) => x.sport >= 0.5)) occasione -= 0.4
  // Stagione
  const seasonal = core.filter((x) => x.it.seasons.length > 0)
  const stagione = seasonal.length ? seasonal.filter((x) => x.it.seasons.some((s) => ctx.seasons.includes(s))).length / seasonal.length : 1
  const parts = { livello, termico: clamp(termico), meteo: clamp(meteo), occasione: clamp(occasione), stagione }
  const score = 0.35 * parts.livello + 0.3 * parts.termico + 0.15 * parts.meteo + 0.1 * parts.occasione + 0.1 * parts.stagione
  return { score, parts }
}

// ————— Preferenze: gusti imparati e "Il mio stile" —————
const PREF_STYLE: Record<string, Partial<StyleVec>> = {
  classico: { classico: 1, sartoriale: 0.5 },
  minimal: { minimal: 1 },
  casual: { streetwear: 0.5, workwear: 0.4, minimal: 0.3 },
  sportivo: { sportivo: 1, streetwear: 0.4 },
}
export function preferenceScore(o: Feat[], ctx: Ctx, chromaW: number): number {
  const t = ctx.taste
  const core = o.filter((x) => x.slot !== 'accessorio')
  let item = 0
  for (const x of o) item += Math.tanh((t.item.get(x.id) ?? 0) / 2)
  item /= o.length || 1
  let pair = 0, np = 0
  for (let i = 0; i < o.length; i++)
    for (let j = i + 1; j < o.length; j++) {
      pair += Math.tanh((t.pair.get(pairKey(o[i].id, o[j].id)) ?? 0) / 1.5)
      np++
    }
  pair = np ? pair / np : 0
  let s = 0.5 + 0.25 * item + 0.2 * pair
  const ids = new Set(core.map((x) => x.id))
  if (t.disliked.some((d) => [...ids].filter((id) => d.has(id)).length >= 3)) s -= 0.3
  const { favColors, avoidColors, style } = ctx.prefs
  if (core.some((x) => favColors.includes(x.it.colorPrimary))) s += 0.08
  for (const x of o) {
    if (avoidColors.includes(x.it.colorPrimary)) s -= 0.25
    else if (x.it.colorSecondary && avoidColors.includes(x.it.colorSecondary)) s -= 0.1
  }
  if (style && PREF_STYLE[style]) {
    const mean = {} as StyleVec
    for (const k of STYLE_IDS) mean[k] = core.reduce((a, x) => a + x.styles[k], 0) / (core.length || 1)
    s += 0.15 * (styleCos(mean, PREF_STYLE[style]) - 0.5)
  }
  if (style === 'audace') s += chromaW > 0.15 ? 0.06 : -0.03
  return clamp(s)
}

// ————— Rotazione: varietà vera, ma mai a scapito della qualità —————
export function rotationScore(o: Feat[], ctx: Ctx): number {
  const core = o.filter((x) => x.slot !== 'accessorio')
  const now = Date.parse(ctx.today)
  let pen = 0, bonus = 0
  for (const x of core) {
    const lw = x.it.lastWorn
    if (lw) {
      const days = (now - Date.parse(lw)) / 86400000
      if (days < 1) pen += 0.6
      else if (days < 3) pen += 0.3
      else if (days > 21) bonus += 0.5
    } else if (x.it.wearCount === 0) bonus += 0.4
    pen += clamp((x.it.wearCount - ctx.avgWear) * 0.02, -0.1, 0.2)
  }
  pen /= core.length || 1
  bonus /= core.length || 1
  const ids = core.map((x) => x.id)
  if (ctx.taste.worn14.some((w) => ids.filter((id) => w.has(id)).length >= 3)) pen += 0.5
  // Outfit appena proposti (il più recente pesa di più)
  ctx.recent.slice(0, 8).forEach((r, i) => {
    const w = Math.pow(0.7, i)
    const shared = ids.filter((id) => r.includes(id)).length
    pen += w * (shared >= ids.length ? 1 : (shared / (ids.length || 1)) * 0.45)
  })
  return clamp(bonus - pen, -1.5, 1)
}

// ————— Tutto insieme —————
export const Q_WEIGHTS = { colore: 0.26, coerenza: 0.18, formula: 0.14, coppie: 0.14, silhouette: 0.1, gerarchia: 0.1, texture: 0.08 }

export interface ScoreOpts {
  /** Per gli esperimenti (ablation): azzera una parte della qualità */
  drop?: keyof typeof Q_WEIGHTS
}

export function scoreOutfit(o: Feat[], f: Formula | null, ctx: Ctx, opts: ScoreOpts = {}): Breakdown {
  const area = areas(o, ctx.indoor)
  const col = colorScore(o, area, f, ctx)
  const sil = silhouetteScore(o, f)
  const coerenza = coherenceScore(o, f)
  const hier = hierarchyScore(o, area, f)
  const texture = textureScore(o, f, col.harmony.chromaW)
  const formula = formulaScore(o, f)
  let coppie = 0, np = 0
  for (let i = 0; i < o.length; i++)
    for (let j = i + 1; j < o.length; j++) {
      // Coppie pesate da quanto si vedono insieme: l'accessorio conta meno
      const w = o[i].slot === 'accessorio' || o[j].slot === 'accessorio' ? 0.4 : 1
      coppie += pairCompat(o[i], o[j]) * w
      np += w
    }
  coppie = np ? coppie / np : 0.8
  const q = { colore: col.score, coerenza, formula, coppie, silhouette: sil.score, gerarchia: hier.score, texture }
  let qs = 0, qw = 0
  for (const [k, w] of Object.entries(Q_WEIGHTS) as [keyof typeof Q_WEIGHTS, number][]) {
    if (opts.drop === k) continue
    qs += q[k] * w
    qw += w
  }
  const quality = qs / qw
  const cx = contextScore(o, ctx)
  const preference = preferenceScore(o, ctx, col.harmony.chromaW)
  const rotation = rotationScore(o, ctx)
  // Il peso dei gusti cresce con i voti raccolti (pochi voti = quasi solo regole)
  const wP = clamp(0.04 + 0.004 * ctx.votes, 0.04, 0.2)
  const total = (0.6 - wP / 2) * quality + (0.4 - wP / 2) * cx.score + wP * preference + 0.06 * rotation
  const core = o.filter((x) => x.slot !== 'accessorio')
  return {
    quality, context: cx.score, preference, rotation, total,
    parts: { ...q, ...cx.parts },
    confidence: core.reduce((s, x) => s + x.conf, 0) / (core.length || 1),
    harmony: col.harmony,
    hero: hier.hero?.id,
  }
}

/** Somiglianza tra due outfit (0–1): capi in comune pesati dalla somiglianza visiva, palette e formula */
export function outfitSimilarity(a: Feat[], b: Feat[], fa?: string, fb?: string): number {
  const ca = a.filter((x) => x.slot !== 'accessorio'), cb = b.filter((x) => x.slot !== 'accessorio')
  let same = 0
  for (const x of ca) {
    const y = cb.find((z) => z.slot === x.slot)
    if (!y) continue
    if (y.id === x.id) same += 1
    else {
      const e = embCos(x.emb, y.emb)
      if (e != null ? e >= 0.92 : x.type === y.type && x.it.colorPrimary === y.it.colorPrimary) same += 0.6
    }
  }
  const items = same / Math.max(ca.length, cb.length, 1)
  const pal = (o: Feat[]) => new Set(o.map((x) => x.it.colorPrimary))
  const pa = pal(ca), pb = pal(cb)
  const inter = [...pa].filter((c) => pb.has(c)).length
  const palSim = inter / (pa.size + pb.size - inter || 1)
  return 0.7 * items + 0.15 * palSim + 0.15 * (fa && fa === fb ? 1 : 0)
}
