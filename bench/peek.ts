// Stampa alcuni mazzi del motore 2.0 per leggerli a occhio (strumento di sviluppo).
import { compose } from '../src/engine/v2'
import { SCENARIOS, syntheticWardrobe, withSeed } from './lib'

export function peek(size = 40, seed = 22, ids?: string[]) {
  const w = syntheticWardrobe(size, seed * 1000 + size)
  const byId = new Map(w.map((i) => [i.id, i]))
  const out: string[] = []
  for (const sc of SCENARIOS.filter((s) => !ids || ids.includes(s.id))) {
    const r = withSeed(5, () => compose({ items: w, weather: sc.weather, occasion: sc.look, mood: '' }, '2026-12-12', { k: 4 }))
    out.push(`\n## ${sc.label}  (${r.stats.ms.toFixed(0)} ms, formule: ${r.stats.formulas.join(', ')})`)
    for (const p of r.proposals) {
      const s = p.score
      out.push(`- [${p.formula?.label}] Q${s.quality.toFixed(2)} C${s.context.toFixed(2)} T${s.total.toFixed(3)} · ${s.harmony.kind} :: ` + p.picks.map((x) => byId.get(x.itemId)!.name + '#' + x.itemId.split('-')[1]).join(' + '))
      out.push(`    ${Object.entries(s.parts).map(([k, v]) => k + ' ' + v.toFixed(2)).join(' · ')}`)
      out.push(`    “${p.reason}”`)
    }
  }
  return out.join('\n')
}
