// ————— Banco di prova degli attributi —————
// Misura quanto sono affidabili gli attributi stimati da FashionCLIP e sceglie le soglie di sicurezza.
// Dati (locali, non su GitHub): bench/private/fpi-men.jsonl (capi maschili pubblici con etichette dai nomi)
// e bench/private/etichette-reali.json + real-emb.json (capi reali etichettati a mano).

import { existsSync, readFileSync } from 'node:fs'
import type { Category } from '../src/lib/constants'
import { ATTRIBUTES } from '../src/intelligence/attribute-defs'
import data from '../src/intelligence/attribute-embeddings.json'

interface Sample {
  emb: Float32Array
  category: Category
  denim: boolean
  labels: Record<string, string>
  source: 'pubblico' | 'reale'
}

const ART: Record<string, Category> = {
  Tshirts: 'top', Shirts: 'top', Tops: 'top', Sweatshirts: 'maglia', Sweaters: 'maglia', Jackets: 'giacca', Blazers: 'giacca',
  Jeans: 'pantaloni', Trousers: 'pantaloni', 'Track Pants': 'pantaloni', Shorts: 'shorts',
}

/** Etichette ricavate dai nomi dei prodotti: solo quando il nome è esplicito */
function labelsFromName(art: string, name: string, colour: string): Record<string, string> {
  const l: Record<string, string> = {}
  const n = name.toLowerCase()
  if (/strip/.test(n)) l.fantasia = 'righe'
  else if (/check/.test(n)) l.fantasia = 'quadri'
  else if (/solid/.test(n)) l.fantasia = 'unita'
  if (['Tshirts', 'Sweatshirts', 'Sweaters'].includes(art)) {
    if (/polo/.test(n)) l.collo = 'colletto'
    else if (/v[- ]neck/.test(n)) l.collo = 'scollo-v'
    else if (/round neck|crew/.test(n)) l.collo = 'girocollo'
    else if (/hood/.test(n)) l.collo = 'cappuccio'
    else if (/turtle|high neck/.test(n)) l.collo = 'collo-alto'
  }
  if (['Tshirts', 'Sweatshirts'].includes(art) && /print|graphic|typograph/.test(n)) l.grafica = 'grande'
  if (art === 'Jeans') {
    if (colour === 'Black') l.lavaggio = 'nero'
    else if (/light/.test(n)) l.lavaggio = 'chiaro'
    else if (colour === 'Navy Blue') l.lavaggio = 'scuro'
  }
  if (['Sweatshirts', 'Jackets'].includes(art) && /zip/.test(n)) l.chiusura = 'zip'
  if (/slim|skinny/.test(n) && ['Jeans', 'Trousers'].includes(art)) l.gamba = 'stretta'
  return l
}

export function loadSamples(): Sample[] {
  const out: Sample[] = []
  const pub = 'bench/private/fpi-men.jsonl'
  if (existsSync(pub))
    for (const line of readFileSync(pub, 'utf8').split('\n')) {
      if (!line) continue
      const r = JSON.parse(line)
      const cat = ART[r.articleType]
      if (!cat) continue
      const labels = labelsFromName(r.articleType, r.name ?? '', r.baseColour ?? '')
      if (!Object.keys(labels).length) continue
      out.push({ emb: Float32Array.from(r.emb), category: cat, denim: r.articleType === 'Jeans', labels, source: 'pubblico' })
    }
  if (existsSync('bench/private/etichette-reali.json') && existsSync('bench/private/real-emb.json')) {
    const truth = JSON.parse(readFileSync('bench/private/etichette-reali.json', 'utf8'))
    const emb = JSON.parse(readFileSync('bench/private/real-emb.json', 'utf8'))
    for (const t of truth) out.push({ emb: Float32Array.from(emb[t.id]), category: t.category, denim: t.denim, labels: t.labels, source: 'reale' })
  }
  return out
}

function decode(b64: string): Float32Array {
  const buf = Buffer.from(b64, 'base64')
  return Float32Array.from(new Int8Array(buf.buffer, buf.byteOffset, buf.length), (v) => v / data.scale)
}
const dot = (x: Float32Array, y: Float32Array) => x.reduce((a, v, i) => a + v * y[i], 0)

