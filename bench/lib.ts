// ————— Atelier Benchmark: strumenti comuni —————
// Armadi sintetici riproducibili, scenari, controlli dei vincoli e metriche.
// Nessun dato reale dell'utente vive qui: l'armadio vero si carica da un backup locale (bench/private/).

import type { Item, WeatherSnapshot } from '../src/db/db'
import { colorById } from '../src/lib/constants'
import { typeById, hasTag } from '../src/lib/garments'

// ——— Casualità riproducibile ———
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Esegue fn con Math.random sostituito da un generatore con seme */
export function withSeed<T>(seed: number, fn: () => T): T {
  const orig = Math.random
  Math.random = mulberry32(seed)
  try {
    return fn()
  } finally {
    Math.random = orig
  }
}

// ——— Armadio maschile sintetico ———
// Pesi = quanto è comune quel tipo in un armadio maschile reale (stima ragionevole, non un dato).
const TYPE_WEIGHTS: Record<string, [string, number][]> = {
  top: [['t-shirt', 5], ['camicia', 2.5], ['polo', 1.5], ['maglia-ml', 1.5], ['camicia-jeans', 0.6], ['camicia-lino', 0.6], ['camicia-flanella', 0.6], ['canotta', 0.4], ['top-sport', 0.6]],
  maglia: [['maglioncino', 2], ['maglione', 1.5], ['felpa', 2], ['felpa-cappuccio', 1.5], ['dolcevita', 0.8], ['cardigan', 0.6], ['pile', 0.4], ['gilet-maglia', 0.3]],
  giacca: [['giubbotto', 1], ['giacca-jeans', 0.7], ['bomber', 0.8], ['blazer', 0.8], ['cappotto', 0.8], ['piumino', 0.9], ['trench', 0.4], ['giubbotto-pelle', 0.5], ['parka', 0.4], ['impermeabile', 0.4]],
  pantaloni: [['jeans', 4], ['chino', 2], ['sartoriale', 1], ['tuta', 1.2], ['cargo', 0.8], ['velluto', 0.4], ['pantalone-lino', 0.4]],
  shorts: [['shorts', 1], ['bermuda', 1], ['shorts-sport', 0.8], ['costume', 0.3]],
  scarpe: [['sneakers', 4], ['running', 1.2], ['mocassini', 1], ['stivaletti', 1], ['stringate', 0.6], ['scarponcini', 0.5], ['sandali', 0.4], ['espadrillas', 0.3]],
  accessori: [['cintura', 2], ['orologio', 1.5], ['sciarpa', 1], ['cappellino', 1], ['berretto', 0.7], ['occhiali', 1], ['zaino', 0.6]],
}
const CATEGORY_SHARE: Record<string, number> = { top: 0.26, maglia: 0.17, giacca: 0.1, pantaloni: 0.17, shorts: 0.05, scarpe: 0.13, accessori: 0.12 }
const COLOR_WEIGHTS: [string, number][] = [
  ['nero', 5], ['bianco', 4.5], ['navy', 4], ['grigio', 3.5], ['denim', 1.5], ['beige', 2], ['antracite', 1.5], ['marrone', 1.5],
  ['cammello', 1], ['oliva', 1.2], ['panna', 1], ['azzurro', 1.2], ['verde', 0.8], ['bordeaux', 0.8], ['blu', 0.8], ['salvia', 0.4],
  ['rosso', 0.4], ['senape', 0.3], ['terracotta', 0.3], ['multicolore', 0.4],
]
function weighted<T>(rnd: () => number, list: [T, number][]): T {
  const tot = list.reduce((a, [, w]) => a + w, 0)
  let r = rnd() * tot
  for (const [v, w] of list) if ((r -= w) <= 0) return v
  return list[list.length - 1][0]
}

export function syntheticWardrobe(size: number, seed: number): Item[] {
  const rnd = mulberry32(seed)
  const out: Item[] = []
  let n = 0
  for (const [cat, share] of Object.entries(CATEGORY_SHARE)) {
    const count = Math.max(1, Math.round(size * share))
    for (let i = 0; i < count; i++) {
      const t = typeById(weighted(rnd, TYPE_WEIGHTS[cat]))!
      // I jeans sono quasi sempre denim, le scarpe da running spesso colorate…
      let color = t.id === 'jeans' ? weighted(rnd, [['denim', 6], ['nero', 2], ['grigio', 1]]) : weighted(rnd, COLOR_WEIGHTS)
      if (t.id === 'camicia-jeans' || t.id === 'giacca-jeans') color = 'denim'
      out.push({
        id: `${cat}-${n++}`,
        createdAt: 0,
        updatedAt: 0,
        image: new Blob(),
        thumb: new Blob(),
        cutout: true,
        name: `${t.label} ${colorById(color)?.label.toLowerCase()}`,
        type: t.id,
        category: t.category,
        colorPrimary: color,
        seasons: t.seasons ?? [],
        formality: t.formality,
        material: t.material ?? '',
        notes: '',
        status: 'pulito',
        wearCount: Math.floor(rnd() * 12),
        lastWorn: rnd() < 0.3 ? '2026-12-0' + (1 + Math.floor(rnd() * 9)) : undefined,
      })
    }
  }
  return out
}

