import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [size, seed, ...ids] = process.argv.slice(2)
const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { peek } = await server.ssrLoadModule('/bench/peek.ts')
  console.log(peek(Number(size ?? 40), Number(seed ?? 22), ids.length ? ids : undefined))
} finally { await server.close() }
