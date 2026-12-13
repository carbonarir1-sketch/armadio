// ————— Vincoli obbligatori —————
// Livello 1 delle regole: un outfit che li viola non viene MAI proposto.
// Le preferenze di contesto (livello 2) e le regole di stile flessibili (livello 3) stanno nel punteggio.

import type { Item } from '../db/db'
import { hasTag } from '../lib/garments'

export interface HardContext {
  /** Temperatura percepita di riferimento per la fascia oraria */
  feel: number
  /** Pioggia probabile o significativa */
  rain: boolean
  /** Shorts ammessi dall'occasione */
  shortsOk: boolean
  /** Starò soprattutto al chiuso */
  indoor: boolean
}

/** Sotto questa temperatura percepita gli shorts sono esclusi */
export const SHORTS_MIN_FEEL = 19
/** Sotto questa temperatura i capi estivi leggeri (canotte, sandali, infradito…) sono esclusi */
export const LIGHT_MIN_FEEL = 16

/** Un capo può entrare nell'outfit di oggi? */
export function itemAllowed(it: Item, hc: HardContext): boolean {
  if (it.category === 'shorts' && (!hc.shortsOk || hc.feel < SHORTS_MIN_FEEL)) return false
  if (hasTag(it, 'leggero') && hc.feel < LIGHT_MIN_FEEL && !(hc.indoor && it.category === 'top')) return false
  return true
}

/** Due capi possono stare nello stesso outfit? (compatibilità fisica degli strati) */
export function pairAllowed(a: Item, b: Item): boolean {
  const collarUnderTurtleneck = (knit: Item, top: Item) => knit.category === 'maglia' && hasTag(knit, 'collo-alto') && top.category === 'top' && hasTag(top, 'colletto')
  return !collarUnderTurtleneck(a, b) && !collarUnderTurtleneck(b, a)
}

/** Elenco delle violazioni (vuoto = outfit ammesso). Serve al motore e ai test. */
export function violations(items: Item[], hc: HardContext, opts: { wardrobe?: Item[]; locked?: string[] } = {}): string[] {
  const v: string[] = []
  const ids = items.map((i) => i.id)
  if (new Set(ids).size !== ids.length) v.push('capo duplicato')
  for (const it of items) if (!itemAllowed(it, hc)) v.push(`${it.name || it.category}: non adatto a oggi`)
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (!pairAllowed(items[i], items[j])) v.push('colletto sotto il dolcevita')
  const owns = (cat: string) => (opts.wardrobe ?? []).some((i) => i.category === cat)
  const has = (cat: string) => items.some((i) => i.category === cat)
  if (has('maglia') && !has('top') && owns('top')) v.push('maglieria senza maglia sotto')
  if (hc.rain && !hc.indoor && owns('giacca') && !has('giacca')) v.push('pioggia senza capospalla')
  for (const id of opts.locked ?? []) if (!ids.includes(id)) v.push('capo bloccato perso')
  return v
}
