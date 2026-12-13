// IndexedDB finto per i test (Dexie lo usa come quello vero del browser).
// Ambiente "node": i Blob nativi di Node si salvano in IndexedDB come nel browser.
import 'fake-indexeddb/auto'

// localStorage minimo per le impostazioni
if (typeof globalThis.localStorage === 'undefined' || typeof globalThis.localStorage?.getItem !== 'function') {
  const mem = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, String(v)),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() {
        return mem.size
      },
    },
  })
}
