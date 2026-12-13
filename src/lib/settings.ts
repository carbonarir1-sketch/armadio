import { useCallback, useState, useSyncExternalStore } from 'react'

// Impostazioni salvate solo sul dispositivo (localStorage).

export type StyleId = 'classico' | 'minimal' | 'casual' | 'sportivo' | 'audace'

export interface StylePrefs {
  style: StyleId | null
  favColors: string[]
  avoidColors: string[]
}

export interface Settings {
  stylePrefs: StylePrefs
  place: { lat: number; lon: number; name?: string } | null
}

const DEFAULTS: Settings = {
  stylePrefs: { style: null, favColors: [], avoidColors: [] },
  place: null,
}

const key = (k: keyof Settings) => `atelier.${k}`
const listeners = new Set<() => void>()
const cache = new Map<string, unknown>()

export function getSetting<K extends keyof Settings>(k: K): Settings[K] {
  if (cache.has(k)) return cache.get(k) as Settings[K]
  let v: Settings[K] = DEFAULTS[k]
  try {
    const raw = localStorage.getItem(key(k))
    if (raw != null) v = JSON.parse(raw) as Settings[K]
  } catch {
    /* valore di default */
  }
  cache.set(k, v)
  return v
}

export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  cache.set(k, v)
  localStorage.setItem(key(k), JSON.stringify(v))
  listeners.forEach((l) => l())
}

export function useSetting<K extends keyof Settings>(k: K): [Settings[K], (v: Settings[K]) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => getSetting(k),
  )
  const set = useCallback((nv: Settings[K]) => setSetting(k, nv), [k])
  return [v, set]
}

/** Pulizia delle vecchie impostazioni della modalità AI (chiave API ecc.) */
export function cleanupLegacySettings() {
  ;['atelier.apiKey', 'atelier.aiEnabled', 'atelier.aiThumbs', 'atelier.preferences', 'atelier.theme'].forEach((k) => localStorage.removeItem(k))
}

/** Piccolo valore ricordato sul telefono (localStorage), per scelte dell'interfaccia */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw != null ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (nv: T) => {
      setV(nv)
      localStorage.setItem(key, JSON.stringify(nv))
    },
    [key],
  )
  return [v, set]
}
