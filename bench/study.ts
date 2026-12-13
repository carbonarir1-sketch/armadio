// ————— Studi sul motore 2.0 —————
// 1. Beam contro ricerca esaustiva: quanto si avvicina la beam al miglior outfit possibile (secondo lo stesso punteggio)?
// 2. Ablation: togliendo una parte della qualità, quanto cambia il primo outfit proposto?
// Nota: misurano la ricerca e l'influenza di ogni parte, NON la bellezza (quella si misura solo con i confronti alla cieca).

import { compose } from '../src/engine/v2'
import { Q_WEIGHTS } from '../src/engine/v2/score'
import { SCENARIOS, syntheticWardrobe, withSeed } from './lib'

const T = '2026-12-12'
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d

export function beamVsExhaustive(sizes = [20, 30], seeds = [11, 22, 33], beamWidth?: number) {
  const rows: { size: number; same: number; gap: number; maxGap: number; msBeam: number; msEx: number; n: number }[] = []
  for (const size of sizes) {
    let same = 0, gap = 0, maxGap = 0, msB = 0, msE = 0, n = 0
    for (const seed of seeds) {
      const items = syntheticWardrobe(size, seed * 1000 + size)
      for (const sc of SCENARIOS) {
        const input = { items, weather: sc.weather, occasion: sc.look, mood: '' }
        // Senza casualità: Math.random fisso, così le due ricerche sono confrontabili
        const b = withSeed(1, () => compose(input, T, { k: 1, jitter: false, beamWidth }))
        const e = withSeed(1, () => compose(input, T, { k: 1, mode: 'esaustiva', jitter: false }))
        msB += b.stats.ms
        msE += e.stats.ms
        const tb = b.proposals[0].rank, te = e.proposals[0].rank
        if (b.proposals[0].picks.map((p) => p.itemId).sort().join() === e.proposals[0].picks.map((p) => p.itemId).sort().join()) same++
        const g = Math.max(0, te - tb)
        gap += g
        maxGap = Math.max(maxGap, g)
        n++
      }
    }
    rows.push({ size, same: round((100 * same) / n, 1), gap: round(gap / n, 4), maxGap: round(maxGap, 4), msBeam: round(msB / n, 1), msEx: round(msE / n, 1), n })
  }
  return rows
}

export function ablation(size = 40, seeds = [11, 22, 33]) {
  const parts = Object.keys(Q_WEIGHTS) as (keyof typeof Q_WEIGHTS)[]
  const out: Record<string, number> = {}
  for (const drop of parts) {
    let changed = 0, n = 0
    for (const seed of seeds) {
      const items = syntheticWardrobe(size, seed * 1000 + size)
      for (const sc of SCENARIOS) {
        const input = { items, weather: sc.weather, occasion: sc.look, mood: '' }
        const a = withSeed(1, () => compose(input, T, { k: 1 })).proposals[0].picks.map((p) => p.itemId).sort().join()
        const b = withSeed(1, () => compose(input, T, { k: 1, score: { drop } })).proposals[0].picks.map((p) => p.itemId).sort().join()
        if (a !== b) changed++
        n++
      }
    }
    out[drop] = round((100 * changed) / n, 1)
  }
  return out
}

export function studyMarkdown() {
  const bv = beamVsExhaustive()
  const ab = ablation()
  return [
    `# Motore 2.0 — studi sulla ricerca (${new Date().toISOString().slice(0, 10)})`,
    '',
    '## Beam search contro ricerca esaustiva',
    'Stesse formule e stesso punteggio; si confronta il primo outfit. "Scarto" = quanto punteggio (0–1, quello usato per ordinare) perde la beam rispetto all\'ottimo. Senza casualità.',
    '',
    '| Capi | Casi | Stesso outfit | Scarto medio | Scarto massimo | ms beam | ms esaustiva |',
    '|---|---|---|---|---|---|---|',
    ...bv.map((r) => `| ${r.size} | ${r.n} | ${r.same}% | ${r.gap} | ${r.maxGap} | ${r.msBeam} | ${r.msEx} |`),
    '',
    '## Ablation: quanto conta ogni parte della qualità',
    'Percentuale di scenari (armadi da 40 capi × 3 semi × 20 scenari) in cui, togliendo quella parte, il primo outfit cambia. Misura l\'influenza, non se la parte "migliora" gli outfit.',
    '',
    '| Parte tolta | Primo outfit cambiato |',
    '|---|---|',
    ...Object.entries(ab).map(([k, v]) => `| ${k} | ${v}% |`),
  ].join('\n')
}
