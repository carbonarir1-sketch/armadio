import Dexie, { type EntityTable } from 'dexie'
import type { Category, Season, Status } from '../lib/constants'

export interface Item {
  id: string
  createdAt: number
  updatedAt: number
  /** Immagine mostrata (scontornata o originale) */
  image: Blob
  /** Foto originale, tenuta solo se l'utente lo sceglie */
  original?: Blob
  /** Miniatura leggera per la griglia e per l'AI */
  thumb: Blob
  cutout: boolean
  name: string
  /** Tipo preciso (es. "dolcevita", "jeans"): vedi lib/garments.ts */
  type?: string
  category: Category
  colorPrimary: string
  colorSecondary?: string
  seasons: Season[]
  formality: number // 1–5
  material: string
  notes: string
  price?: number
  status: Status
  wearCount: number
  lastWorn?: string // YYYY-MM-DD
  /** Aggiunto in blocco e non ancora confermato: non viene usato dallo stylist */
  draft?: boolean
  /** In coda per scontorno/riconoscimento */
  processing?: 'queued'
  /** Tipo riconosciuto con sicurezza dalla foto: si può confermare in blocco */
  autoFilled?: boolean
  /** I 3 tipi più probabili secondo il riconoscimento (per sceglierli con un tocco) */
  suggest?: string[]
}

export interface WeatherSnapshot {
  tMin: number
  tMax: number
  precipProb: number
  precipSum: number
  wind: number
  code: number
  place?: string
}

export interface OutfitEntry {
  id: string
  date: string // YYYY-MM-DD
  createdAt: number
  itemIds: string[]
  /** Tipo di look (casual, smart, elegante, sportivo); i vecchi outfit hanno l'occasione */
  occasion: string
  mood: string
  weather?: WeatherSnapshot
  engine: 'regole' | 'ai' // 'ai' solo nei vecchi outfit
  reason: string
  /** 1 = like, -1 = dislike, 0 = neutro */
  rating: number
  /** true se "lo metto oggi" (finisce nel diario) */
  worn: boolean
}

export const db = new Dexie('atelier') as Dexie & {
  items: EntityTable<Item, 'id'>
  outfits: EntityTable<OutfitEntry, 'id'>
}

db.version(1).stores({
  items: 'id, category, status, colorPrimary, createdAt',
  outfits: 'id, date, createdAt, worn, rating',
})

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 12)

export const todayISO = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}

/** Chiede al browser di non cancellare i dati quando manca spazio */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    /* ignorato */
  }
}
