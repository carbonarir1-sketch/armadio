// Avvio: npm run bench [-- legacy attuale v2] [--ricerca] [--save etichetta]
// Carica i moduli TypeScript tramite Vite (stessa risoluzione dell'app) ed esegue il benchmark.
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const saveIdx = args.indexOf('--save')
const label = saveIdx >= 0 ? args[saveIdx + 1] : null
const engines = args.filter((a, i) => !a.startsWith('--') && i !== saveIdx + 1 || (saveIdx < 0 && !a.startsWith('--')))
const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { runBenchmark, toMarkdown } = await server.ssrLoadModule('/bench/run.ts')
  const report = runBenchmark(engines.length ? engines : ['legacy', 'attuale'])
  let md = toMarkdown(report)
  if (args.includes('--ricerca')) {
    const { studyMarkdown } = await server.ssrLoadModule('/bench/study.ts')
    md += '\n\n' + studyMarkdown()
  }
  console.log(md)
  if (label) {
    const dir = join(root, 'docs', 'benchmark')
    mkdirSync(dir, { recursive: true })
    const base = `${report.date.slice(0, 10)}-${label}`
    writeFileSync(join(dir, base + '.json'), JSON.stringify(report, null, 2))
    writeFileSync(join(dir, base + '.md'), md + '\n')
    console.log(`\nSalvato in docs/benchmark/${base}.{json,md}`)
  }
} finally {
  await server.close()
}
