import { Zip, ZipDeflate, ZipPassThrough, strFromU8, strToU8, unzip } from 'fflate'
import { db, todayISO, type FeedbackEvent, type GarmentProfile, type Item, type MetaEntry, type OutfitEntry } from '../db/db'
import { dataURLToBlob } from './image'
import { getSetting, setSetting, type StylePrefs } from './settings'

// ————— Backup —————
// v2 (Atelier 2.0): un archivio .zip costruito a pezzi, un capo alla volta.
//   data.json            capi (senza foto), outfit, profili (senza impronte), feedback, meta, impostazioni
//   img/<id>/<campo>.ext foto dei capi così come sono (già compresse: non le ricomprimo)
//   emb/<id>.f32         impronte FashionCLIP (byte grezzi Float32)
// Niente base64 e niente stringa gigante in memoria: regge anche armadi grandi su iPhone.
// L'import riconosce ancora i vecchi backup .json (v1).

type BlobField = 'image' | 'thumb' | 'original'

interface BackupItemV2 extends Omit<Item, BlobField> {
  files: Partial<Record<BlobField, string>>
}
interface BackupDataV2 {
  app: 'atelier'
  version: 2
  exportedAt: string
  items: BackupItemV2[]
  outfits: OutfitEntry[]
  profiles: (Omit<GarmentProfile, 'embedding'> & { embeddingFile?: string })[]
  feedback: FeedbackEvent[]
  meta: MetaEntry[]
  settings: { stylePrefs?: StylePrefs }
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }

export async function exportBackup(onProgress?: (r: number) => void): Promise<{ file: File; count: number }> {
  const [items, outfits, profiles, feedback, meta] = await Promise.all([
    db.items.toArray(),
    db.outfits.toArray(),
    db.profiles.toArray(),
    db.feedback.toArray(),
    db.meta.toArray(),
  ])
  const chunks: Uint8Array[] = []
  let resolveDone!: () => void
  let rejectDone!: (e: Error) => void
  const done = new Promise<void>((res, rej) => ((resolveDone = res), (rejectDone = rej)))
  const zip = new Zip((err, chunk, final) => {
    if (err) return rejectDone(err)
    chunks.push(chunk)
    if (final) resolveDone()
  })
  const add = (name: string, data: Uint8Array, compress: boolean) => {
    const f = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name)
    zip.add(f)
    f.push(data, true)
  }

  const outItems: BackupItemV2[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const { image, thumb, original, ...rest } = it
    const files: BackupItemV2['files'] = {}
    for (const [field, blob] of [['image', image], ['thumb', thumb], ['original', original]] as [BlobField, Blob | undefined][]) {
      if (!blob || !blob.size) continue
      const path = `img/${it.id}/${field}.${EXT[blob.type] ?? 'png'}`
      add(path, new Uint8Array(await blob.arrayBuffer()), false)
      files[field] = path
    }
    outItems.push({ ...rest, files })
    onProgress?.((i + 1) / (items.length + 1))
  }
  const outProfiles = profiles.map(({ embedding, ...p }) => {
    if (!embedding) return p
    const path = `emb/${p.itemId}.f32`
    add(path, new Uint8Array(embedding.buffer, embedding.byteOffset, embedding.byteLength), true)
    return { ...p, embeddingFile: path }
  })
  const data: BackupDataV2 = {
    app: 'atelier',
    version: 2,
    exportedAt: new Date().toISOString(),
    items: outItems,
    outfits,
    profiles: outProfiles,
    feedback,
    meta,
    settings: { stylePrefs: getSetting('stylePrefs') },
  }
  add('data.json', strToU8(JSON.stringify(data)), true)
  zip.end()
  await done
  onProgress?.(1)
  const file = new File(chunks as BlobPart[], `atelier-backup-${todayISO()}.zip`, { type: 'application/zip' })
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

export async function importBackup(file: Blob): Promise<{ items: number; outfits: number }> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const isZip = head[0] === 0x50 && head[1] === 0x4b // "PK"
  return isZip ? importV2(new Uint8Array(await file.arrayBuffer())) : importV1(await file.text())
}

async function importV2(bytes: Uint8Array) {
  const files = await new Promise<Record<string, Uint8Array>>((res, rej) => unzip(bytes, (err, out) => (err ? rej(err) : res(out))))
  if (!files['data.json']) throw new Error('File non riconosciuto')
  const data = JSON.parse(strFromU8(files['data.json'])) as BackupDataV2
  if (data.app !== 'atelier' || data.version !== 2) throw new Error('File non riconosciuto')
  const items: Item[] = data.items.map(({ files: f, ...rest }) => {
    const blob = (path?: string) => {
      if (!path || !files[path]) return undefined
      const ext = path.split('.').pop() ?? 'png'
      return new Blob([files[path] as BlobPart], { type: MIME[ext] ?? 'image/png' })
    }
    return { ...rest, image: blob(f.image) ?? new Blob(), thumb: blob(f.thumb) ?? new Blob(), original: blob(f.original) } as Item
  })
  const profiles: GarmentProfile[] = data.profiles.map(({ embeddingFile, ...p }) => {
    const raw = embeddingFile ? files[embeddingFile] : undefined
    // slice() copia i byte in un buffer nuovo e allineato: Float32Array lo richiede
    return raw ? { ...p, embedding: new Float32Array(raw.slice().buffer) } : p
  })
  await db.transaction('rw', [db.items, db.outfits, db.profiles, db.feedback, db.meta], async () => {
    await db.items.bulkPut(items)
    await db.outfits.bulkPut(data.outfits ?? [])
    await db.profiles.bulkPut(profiles)
    await db.feedback.bulkPut(data.feedback ?? [])
    await db.meta.bulkPut(data.meta ?? [])
  })
  if (data.settings?.stylePrefs) setSetting('stylePrefs', data.settings.stylePrefs)
  return { items: items.length, outfits: data.outfits?.length ?? 0 }
}

// ——— Vecchi backup .json (v1): foto in base64 dentro il file ———
interface BackupItemV1 extends Omit<Item, BlobField> {
  image: string
  original?: string
  thumb: string
}
async function importV1(text: string) {
  const data = JSON.parse(text) as { app: string; items: BackupItemV1[]; outfits?: OutfitEntry[]; settings?: { stylePrefs?: StylePrefs } }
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
