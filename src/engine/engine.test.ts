import { describe, expect, it } from 'vitest'
import { syntheticWardrobe, withSeed } from '../../bench/lib'
import type { Item, WeatherSnapshot } from '../db/db'
import { typeById } from '../lib/garments'
import { generateRules } from '../lib/outfit'
import { feelOf, manualSnapshot, snapshotFor, type Forecast } from '../lib/weather'
import { violations } from './constraints'
import { resolveContext } from './context'

const W = (tMin: number, tMax: number, precipProb = 0): WeatherSnapshot => ({ tMin, tMax, precipProb, precipSum: precipProb >= 50 ? 4 : 0, wind: 5, code: 1 })
let n = 0
const mk = (type: string, color = 'nero'): Item => {
  const t = typeById(type)!
  return { id: `${type}-${n++}`, createdAt: 0, updatedAt: 0, image: new Blob(), thumb: new Blob(), cutout: true, name: t.label, type, category: t.category, colorPrimary: color, seasons: t.seasons ?? [], formality: t.formality, material: t.material ?? '', notes: '', status: 'pulito', wearCount: 0 }
}
const pick = (items: Item[], ids: string[]) => ids.map((id) => items.find((i) => i.id === id)!)

describe('vincoli obbligatori nel motore', () => {
  it('mai shorts sotto i 19° percepiti, anche se l\'armadio ne è pieno', () => {
    const items = [mk('shorts'), mk('bermuda'), mk('shorts-sport'), mk('jeans', 'denim'), mk('t-shirt', 'bianco'), mk('sneakers', 'bianco')]
    for (let s = 0; s < 40; s++) {
      const r = withSeed(s, () => generateRules({ items, weather: W(12, 18), occasion: 'quotidiano', mood: '' }, '2026-12-12'))
      expect(pick(items, r.picks.map((p) => p.itemId)).some((i) => i.category === 'shorts')).toBe(false)
    }
  })

  it('mai camicia o polo sotto il dolcevita', () => {
    const items = [mk('dolcevita'), mk('camicia', 'bianco'), mk('polo', 'navy'), mk('t-shirt', 'bianco'), mk('chino', 'beige'), mk('mocassini', 'marrone')]
    for (let s = 0; s < 40; s++) {
      const r = withSeed(s, () => generateRules({ items, weather: W(2, 8), occasion: 'cena', mood: '', anchor: items[0] }, '2026-12-12'))
      const out = pick(items, r.picks.map((p) => p.itemId))
      expect(out.find((i) => i.category === 'top')?.type).toBe('t-shirt')
    }
  })

  it('con la pioggia c\'è sempre un capospalla (se ne hai uno)', () => {
    const wardrobe = syntheticWardrobe(30, 5)
    for (let s = 0; s < 30; s++) {
      const r = withSeed(s, () => generateRules({ items: wardrobe, weather: W(8, 13, 85), occasion: 'lavoro', mood: '' }, '2026-12-12'))
      const out = pick(wardrobe, r.picks.map((p) => p.itemId))
      expect(violations(out, { feel: feelOf(W(8, 13, 85)), rain: true, shortsOk: false, indoor: false }, { wardrobe })).toEqual([])
    }
  })

  it('niente shorts quando l\'occasione non li ammette, anche col caldo', () => {
    const items = [mk('shorts', 'beige'), mk('chino', 'beige'), mk('camicia-lino', 'bianco'), mk('mocassini', 'marrone')]
    for (let s = 0; s < 20; s++) {
      const r = withSeed(s, () => generateRules({ items, weather: W(26, 33), occasion: 'cerimonia', mood: '' }, '2026-12-12'))
      expect(pick(items, r.picks.map((p) => p.itemId)).some((i) => i.category === 'shorts')).toBe(false)
    }
  })
})

describe('occasioni e tono', () => {
  it('il tono scelto prevale sull\'occasione; "auto" la segue', () => {
    expect(resolveContext('cerimonia').look).toBe('elegante')
    expect(resolveContext('sport').look).toBe('sportivo')
    expect(resolveContext('lavoro', 'casual').look).toBe('casual')
    expect(resolveContext('relax').level).toBeLessThan(resolveContext('cena').level)
  })
  it('i vecchi valori (casual/smart/elegante/sportivo) funzionano ancora', () => {
    expect(resolveContext('elegante').look).toBe('elegante')
    expect(resolveContext('elegante').level).toBe(1)
  })
  it('una cerimonia è più curata di una giornata qualunque sullo stesso armadio', () => {
    const wardrobe = syntheticWardrobe(40, 9)
    const mean = (occ: string) => {
      let tot = 0, k = 0
      for (let s = 0; s < 20; s++) {
        const r = withSeed(s, () => generateRules({ items: wardrobe, weather: W(10, 16), occasion: occ, mood: '' }, '2026-12-12'))
        for (const it of pick(wardrobe, r.picks.map((p) => p.itemId))) if (it.category !== 'accessori') ((tot += it.formality), k++)
      }
      return tot / k
    }
    expect(mean('cerimonia')).toBeGreaterThan(mean('quotidiano') + 0.5)
  })
})

describe('meteo orario', () => {
  const f: Forecast = {
    fetchedAt: 0,
    hourly: {
      time: Array.from({ length: 24 }, (_, h) => `2026-12-12T${String(h).padStart(2, '0')}:00`),
      temp: Array.from({ length: 24 }, (_, h) => (h < 12 ? 4 + h * 0.5 : 10 - (h - 12) * 0.5)),
      feel: Array.from({ length: 24 }, (_, h) => (h < 12 ? 1 + h * 0.5 : 7 - (h - 12) * 0.5)),
      prob: Array.from({ length: 24 }, (_, h) => (h >= 18 ? 80 : 5)),
      precip: Array.from({ length: 24 }, (_, h) => (h >= 18 ? 1 : 0)),
      wind: Array.from({ length: 24 }, () => 10),
      hum: Array.from({ length: 24 }, () => 70),
      code: Array.from({ length: 24 }, (_, h) => (h >= 18 ? 61 : 2)),
    },
  }
  it('la sera vede la pioggia, la mattina no', () => {
    expect(snapshotFor(f, 'sera', 'live', '2026-12-12').precipProb).toBe(80)
    expect(snapshotFor(f, 'mattina', 'live', '2026-12-12').precipProb).toBe(5)
  })
  it('usa la temperatura percepita del modello', () => {
    const s = snapshotFor(f, 'mattina', 'live', '2026-12-12')
    expect(s.feelMin).toBe(Math.round(1 + 7 * 0.5))
    expect(feelOf(s)).toBeLessThan((s.tMin + s.tMax) / 2)
  })
  it('una previsione vecchia si usa ancora (primo giorno disponibile)', () => {
    expect(snapshotFor(f, 'giornata', 'cache', '2026-12-20').tMax).toBeGreaterThan(0)
  })
  it('meteo a mano', () => {
    const m = manualSnapshot(10, true, false)
    expect(m.precipProb).toBeGreaterThanOrEqual(50)
    expect(m.source).toBe('manuale')
  })
})