// ——— Scenari ———
export interface Scenario {
  id: string
  label: string
  weather: WeatherSnapshot
  look: 'casual' | 'smart' | 'elegante' | 'sportivo'
}
const W = (tMin: number, tMax: number, precipProb = 0, wind = 8, code = 1): WeatherSnapshot => ({ tMin, tMax, precipProb, precipSum: precipProb >= 50 ? 4 : 0, wind, code })
export const WEATHERS: Record<string, [string, WeatherSnapshot]> = {
  gelo: ['Freddo secco (0°–7°)', W(0, 7)],
  pioggia: ['Freddo e pioggia (4°–9°, 80%)', W(4, 9, 80, 18, 61)],
  mite: ['Mite (12°–19°)', W(12, 19)],
  escursione: ['Escursione forte (6°–20°)', W(6, 20)],
  caldo: ['Caldo (22°–31°)', W(22, 31, 0, 6, 0)],
}
export const SCENARIOS: Scenario[] = Object.entries(WEATHERS).flatMap(([wid, [wl, w]]) =>
  (['casual', 'smart', 'elegante', 'sportivo'] as const).map((look) => ({ id: `${wid}-${look}`, label: `${wl} · ${look}`, weather: w, look })),
)

// ——— Vincoli obbligatori: un outfit che li viola non deve MAI uscire ———
const feelOf = (w: WeatherSnapshot) => (w.tMin + w.tMax) / 2 - (w.wind >= 30 ? 2 : 0)
export function hardViolations(items: Item[], wardrobe: Item[], w: WeatherSnapshot, locked: string[] = []): string[] {
  const v: string[] = []
  const ids = items.map((i) => i.id)
  const feel = feelOf(w)
  const has = (cat: string) => items.some((i) => i.category === cat)
  const owns = (cat: string) => wardrobe.some((i) => i.category === cat && i.status === 'pulito' && !i.draft)
  if (new Set(ids).size !== ids.length) v.push('capo duplicato')
  if (items.some((i) => i.status !== 'pulito' && !locked.includes(i.id))) v.push('capo non pulito')
  for (const c of ['top', 'scarpe']) if (owns(c) && !has(c)) v.push(`manca ${c}`)
  if ((owns('pantaloni') || owns('shorts')) && !has('pantaloni') && !has('shorts')) v.push('manca la parte sotto')
  const perSlot = (cats: string[]) => items.filter((i) => cats.includes(i.category)).length
  if (perSlot(['top']) > 1 || perSlot(['maglia']) > 1 || perSlot(['giacca']) > 1 || perSlot(['pantaloni', 'shorts']) > 1 || perSlot(['scarpe']) > 1) v.push('due capi nello stesso ruolo')
  const knit = items.find((i) => i.category === 'maglia')
  const top = items.find((i) => i.category === 'top')
  if (knit && !top && owns('top')) v.push('maglieria senza maglia sotto')
  if (knit && top && hasTag(knit, 'collo-alto') && hasTag(top, 'colletto')) v.push('colletto sotto il dolcevita')
  if (items.some((i) => i.category === 'shorts') && feel < 19) v.push('shorts col freddo')
  if (items.some((i) => hasTag(i, 'leggero')) && feel < 16) v.push('capo estivo col freddo')
  if (w.precipProb >= 50 && owns('giacca') && !has('giacca')) v.push('pioggia senza capospalla')
  if (feel < 10 && !has('giacca') && !has('maglia') && (owns('giacca') || owns('maglia'))) v.push('freddo senza strati')
  for (const id of locked) if (!ids.includes(id)) v.push('capo bloccato perso')
  return v
}

// ——— Segnali di stile delle VECCHIE regole (indicativi, non sono "bellezza") ———
export function oldStyleFlags(items: Item[]): string[] {
  const f: string[] = []
  const strong = new Set(items.flatMap((i) => [i.colorPrimary, i.colorSecondary].filter((c): c is string => !!c && !colorById(c)?.neutral)))
  if (strong.size > 2) f.push('più di 2 colori forti')
  if (items.filter((i) => i.colorPrimary === 'multicolore').length > 1) f.push('due fantasie')
  const core = items.filter((i) => i.category !== 'accessori' && !(i.category === 'top' && items.some((k) => k.category === 'maglia')))
  const fo = core.map((i) => i.formality)
  if (fo.length && Math.max(...fo) - Math.min(...fo) >= 3) f.push('formalità molto incoerente')
  return f
}

// ——— Metriche ———
export const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a), B = new Set(b)
  const inter = [...A].filter((x) => B.has(x)).length
  return inter / (A.size + B.size - inter || 1)
}
export const coreIds = (items: Item[]) => items.filter((i) => i.category !== 'accessori').map((i) => i.id)
export const meanFormality = (items: Item[]) => {
  const c = items.filter((i) => i.category !== 'accessori')
  return c.reduce((a, i) => a + i.formality, 0) / (c.length || 1)
}