export interface AttrReport {
  attr: string
  n: number
  nReali: number
  accuracy: number
  /** accuratezza tirando sempre la classe più frequente */
  baseline: number
  thresholds: { low: number; mid: number; high: number; cap?: 'bassa' | 'media' | 'alta' }
  /** precisione e copertura per livello di sicurezza con le soglie scelte */
  byConfidence: Record<string, { n: number; acc: number }>
}

/** Per ogni attributo: (margine, corretto?) su tutti i campioni etichettati */
export function evaluate(samples: Sample[]): AttrReport[] {
  const tbl = data.attrs as Record<string, Record<string, Record<string, string>>>
  const reports: AttrReport[] = []
  for (const def of ATTRIBUTES) {
    if (def.profile) continue
    const rows: { m: number; ok: boolean; truth: string; real: boolean }[] = []
    for (const s of samples) {
      const truth = s.labels[def.id]
      if (!truth || !def.applies.includes(s.category) || (def.denimOnly && !s.denim)) continue
      const classes = tbl[def.id]?.[s.category]
      if (!classes) continue
      const sims = Object.entries(classes).map(([k, b]) => [k, dot(s.emb, decode(b))] as [string, number]).sort((a, b) => b[1] - a[1])
      rows.push({ m: sims[0][1] - sims[1][1], ok: sims[0][0] === truth, truth, real: s.source === 'reale' })
    }
    if (!rows.length) {
      reports.push({ attr: def.id, n: 0, nReali: 0, accuracy: NaN, baseline: NaN, thresholds: { low: 0.004, mid: 0.02, high: 0.04, cap: 'bassa' }, byConfidence: {} })
      continue
    }
    const counts = new Map<string, number>()
    rows.forEach((r) => counts.set(r.truth, (counts.get(r.truth) ?? 0) + 1))
    const baseline = Math.max(...counts.values()) / rows.length
    const accuracy = rows.filter((r) => r.ok).length / rows.length
    // Soglie: il margine più basso da cui in su la precisione resta ≥ 75% (media) e ≥ 90% (alta), con almeno 8 casi
    const sorted = [...rows].sort((a, b) => b.m - a.m)
    const pick = (target: number) => {
      let best = Infinity, ok = 0
      sorted.forEach((r, i) => {
        ok += r.ok ? 1 : 0
        if (i + 1 >= 8 && ok / (i + 1) >= target) best = r.m
      })
      return best
    }
    let mid = pick(0.75), high = pick(0.9)
    // Pochi dati o modello non migliore del caso: mai oltre "bassa"
    const reliable = rows.length >= 20 && accuracy > baseline + 0.05
    const cap: 'bassa' | 'media' | 'alta' | undefined = !reliable ? 'bassa' : !Number.isFinite(high) ? 'media' : undefined
    if (!Number.isFinite(mid)) mid = 1
    if (!Number.isFinite(high)) high = 1
    const low = Math.min(0.004, mid)
    const th = { low: round(low), mid: round(Math.min(mid, high)), high: round(high), ...(cap ? { cap } : {}) }
    const byConfidence: AttrReport['byConfidence'] = {}
    for (const r of rows) {
      if (r.m < th.low) continue
      let c = r.m >= th.high ? 'alta' : r.m >= th.mid ? 'media' : 'bassa'
      if (cap && ['bassa', 'media', 'alta'].indexOf(c) > ['bassa', 'media', 'alta'].indexOf(cap)) c = cap
      const b = (byConfidence[c] ??= { n: 0, acc: 0 })
      b.n++
      b.acc += r.ok ? 1 : 0
    }
    for (const b of Object.values(byConfidence)) b.acc = round(b.acc / b.n)
    reports.push({ attr: def.id, n: rows.length, nReali: rows.filter((r) => r.real).length, accuracy: round(accuracy), baseline: round(baseline), thresholds: th, byConfidence })
  }
  return reports
}

const round = (x: number) => Math.round(x * 10000) / 10000
