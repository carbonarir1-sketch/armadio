// ————— Atelier Benchmark: esecuzione —————
// Confronta i motori sugli stessi armadi e scenari, con semi fissi (risultati ripetibili).

import type { Item, WeatherSnapshot } from '../src/db/db'
import { generateRules as legacyGenerate } from '../src/engine/legacy/outfit-v1'
import { generateRules as currentGenerate } from '../src/lib/outfit'
import { compose } from '../src/engine/v2'
import { SCENARIOS, coreIds, hardViolations, jaccard, meanFormality, oldStyleFlags, syntheticWardrobe, withSeed } from './lib'

export interface EngineAdapter {
  id: string
  label: string
  /** Un outfit; recent = outfit appena mostrati (il più recente per primo) */
  generate: (args: { items: Item[]; weather: WeatherSnapshot; look: string; recent: string[][]; today: string }) => string[]
  /** Facoltativo: una sessione intera in una volta (il motore 2.0 propone un mazzo di outfit) */
  session?: (args: { items: Item[]; weather: WeatherSnapshot; look: string; today: string }, n: number) => string[][]
}

const v2Input = (items: Item[], weather: WeatherSnapshot, look: string, recent: string[][] = []) => ({ items, weather, occasion: look, mood: '', recent })

export const ENGINES: Record<string, EngineAdapter> = {
  legacy: {
    id: 'legacy',
    label: 'Motore v1 (congelato, 12/12/2026)',
    generate: ({ items, weather, look, recent, today }) => legacyGenerate({ items, weather, occasion: look, mood: '', recent }, today).picks.map((p) => p.itemId),
  },
  attuale: {
    id: 'attuale',
    label: 'Motore attuale (src/lib/outfit.ts)',
    generate: ({ items, weather, look, recent, today }) =>
      currentGenerate({ items, weather, occasion: look as 'casual', mood: '', recent }, today).picks.map((p) => p.itemId),
  },
  v2: {
    id: 'v2',
    label: 'Motore 2.0 (src/engine/v2)',
    generate: ({ items, weather, look, recent, today }) => compose(v2Input(items, weather, look, recent), today, { k: 1 }).proposals[0]?.picks.map((p) => p.itemId) ?? [],
    session: ({ items, weather, look, today }, n) => compose(v2Input(items, weather, look), today, { k: n }).proposals.map((p) => p.picks.map((x) => x.itemId)),
  },
}

export interface EngineReport {
  engine: string
  label: string
  outfits: number
  /** % di outfit con almeno una violazione dei vincoli obbligatori */
  violationRate: number
  violations: Record<string, number>
  /** Diversità media tra i 5 outfit di una sessione (1 = nessun capo in comune) */
  diversityTop5: number
  /** % di coppie nella sessione quasi identiche (≥75% di capi in comune) */
  nearDuplicates: number
  /** % dei capi (esclusi accessori) usati almeno una volta, per armadio */
  coverage: number
  /** Tempo medio per outfit (ms, su questo PC) */
  msPerOutfit: number
  /** Eleganza media per look: mostra se i look si distinguono */
  formalityByLook: Record<string, number>
  /** Segnali delle vecchie regole di stile (indicativi) */
  oldStyleFlagRate: number
}

