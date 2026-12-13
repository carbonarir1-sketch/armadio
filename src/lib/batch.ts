import { useSyncExternalStore } from 'react'
import { db, uid, type Item } from '../db/db'
import { guessColor, removeBackgroundLocal, resizeBlob } from './image'
import { CONFIDENT, analyzeGarment, autoName } from './recognize'
import { saveProfile } from '../intelligence/clip'

// ————— Aggiunta multipla —————
// Ogni foto diventa subito una bozza salvata nel database (così non si perde nulla
// se l'app viene chiusa). Poi le bozze vengono lavorate una alla volta:
// scontorno + colore + riconoscimento del tipo, tutto sul telefono.

export interface BatchState {
  running: boolean
  remaining: number
  label: string
  ratio: number
}

let state: BatchState = { running: false, remaining: 0, label: '', ratio: 0 }
const listeners = new Set<() => void>()
const set = (patch: Partial<BatchState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function useBatch() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}

/** Salva le foto come bozze e avvia l'elaborazione */
export async function enqueuePhotos(files: File[], onSaved?: (n: number) => void) {
  let n = 0
  for (const f of files) {
    try {
      const photo = await resizeBlob(f, 1600, { quality: 0.9 })
      const thumb = await resizeBlob(photo, 520, { quality: 0.85 })
      const now = Date.now()
      await db.items.put({
        id: uid(), createdAt: now + n, updatedAt: now,
        image: photo, original: photo, thumb, cutout: false,
        name: '', category: 'top', colorPrimary: 'nero', seasons: [], formality: 3,
        material: '', notes: '', status: 'pulito', wearCount: 0,
        draft: true, processing: 'queued',
      })
      n++
      onSaved?.(n)
    } catch (e) {
      console.error('Foto non leggibile', e)
    }
  }
  runBatch()
  return n
}

let running = false

/** Elabora la coda (riprende da sola anche dopo una chiusura dell'app) */
export async function runBatch() {
  if (running) return
  running = true
  // Tiene lo schermo acceso mentre lavora: in background il telefono rallenta tutto
  let lock: WakeLockSentinel | null = null
  try {
    lock = (await navigator.wakeLock?.request('screen')) ?? null
  } catch {
    /* non supportato */
  }
  try {
    for (;;) {
      const queue = (await db.items.toArray())
        .filter((i) => i.processing === 'queued')
        .sort((a, b) => a.createdAt - b.createdAt)
      if (!queue.length) break
      set({ running: true, remaining: queue.length, label: 'Preparo…', ratio: 0 })
      await processOne(queue[0])
    }
  } finally {
    running = false
    lock?.release().catch(() => {})
    set({ running: false, remaining: 0, label: '', ratio: 0 })
  }
}

async function processOne(it: Item) {
  const src = it.original ?? it.image
  let cut: Blob | undefined
  try {
    cut = await removeBackgroundLocal(src, (label, ratio) => set({ label, ratio }))
  } catch (e) {
    console.error('Scontorno non riuscito', e)
  }
  const patch: Partial<Item> = { processing: undefined, updatedAt: Date.now() }
  if (cut) {
    patch.image = cut
    patch.cutout = true
    patch.thumb = await resizeBlob(cut, 520, { alpha: true, quality: 0.86 })
  }
  const color = await guessColor(cut ?? src).catch(() => undefined)
  if (color) patch.colorPrimary = color

  // Riconoscimento del tipo, sul telefono
  set({ label: 'Riconosco il tipo di capo…', ratio: 0 })
  try {
    const { guesses, embedding, analysis } = await analyzeGarment(cut ?? src, (r) => set({ label: 'Scarico il modello dei capi (solo la prima volta)…', ratio: r }))
    if (await db.items.get(it.id)) await saveProfile(it.id, embedding, analysis)
    const best = guesses[0]
    if (best) {
      const t = best.type
      Object.assign(patch, {
        type: t.id,
        category: t.category,
        formality: t.formality,
        material: t.material ?? '',
        seasons: t.seasons ?? [],
        name: autoName(t, color),
        suggest: guesses.map((g) => g.type.id),
        autoFilled: best.p >= CONFIDENT,
      })
    }
  } catch (e) {
    console.error('Riconoscimento non riuscito', e)
  }
  // L'utente potrebbe averla eliminata nel frattempo
  if (await db.items.get(it.id)) await db.items.update(it.id, patch)
}

/** Conferma in un colpo le bozze riconosciute con sicurezza */
export async function confirmAutoFilled(): Promise<number> {
  const ready = (await db.items.toArray()).filter((i) => i.draft && !i.processing && i.autoFilled)
  await db.transaction('rw', db.items, async () => {
    for (const i of ready) await db.items.update(i.id, { draft: false, autoFilled: false, suggest: undefined, original: undefined })
  })
  return ready.length
}

/** Prossima bozza pronta da controllare */
export async function nextDraftId(excludeId?: string): Promise<string | undefined> {
  const list = (await db.items.toArray())
    .filter((i) => i.draft && !i.processing && i.id !== excludeId)
    .sort((a, b) => a.createdAt - b.createdAt)
  return list[0]?.id
}
