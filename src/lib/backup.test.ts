import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Item } from '../db/db'
import { exportBackup, importBackup } from './backup'

const png = (n: number) => new Blob([new Uint8Array([137, 80, 78, 71, n, n, n])], { type: 'image/png' })
const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id, createdAt: 1, updatedAt: 1, image: png(1), thumb: png(2), cutout: true, name: 'Camicia bianca', type: 'camicia',
  category: 'top', colorPrimary: 'bianco', seasons: [], formality: 4, material: 'Cotone', notes: '', status: 'pulito', wearCount: 3, ...extra,
})

async function wipe() {
  await db.open()
  await Promise.all([db.items.clear(), db.outfits.clear(), db.profiles.clear(), db.feedback.clear(), db.meta.clear()])
}

describe('backup', () => {
  beforeEach(wipe)

  it('v2 (.zip): esporta e reimporta tutto, foto e impronte comprese', async () => {
    const emb = new Float32Array(512).map((_, i) => Math.sin(i))
    await db.items.bulkPut([item('a'), item('b', { original: png(9), colorPrimary: 'navy' })])
    await db.outfits.put({ id: 'o', date: '2026-12-10', createdAt: 5, itemIds: ['a', 'b'], occasion: 'smart', mood: '', engine: 'regole', reason: 'x', rating: 1, worn: true })
    await db.profiles.put({ itemId: 'a', embedding: emb, model: 'Marqo/marqo-fashionCLIP@q8', analysisVersion: 1, updatedAt: 9 })
    await db.feedback.put({ id: 'f', at: 1, kind: 'like', itemIds: ['a'] })
    await db.meta.put({ key: 'engine', value: { v: 2 } })

    const { file, count } = await exportBackup()
    expect(count).toBe(2)
    expect(file.name.endsWith('.zip')).toBe(true)

    await wipe()
    const r = await importBackup(file)
    expect(r).toEqual({ items: 2, outfits: 1 })
    const b = await db.items.get('b')
    expect(b?.colorPrimary).toBe('navy')
    expect(new Uint8Array(await b!.original!.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 9, 9, 9]))
    expect(b!.image.type).toBe('image/png')
    const p = await db.profiles.get('a')
    expect(p?.embedding).toBeInstanceOf(Float32Array)
    expect(Array.from(p!.embedding!)).toEqual(Array.from(emb))
    expect((await db.feedback.get('f'))?.kind).toBe('like')
    expect((await db.meta.get('engine'))?.value).toEqual({ v: 2 })
  })

  it('v1 (.json dei backup vecchi): si importa ancora', async () => {
    const dataUrl = 'data:image/png;base64,' + btoa(String.fromCharCode(137, 80, 78, 71, 1))
    const old = {
      app: 'atelier', version: 1, exportedAt: '2026-12-08T10:00:00Z',
      items: [{ ...item('v'), image: dataUrl, thumb: dataUrl }],
      outfits: [{ id: 'o1', date: '2026-12-08', createdAt: 1, itemIds: ['v'], occasion: 'lavoro', mood: '', engine: 'regole', reason: '', rating: 0, worn: true }],
      settings: {},
    }
    const r = await importBackup(new Blob([JSON.stringify(old)], { type: 'application/json' }))
    expect(r).toEqual({ items: 1, outfits: 1 })
    expect((await db.items.get('v'))?.image.size).toBe(5)
  })

  it('rifiuta file che non sono backup di Atelier', async () => {
    await expect(importBackup(new Blob(['{"ciao":1}']))).rejects.toThrow('File non riconosciuto')
  })
})
