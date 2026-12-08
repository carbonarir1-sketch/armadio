import { db, todayISO, type Item, type OutfitEntry } from '../db/db'
import { blobToDataURL, dataURLToBlob } from './image'
import { getSetting, setSetting, type StylePrefs } from './settings'

// Un unico file .json con dati + foto (codificate in base64).

interface BackupItem extends Omit<Item, 'image' | 'original' | 'thumb'> {
  image: string
  original?: string
  thumb: string
}
interface BackupFile {
  app: 'atelier'
  version: 1
  exportedAt: string
  items: BackupItem[]
  outfits: OutfitEntry[]
  settings: { stylePrefs?: StylePrefs }
}

export async function exportBackup(onProgress?: (r: number) => void): Promise<{ file: File; count: number }> {
  const items = await db.items.toArray()
  const out: BackupItem[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    out.push({
      ...it,
      image: await blobToDataURL(it.image),
      thumb: await blobToDataURL(it.thumb),
      original: it.original ? await blobToDataURL(it.original) : undefined,
    })
    onProgress?.((i + 1) / items.length)
  }
  const data: BackupFile = {
    app: 'atelier',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: out,
    outfits: await db.outfits.toArray(),
    settings: { stylePrefs: getSetting('stylePrefs') },
  }
  const file = new File([JSON.stringify(data)], `atelier-backup-${todayISO()}.json`, { type: 'application/json' })
  return { file, count: items.length }
}

/** Salva il file: sul telefono apre il menu Condividi (→ "Salva su File"/Drive), altrimenti scarica */
export async function saveFile(file: File) {
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export async function importBackup(file: File): Promise<{ items: number; outfits: number }> {
  const data = JSON.parse(await file.text()) as BackupFile
  if (data.app !== 'atelier' || !Array.isArray(data.items)) throw new Error('File non riconosciuto')
  const items: Item[] = []
  for (const b of data.items) {
    items.push({
      ...b,
      image: await dataURLToBlob(b.image),
      thumb: await dataURLToBlob(b.thumb),
      original: b.original ? await dataURLToBlob(b.original) : undefined,
    })
  }
  await db.transaction('rw', db.items, db.outfits, async () => {
    await db.items.bulkPut(items)
    await db.outfits.bulkPut(data.outfits ?? [])
  })
  if (data.settings?.stylePrefs) setSetting('stylePrefs', data.settings.stylePrefs)
  return { items: items.length, outfits: data.outfits?.length ?? 0 }
}