export function runBenchmark(engineIds: string[], opts: { sizes?: number[]; seeds?: number[]; sessions?: number; perSession?: number } = {}) {
  const sizes = opts.sizes ?? [20, 40, 60]
  const seeds = opts.seeds ?? [11, 22, 33]
  const sessions = opts.sessions ?? 4
  const perSession = opts.perSession ?? 5
  const today = '2026-12-12'
  const reports: EngineReport[] = []
  for (const eid of engineIds) {
    const eng = ENGINES[eid]
    let outfits = 0, withViol = 0, flagged = 0, divSum = 0, divN = 0, dupPairs = 0, pairs = 0, covSum = 0, covN = 0, ms = 0
    const viol: Record<string, number> = {}
    const formSum: Record<string, [number, number]> = {}
    for (const size of sizes)
      for (const seed of seeds) {
        const wardrobe = syntheticWardrobe(size, seed * 1000 + size)
        const byId = new Map(wardrobe.map((i) => [i.id, i]))
        const used = new Set<string>()
        for (const sc of SCENARIOS)
          for (let s = 0; s < sessions; s++) {
            const recent: string[][] = []
            const shown: string[][] = []
            withSeed(seed * 7919 + s * 104729 + sc.id.length * 31 + sc.look.length, () => {
              let deck: string[][] | null = null
              if (eng.session) {
                const t0 = performance.now()
                deck = eng.session({ items: wardrobe, weather: sc.weather, look: sc.look, today }, perSession)
                ms += performance.now() - t0
              }
              for (let k = 0; k < perSession; k++) {
                const t0 = performance.now()
                const ids = deck ? deck[k % deck.length] : eng.generate({ items: wardrobe, weather: sc.weather, look: sc.look, recent: [...recent], today })
                if (!deck) ms += performance.now() - t0
                const items = ids.map((id) => byId.get(id)!).filter(Boolean)
                recent.unshift(ids)
                shown.push(coreIds(items))
                outfits++
                ids.forEach((id) => used.add(id))
                const v = hardViolations(items, wardrobe, sc.weather)
                if (v.length) withViol++
                v.forEach((x) => (viol[x] = (viol[x] ?? 0) + 1))
                if (oldStyleFlags(items).length) flagged++
                const f = (formSum[sc.look] ??= [0, 0])
                f[0] += meanFormality(items)
                f[1]++
              }
            })
            for (let a = 0; a < shown.length; a++)
              for (let b = a + 1; b < shown.length; b++) {
                const j = jaccard(shown[a], shown[b])
                divSum += 1 - j
                divN++
                pairs++
                if (j >= 0.75) dupPairs++
              }
          }
        const coreTotal = wardrobe.filter((i) => i.category !== 'accessori').length
        covSum += [...used].filter((id) => byId.get(id)!.category !== 'accessori').length / coreTotal
        covN++
      }
    reports.push({
      engine: eid,
      label: eng.label,
      outfits,
      violationRate: round(100 * withViol / outfits),
      violations: viol,
      diversityTop5: round(divSum / divN, 3),
      nearDuplicates: round(100 * dupPairs / pairs),
      coverage: round(100 * covSum / covN),
      msPerOutfit: round(ms / outfits, 2),
      formalityByLook: Object.fromEntries(Object.entries(formSum).map(([k, [a, n]]) => [k, round(a / n, 2)])),
      oldStyleFlagRate: round(100 * flagged / outfits),
    })
  }
  return { date: new Date().toISOString(), config: { sizes, seeds, sessions, perSession, scenarios: SCENARIOS.length }, reports }
}

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d

export function toMarkdown(r: ReturnType<typeof runBenchmark>): string {
  const rows = r.reports.map(
    (e) =>
      `| ${e.label} | ${e.outfits} | ${e.violationRate}% | ${e.diversityTop5} | ${e.nearDuplicates}% | ${e.coverage}% | ${e.msPerOutfit} | ${['sportivo', 'casual', 'smart', 'elegante'].map((l) => e.formalityByLook[l]).join(' / ')} | ${e.oldStyleFlagRate}% |`,
  )
  const viol = r.reports.map((e) => `- **${e.label}**: ${Object.entries(e.violations).map(([k, v]) => `${k} ${v}`).join(', ') || 'nessuna'}`)
  return [
    `# Atelier Benchmark — ${r.date.slice(0, 10)}`,
    '',
    `Armadi sintetici da ${r.config.sizes.join('/')} capi × semi ${r.config.seeds.join(', ')} · ${r.config.scenarios} scenari (5 meteo × 4 look) · ${r.config.sessions} sessioni da ${r.config.perSession} outfit consecutivi.`,
    '',
    '| Motore | Outfit | Violazioni vincoli | Diversità top-5 | Quasi doppioni | Copertura armadio | ms/outfit | Eleganza sport/casual/smart/eleg. | Segnali vecchie regole |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    '**Violazioni per tipo**',
    ...viol,
    '',
    '_Le metriche misurano vincoli, varietà e velocità. La bellezza si misura solo con i confronti alla cieca nell\'app._',
  ].join('\n')
}
