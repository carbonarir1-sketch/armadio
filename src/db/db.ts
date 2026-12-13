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
  /** Temperatura percepita (Open-Meteo apparent_temperature) nella fascia oraria scelta */
  feelMin?: number
  feelMax?: number
  /** Umidità media % */
  humidity?: number
  /** Fascia oraria a cui si riferiscono i valori */
  window?: string
  /** live = appena scaricato, cache = ultima previsione salvata, manuale = inserito da te */
  source?: 'live' | 'cache' | 'manuale'
  /** Quando è stata scaricata la previsione (ms) */
  fetchedAt?: number
}

export interface OutfitEntry {
  id: string
  date: string // YYYY-MM-DD
  createdAt: number
  itemIds: string[]
  /** Tipo di look (casual, smart, elegante, sportivo); i vecchi outfit hanno l'occasione */
  occasion: string
  /** Tono scelto (auto, casual, smart, elegante, sportivo) */
  tone?: string
  mood: string
  weather?: WeatherSnapshot
  engine: 'regole' | 'ai' // 'ai' solo nei vecchi outfit
  /** Formula di look del motore 2.0 (es. "clean-minimal") */
  formula?: string
  reason: string
  /** 1 = like, -1 = dislike, 0 = neutro */
  rating: number
  /** true se "lo metto oggi" (finisce nel diario) */
  worn: boolean
}

// ————— Atelier 2.0 —————

/** Grado di sicurezza di un attributo riconosciuto: mai trattato come certezza */
export type Confidence = 'alta' | 'media' | 'bassa'
export interface AttributeValue {
  value: string | number
  confidence: Confidence
  /** "modello" = stima automatica; "manuale" = corretto da te (mai sovrascritto) */
  source: 'modello' | 'manuale'
}

/** Tutto ciò che l'app "capisce" di un capo. Si ricalcola quando cambia analysisVersion. */
export interface GarmentProfile {
  itemId: string
  /** Impronta FashionCLIP normalizzata (512 numeri) */
  embedding?: Float32Array
  /** Modello che ha prodotto l'impronta, es. "Marqo/marqo-fashionCLIP@q8" */
  model?: string
  /** Versione dell'analisi (vedi ANALYSIS_VERSION in src/intelligence) */
  analysisVersion: number
  updatedAt: number
  /** Attributi stimati (fase 2) */
  attributes?: Record<string, AttributeValue>
  /** Palette vera del capo (OKLab), con quote di superficie */
  palette?: import('../intelligence/color').PaletteColor[]
  colorStats?: import('../intelligence/color').ColorStats
  /** Misure della forma dallo scontorno */
  silhouette?: import('../intelligence/silhouette').SilhouetteMeasures
  /** Profilo di stile: quote relative (minimal, streetwear, sartoriale…) */
  styles?: Record<string, number>
  /** Formalità individuale, sportività, raffinatezza, presenza */
  scores?: import('../intelligence/profile').ProfileScores
  basis?: { category: string; type?: string }
}

/** Ogni interazione utile per imparare i gusti (fase 4). Gli eventi permettono di ricostruire il profilo. */
export interface FeedbackEvent {
  id: string
  at: number
  kind: 'like' | 'dislike' | 'worn' | 'saved' | 'skipped' | 'swapped' | 'compare' | 'thermal'
  itemIds?: string[]
  itemId?: string
  value?: number
  reason?: string
  context?: Record<string, unknown>
}

/** Piccolo archivio chiave → valore (versioni, stato dei modelli di apprendimento…) */
export interface MetaEntry {
  key: string
  value: unknown
}

export const db = new Dexie('atelier') as Dexie & {
  items: EntityTable<Item, 'id'>
  outfits: EntityTable<OutfitEntry, 'id'>
  profiles: EntityTable<GarmentProfile, 'itemId'>
  feedback: EntityTable<FeedbackEvent, 'id'>
  meta: EntityTable<MetaEntry, 'key'>
}

db.version(1).stores({
  items: 'id, category, status, colorPrimary, createdAt',
  outfits: 'id, date, createdAt, worn, rating',
})
// v2 (Atelier 2.0): solo aggiunte, nessun dato esistente viene modificato.
// Tolto l'indice "worn" (IndexedDB non indicizza i booleani: era inutile).
db.version(2).stores({
  items: 'id, category, status, colorPrimary, createdAt',
  outfits: 'id, date, createdAt, rating',
  profiles: 'itemId, analysisVersion',
  feedback: 'id, at, kind',
  meta: 'key',
})

/** Elimina un capo e tutto ciò che l'app sapeva di lui */
export async function deleteItem(id: string) {
  await db.transaction('rw', db.items, db.profiles, async () => {
    await db.items.delete(id)
    await db.profiles.delete(id)
  })
}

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
