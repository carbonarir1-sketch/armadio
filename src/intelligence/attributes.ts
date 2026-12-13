// ————— Attributi di un capo dall'impronta FashionCLIP —————
// Confronta l'impronta dell'immagine con le impronte testuali di ogni classe.
// La sicurezza NON è la softmax: è il MARGINE tra la prima e la seconda classe, con soglie misurate
// su dati etichettati (attribute-thresholds.json). Sotto la soglia minima l'attributo resta sconosciuto.

import type { AttributeValue, Confidence } from '../db/db'
import type { Category } from '../lib/constants'
import { ATTRIBUTES } from './attribute-defs'
import data from './attribute-embeddings.json'
import thresholds from './attribute-thresholds.json'

type Table = Record<string, Record<string, Record<string, Float32Array>>>
let table: Table | null = null

function decode(b64: string, scale: number): Float32Array {
  const bin = atob(b64)
  const out = new Float32Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    const v = bin.charCodeAt(i)
    out[i] = (v > 127 ? v - 256 : v) / scale
  }
  return out
}
function getTable(): Table {
  if (table) return table
  table = {}
  const src = data.attrs as Record<string, Record<string, Record<string, string>>>
  for (const [a, cats] of Object.entries(src)) {
    table[a] = {}
    for (const [c, classes] of Object.entries(cats)) {
      table[a][c] = {}
      for (const [k, b64] of Object.entries(classes)) table[a][c][k] = decode(b64, data.scale)
    }
  }
  return table
}
const dot = (x: Float32Array, y: Float32Array) => {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i] * y[i]
  return s
}

interface Threshold {
  /** sotto: sconosciuto */
  low: number
  /** da qui: sicurezza media */
  mid: number
  /** da qui: sicurezza alta */
  high: number
  /** sicurezza massima consentita (per attributi non validati su dati etichettati) */
  cap?: Confidence
}
const DEFAULT: Threshold = { low: 0.004, mid: 0.02, high: 0.04, cap: 'bassa' }
const T = thresholds as unknown as Record<string, Threshold>
const ORDER: Confidence[] = ['bassa', 'media', 'alta']

export interface AttributeResult {
  attributes: Record<string, AttributeValue>
  /** Profilo di stile: quota relativa di ogni stile (somma 1) */
  styles: Record<string, number>
}

export function scoreAttributes(emb: Float32Array, category: Category, opts: { denim?: boolean } = {}): AttributeResult {
  const tb = getTable()
  const attributes: Record<string, AttributeValue> = {}
  const styles: Record<string, number> = {}
  for (const def of ATTRIBUTES) {
    if (!def.applies.includes(category)) continue
    if (def.denimOnly && !opts.denim) continue
    const classes = tb[def.id]?.[category]
    if (!classes) continue
    const sims = Object.entries(classes).map(([k, v]) => [k, dot(emb, v)] as [string, number]).sort((a, b) => b[1] - a[1])
    if (def.profile) {
      // Profilo multidimensionale: softmax morbida (come CLIP, scala 100) → quote relative
      const max = sims[0][1]
      const ex = sims.map(([k, s]) => [k, Math.exp(100 * (s - max))] as [string, number])
      const sum = ex.reduce((a, [, e]) => a + e, 0)
      for (const [k, e] of ex) styles[k] = Math.round((e / sum) * 1000) / 1000
      continue
    }
    const margin = sims[0][1] - sims[1][1]
    const th = T[def.id] ?? DEFAULT
    if (margin < th.low) continue // non so: meglio sconosciuto che sbagliato
    let conf: Confidence = margin >= th.high ? 'alta' : margin >= th.mid ? 'media' : 'bassa'
    if (th.cap && ORDER.indexOf(conf) > ORDER.indexOf(th.cap)) conf = th.cap
    attributes[def.id] = { value: sims[0][0], confidence: conf, source: 'modello' }
  }
  return { attributes, styles }
}

/** Unisce la nuova analisi con le correzioni manuali, che non vengono mai sovrascritte */
export function mergeAttributes(prev: Record<string, AttributeValue> | undefined, next: Record<string, AttributeValue>): Record<string, AttributeValue> {
  const out = { ...next }
  for (const [k, v] of Object.entries(prev ?? {})) if (v.source === 'manuale') out[k] = v
  return out
}
