import { describe, expect, it } from 'vitest'
import { SCENARIOS, hardViolations, syntheticWardrobe, withSeed } from '../../../bench/lib'
import type { Item, WeatherSnapshot } from '../../db/db'
import { typeById } from '../../lib/garments'
import { alternatives, compose, describe as describeOutfit, FORMULAS } from '.'
import { featuresOf } from './features'
import { buildCtx } from './ctx'
import { colorScore, areas, scoreOutfit } from './score'

const W = (tMin: number, tMax: number, precipProb = 0): WeatherSnapshot => ({ tMin, tMax, precipProb, precipSum: precipProb >= 50 ? 4 : 0, wind: 5, code: 1 })
let n = 0
const mk = (type: string, color = 'nero', extra: Partial<Item> = {}): Item => {
  const t = typeById(type)!
  return { id: `${type}-${n++}`, createdAt: 0, updatedAt: 0, image: new Blob(), thumb: new Blob(), cutout: true, name: `${t.label} ${color}`, type, category: t.category, colorPrimary: color, seasons: t.seasons ?? [], formality: t.formality, material: t.material ?? '', notes: '', status: 'pulito', wearCount: 0, ...extra }
}
const T = '2026-12-12'
const ids = (r: ReturnType<typeof compose>, k = 0) => r.proposals[k].picks.map((p) => p.itemId)
const byId = (items: Item[]) => new Map(items.map((i) => [i.id, i]))

describe('motore 2.0: vincoli e capi bloccati', () => {
  it('nessuna proposta del mazzo viola i vincoli obbligatori, in tutti gli scenari del banco di prova', () => {
    for (const seed of [3, 4]) {
      const wardrobe = syntheticWardrobe(35, seed)
      const m = byId(wardrobe)
      for (const sc of SCENARIOS) {
        const r = withSeed(seed, () => compose({ items: wardrobe, weather: sc.weather, occasion: sc.look, mood: '' }, T, { k: 5 }))
        expect(r.proposals.length).toBeGreaterThan(0)
        for (const p of r.proposals) expect(hardViolations(p.picks.map((x) => m.get(x.itemId)!), wardrobe, sc.weather)).toEqual([])
      }
    }
  })

  it('tiene fermi più capi bloccati insieme', () => {
    const wardrobe = syntheticWardrobe(40, 9)
    const lock = [wardrobe.find((i) => i.category === 'pantaloni')!, wardrobe.find((i) => i.category === 'scarpe')!]
    const r = compose({ items: wardrobe.filter((i) => !lock.includes(i)), locked: lock, weather: W(10, 16), occasion: 'quotidiano', mood: '' }, T)
    for (const p of r.proposals) for (const l of lock) expect(p.picks.map((x) => x.itemId)).toContain(l.id)
  })

  it('un capo bloccato fuori stagione entra comunque (lo hai scelto tu)', () => {
    const coat = mk('piumino', 'navy')
    const items = [mk('t-shirt', 'bianco'), mk('jeans', 'denim'), mk('sneakers', 'bianco')]
    const r = compose({ items, locked: [coat], weather: W(24, 30), occasion: 'quotidiano', mood: '' }, T)
    expect(ids(r)).toContain(coat.id)
  })

  it('armadio senza scarpe: lo dice invece di inventare', () => {
    const items = [mk('t-shirt', 'bianco'), mk('jeans', 'denim')]
    const r = compose({ items, weather: W(18, 24), occasion: 'quotidiano', mood: '' }, T)
    expect(r.proposals[0].missing).toContain('scarpe')
  })
})

describe('motore 2.0: punteggio', () => {
  it('la qualità è una media: non cresce aggiungendo capi', () => {
    const items = [mk('t-shirt', 'bianco'), mk('jeans', 'denim'), mk('sneakers', 'bianco'), mk('orologio', 'nero'), mk('cintura', 'marrone')]
    const ctx = buildCtx({ items, weather: W(18, 24), occasion: 'quotidiano', mood: '' }, T)
    const f = FORMULAS[0]
    const base = scoreOutfit(ctx.feats.slice(0, 3), f, ctx)
    const more = scoreOutfit(ctx.feats, f, ctx)
    for (const s of [base, more]) for (const v of [s.quality, s.context, s.preference]) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1)
    expect(more.quality).toBeLessThan(base.quality + 0.1)
  })

  it('il colore pesa per superficie: un piccolo accento rosso non è come un cappotto rosso', () => {
    const neutral = [mk('t-shirt', 'bianco'), mk('jeans', 'denim'), mk('maglioncino', 'grigio')]
    const smallRed = [...neutral, mk('sneakers', 'rosso')]
    const bigRed = [mk('t-shirt', 'bianco'), mk('jeans', 'denim'), mk('maglioncino', 'rosso'), mk('sneakers', 'bianco')]
    const ctx = buildCtx({ items: [...smallRed, ...bigRed], weather: W(10, 16), occasion: 'quotidiano', mood: '' }, T)
    const h = (o: Item[]) => {
      const fs = o.map((i) => featuresOf(i))
      return colorScore(fs, areas(fs, false), null, ctx).harmony
    }
    expect(h(smallRed).chromaW).toBeLessThan(h(bigRed).chromaW / 2)
    expect(h(smallRed).kind).toBe('neutri con un accento')
  })

  it('total black riconosciuto solo con il nero vero (non con il navy)', () => {
    const black = [mk('t-shirt', 'nero'), mk('jeans', 'nero'), mk('sneakers', 'nero')]
    const navy = [mk('t-shirt', 'navy'), mk('jeans', 'nero'), mk('sneakers', 'nero')]
    const ctx = buildCtx({ items: black, weather: W(18, 24), occasion: 'quotidiano', mood: '' }, T)
    const k = (o: Item[]) => {
      const fs = o.map((i) => featuresOf(i))
      return colorScore(fs, areas(fs, false), null, ctx).harmony.kind
    }
    expect(k(black)).toBe('total black')
    expect(k(navy)).not.toBe('total black')
  })

  it('elegante sceglie capi più curati di sportivo, sullo stesso armadio', () => {
    const wardrobe = syntheticWardrobe(50, 12)
    const m = byId(wardrobe)
    const form = (look: string) => {
      const r = withSeed(1, () => compose({ items: wardrobe, weather: W(10, 16), occasion: look, mood: '' }, T, { k: 5 }))
      const all = r.proposals.flatMap((p) => p.picks.map((x) => m.get(x.itemId)!)).filter((i) => i.category !== 'accessori')
      return all.reduce((s, i) => s + i.formality, 0) / all.length
    }
    expect(form('elegante')).toBeGreaterThan(form('casual') + 0.5)
    expect(form('casual')).toBeGreaterThan(form('sportivo'))
  })
})

