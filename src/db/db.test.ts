import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// La migrazione v1 → v2 non deve toccare capi e diario già presenti sul telefono.
describe('database: migrazione v1 → v2', () => {
  it('conserva capi e outfit e aggiunge le nuove tabelle', async () => {
    // 1. Un database "vecchio", esattamente come lo crea la versione pubblicata oggi
    const old = new Dexie('atelier')
    old.version(1).stores({ items: 'id, category, status, colorPrimary, createdAt', outfits: 'id, date, createdAt, worn, rating' })
    await old.open()
    await old.table('items').put({ id: 'a1', name: 'Maglione navy', category: 'maglia', status: 'pulito', colorPrimary: 'navy', createdAt: 1, image: new Blob(['x']), thumb: new Blob(['y']) })
    await old.table('outfits').put({ id: 'o1', date: '2026-12-01', createdAt: 1, itemIds: ['a1'], worn: true, rating: 1 })
    old.close()

    // 2. L'app nuova apre lo stesso database
    const { db } = await import('./db')
    await db.open()
    expect(db.verno).toBe(2)
    const it = await db.items.get('a1')
    expect(it?.name).toBe('Maglione navy')
    expect((await db.outfits.get('o1'))?.worn).toBe(true)
    expect(await db.profiles.count()).toBe(0)
    expect(await db.feedback.count()).toBe(0)
    expect(await db.meta.count()).toBe(0)
    db.close()
  })
})
