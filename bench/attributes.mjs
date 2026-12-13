// Uso: node bench/attributes.mjs [--write]   (--write aggiorna src/intelligence/attribute-thresholds.json)
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'

const server = await createServer({ root: process.cwd(), configFile: false, logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' })
try {
  const { loadSamples, evaluate } = await server.ssrLoadModule('/bench/attributes.ts')
  const samples = loadSamples()
  console.log(`campioni etichettati: ${samples.length} (di cui reali: ${samples.filter((s) => s.source === 'reale').length})\n`)
  const reps = evaluate(samples)
  console.log('| Attributo | Casi (reali) | Accuratezza | Caso | Soglie basso/medio/alto | Max | Precisione per sicurezza |')
  console.log('|---|---|---|---|---|---|---|')
  for (const r of reps) {
    const bc = Object.entries(r.byConfidence).map(([k, v]) => `${k} ${Math.round(v.acc * 100)}% (${v.n})`).join(' · ')
    console.log(`| ${r.attr} | ${r.n} (${r.nReali}) | ${Number.isNaN(r.accuracy) ? '—' : Math.round(r.accuracy * 100) + '%'} | ${Number.isNaN(r.baseline) ? '—' : Math.round(r.baseline * 100) + '%'} | ${r.thresholds.low}/${r.thresholds.mid}/${r.thresholds.high} | ${r.thresholds.cap ?? 'alta'} | ${bc || '—'} |`)
  }
  if (process.argv.includes('--write')) {
    const out = Object.fromEntries(reps.map((r) => [r.attr, { ...r.thresholds, measured: { n: r.n, accuracy: r.accuracy, baseline: r.baseline } }]))
    writeFileSync('src/intelligence/attribute-thresholds.json', JSON.stringify(out, null, 1) + '\n')
    console.log('\nSoglie scritte in src/intelligence/attribute-thresholds.json')
  }
} finally {
  await server.close()
}
