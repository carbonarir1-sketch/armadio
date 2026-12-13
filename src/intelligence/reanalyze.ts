// ————— Rianalisi dei capi —————
// Aggiorna in background i profili dei capi che non ne hanno uno, che hanno un'analisi vecchia
// o il cui tipo/categoria è cambiato. Un capo alla volta; se l'app si chiude, riparte da dove era.

import { useSyncExternalStore } from 'react'
import { db, type GarmentProfile, type Item } from '../db/db'
import { analyzeImage, saveProfile } from './clip'
import { ANALYSIS_VERSION } from './clip-core'

export interface ReanalysisState {
  running: boolean
  done: number
  total: number
  /** ultimo errore (es. modello non scaricabile offline) */
  error?: string
}
let state: ReanalysisState = { running: false, done: 0, total: 0 }
const listeners = new Set<() => void>()
const set = (patch: Partial<ReanalysisState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export const useReanalysis = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )

/** Il profilo va (ri)fatto? */
export function needsAnalysis(it: Item, p?: GarmentProfile): boolean {
  if (it.draft || it.processing) return false
  if (!p || p.analysisVersion < ANALYSIS_VERSION || !p.embedding) return true
  return !!p.basis && (p.basis.category !== it.category || (p.basis.type ?? undefined) !== (it.type ?? undefined))
}

let running = false

export async function runReanalysis(opts: { force?: boolean } = {}) {
  if (running) return
  running = true
  try {
    const [items, profiles] = await Promise.all([db.items.toArray(), db.profiles.toArray()])
    const byId = new Map(profiles.map((p) => [p.itemId, p]))
    const todo = items.filter((it) => (opts.force ? !it.draft && !it.processing : needsAnalysis(it, byId.get(it.id))))
    if (!todo.length) return
    set({ running: true, done: 0, total: todo.length, error: undefined })
    for (const it of todo) {
      const fresh = await db.items.get(it.id)
      if (!fresh) continue // eliminato nel frattempo
      try {
        const r = await analyzeImage(fresh.image, undefined, { category: fresh.category, type: fresh.type, denim: fresh.material === 'Denim' })
        if (await db.items.get(it.id)) await saveProfile(it.id, r.embedding, r.analysis)
      } catch (e) {
        // Tipicamente: offline la prima volta (modello non ancora scaricato). Riproverà al prossimo avvio.
        set({ error: (e as Error).message })
        break
      }
      set({ done: state.done + 1 })
    }
  } finally {
    running = false
    set({ running: false })
  }
}