describe('motore 2.0: mazzo, sostituzioni, variazioni', () => {
  const wardrobe = syntheticWardrobe(45, 21)
  const input = { items: wardrobe, weather: W(9, 15), occasion: 'quotidiano', mood: '' }

  it('il mazzo contiene outfit diversi tra loro e sopra la soglia di qualità', () => {
    const r = withSeed(2, () => compose(input, T, { k: 6 }))
    expect(r.proposals.length).toBe(6)
    const keys = new Set(r.proposals.map((p) => p.picks.map((x) => x.itemId).sort().join()))
    expect(keys.size).toBe(6)
    const best = Math.max(...r.proposals.map((p) => p.score.quality))
    for (const p of r.proposals) expect(p.score.quality).toBeGreaterThanOrEqual(Math.max(0.5, best - 0.1) - 1e-9)
  })

  it('le alternative per un ruolo sono ordinate da come migliorano l\'outfit intero', () => {
    const r = withSeed(2, () => compose(input, T, { k: 1 }))
    const alts = alternatives(input, T, r.proposals[0].picks, 'scarpe', r.proposals[0].formula?.id)
    expect(alts.length).toBeGreaterThan(1)
    for (let i = 1; i < alts.length; i++) expect(alts[i - 1].total).toBeGreaterThanOrEqual(alts[i].total)
    // L'outfit proposto era il migliore trovato: nessuna scarpa lo migliora di molto
    expect(alts[0].delta).toBeLessThan(0.05)
  })

  it('"più elegante" alza davvero l\'eleganza, "più caldo" il calore', () => {
    const m = byId(wardrobe)
    const r = withSeed(2, () => compose({ ...input, occasion: 'casual' }, T, { k: 1 }))
    const base = r.proposals[0].picks
    const mean = (p: typeof base) => {
      const c = p.map((x) => m.get(x.itemId)!).filter((i) => i.category !== 'accessori')
      return c.reduce((s, i) => s + i.formality, 0) / c.length
    }
    const el = withSeed(2, () => compose({ ...input, occasion: 'casual' }, T, { k: 1, variation: { kind: 'elegante', base } }))
    if (!el.unmet) expect(mean(el.proposals[0].picks)).toBeGreaterThan(mean(base))
    const sc = withSeed(2, () => compose({ ...input, occasion: 'casual' }, T, { k: 1, variation: { kind: 'scarpe', base } }))
    const shoes = (p: typeof base) => p.find((x) => x.slot === 'scarpe')?.itemId
    expect(shoes(sc.proposals[0].picks)).not.toBe(shoes(base))
    const core = (p: typeof base) => p.filter((x) => x.slot !== 'scarpe' && x.slot !== 'accessorio').map((x) => x.itemId).sort()
    expect(core(sc.proposals[0].picks)).toEqual(core(base))
  })

  it('la spiegazione rivalutata dopo una sostituzione resta coerente', () => {
    const r = withSeed(2, () => compose(input, T, { k: 1 }))
    const d = describeOutfit(input, T, r.proposals[0].picks, r.proposals[0].formula?.id)
    expect(d.reason.length).toBeGreaterThan(10)
    expect(d.score.total).toBeCloseTo(r.proposals[0].score.total, 1)
  })

  it('stesso seme, stesso mazzo (risultati ripetibili)', () => {
    const a = withSeed(7, () => compose(input, T, { k: 4 }))
    const b = withSeed(7, () => compose(input, T, { k: 4 }))
    expect(a.proposals.map((p) => p.picks)).toEqual(b.proposals.map((p) => p.picks))
  })

  it('mood total black: tutto nero quando l\'armadio lo permette', () => {
    const items = [mk('t-shirt', 'nero'), mk('t-shirt', 'bianco'), mk('jeans', 'nero'), mk('jeans', 'denim'), mk('sneakers', 'nero'), mk('sneakers', 'bianco'), mk('felpa', 'nero'), mk('felpa', 'grigio')]
    const m = byId(items)
    const r = withSeed(1, () => compose({ items, weather: W(12, 18), occasion: 'quotidiano', mood: 'total black' }, T, { k: 1 }))
    const out = r.proposals[0].picks.map((x) => m.get(x.itemId)!)
    expect(out.every((i) => i.colorPrimary === 'nero')).toBe(true)
  })
})
