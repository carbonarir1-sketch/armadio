import { useLiveQuery } from 'dexie-react-hooks'
import { Heart, RotateCcw, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { db, todayISO, uid, type Item, type OutfitEntry } from '../db/db'
import { LOOKS, categoryLabel, colorById } from '../lib/constants'
import { slotOf, sortPicks, type Pick } from '../lib/outfit'
import { occasionById } from '../engine/context'
import { weatherLabel } from '../lib/weather'
import { Collage } from '../components/Collage'
import { BlobImg, PageHeader, Sheet, ease, useToast } from '../components/ui'

// ————— Il diario: tutti i look che hai davvero indossato —————

const lookLabel = (id: string) => occasionById(id)?.label ?? LOOKS.find((l) => l.id === id)?.label ?? id.charAt(0).toUpperCase() + id.slice(1)
const picksOf = (e: OutfitEntry, items: Map<string, Item>): Pick[] =>
  sortPicks(e.itemIds.map((id) => items.get(id)).filter((x): x is Item => !!x).map((it) => ({ slot: slotOf(it.category), itemId: it.id })))
const dayLabel = (d: string) => new Date(d + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
const itemTitle = (it: Item) => it.name || `${categoryLabel(it.category)} ${colorById(it.colorPrimary)?.label.toLowerCase() ?? ''}`

export function Diary() {
  const outfits = useLiveQuery(async () => {
    const all = await db.outfits.orderBy('date').reverse().toArray()
    return all.filter((o) => o.worn).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  }, [])
  const items = useLiveQuery(() => db.items.toArray(), [])
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items])
  const [openId, setOpenId] = useState<string | null>(null)
  const [from, setFrom] = useState<DOMRect | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const open = outfits?.find((o) => o.id === openId)
  const close = () => setIsOpen(false)

  // Raggruppati per mese
  const months = useMemo(() => {
    const m = new Map<string, OutfitEntry[]>()
    for (const o of outfits ?? []) {
      const k = o.date.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), o])
    }
    return [...m]
  }, [outfits])

  return (
    <div style={{ paddingBottom: 'calc(var(--nav-space) + 40px)' }}>
      <PageHeader
        compact="Diario"
        kicker={outfits ? `${outfits.length} ${outfits.length === 1 ? 'look indossato' : 'look indossati'}` : '—'}
        title={
          <>
            Il diario
          </>
        }
      />

      {outfits && outfits.length === 0 && (
        <div className="px-6 pt-14 text-center">
          <div className="display text-[26px]">Ancora nessun look</div>
          <p className="mx-auto mt-4 max-w-[270px] text-[14px] leading-relaxed text-ink-2">
            Quando nello Stylist premi «Lo metto oggi», l’outfit finisce qui, giorno per giorno.
          </p>
        </div>
      )}

      {months.map(([month, list]) => (
        <section key={month} className="mt-8">
          <div className="flex items-baseline justify-between px-6">
            <h2 className="text-[20px] font-semibold tracking-[-0.02em] capitalize">
              {new Date(month + '-15').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}
            </h2>
            <span className="eyebrow">{list.length} look</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 px-4">
            {list.map((o, i) => (
              <motion.button
                key={o.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease, delay: Math.min(i, 8) * 0.04 }}
                whileTap={{ scale: 0.97 }}
                onClick={(e) => {
                  setFrom((e.currentTarget.firstElementChild as HTMLElement).getBoundingClientRect())
                  setOpenId(o.id)
                  setIsOpen(true)
                }}
                className="text-left"
              >
                <div className="pointer-events-none">
                  <Collage picks={picksOf(o, byId)} items={byId} still />
                </div>
                <div className="mt-2 flex items-center justify-between px-1">
                  <span className="text-[14px] font-medium capitalize">{dayLabel(o.date)}</span>
                  {o.rating > 0 && <Heart size={12} strokeWidth={1.5} className="fill-accent text-accent" />}
                </div>
                <div className="mt-0.5 px-1 text-[12px] text-muted">{lookLabel(o.occasion)}</div>
              </motion.button>
            ))}
          </div>
        </section>
      ))}

      <Sheet open={isOpen && !!open} onClose={close} origin={isOpen ? from : null}>
        {open && <Detail entry={open} items={byId} onClose={close} />}
      </Sheet>
    </div>
  )
}

function Detail({ entry, items, onClose }: { entry: OutfitEntry; items: Map<string, Item>; onClose: () => void }) {
  const toast = useToast()
  const picks = picksOf(entry, items)
  const missing = entry.itemIds.length - picks.length
  const today = todayISO()

  async function rate(v: 1 | -1) {
    await db.outfits.update(entry.id, { rating: entry.rating === v ? 0 : v })
  }

  /** Rimetto lo stesso look oggi: nuova pagina di diario */
  async function wearAgain() {
    const ids = picks.map((p) => p.itemId)
    await db.outfits.put({ ...entry, id: uid(), date: today, createdAt: Date.now(), itemIds: ids, rating: 0, worn: true })
    await db.transaction('rw', db.items, async () => {
      for (const id of ids) {
        const it = await db.items.get(id)
        if (it && it.lastWorn !== today) await db.items.update(id, { wearCount: it.wearCount + 1, lastWorn: today })
      }
    })
    toast('Rimesso oggi: è nel diario')
    onClose()
  }

  /** Tolgo dal diario e rimetto a posto i contatori dei capi */
  async function remove() {
    if (!confirm('Togliere questo look dal diario?')) return
    await db.transaction('rw', db.items, db.outfits, async () => {
      // Se l'avevi votato lo tengo per i gusti, solo non più "indossato"
      if (entry.rating) await db.outfits.update(entry.id, { worn: false })
      else await db.outfits.delete(entry.id)
      const others = (await db.outfits.toArray()).filter((o) => o.worn && o.id !== entry.id)
      for (const id of entry.itemIds) {
        const it = await db.items.get(id)
        if (!it) continue
        const last = others.filter((o) => o.itemIds.includes(id)).map((o) => o.date).sort().pop()
        await db.items.update(id, { wearCount: Math.max(0, it.wearCount - 1), lastWorn: last })
      }
    })
    toast('Tolto dal diario')
    onClose()
  }

  const w = entry.weather
  return (
    <div className="mx-auto flex h-full w-full max-w-lg flex-col">
      <div className="pt-safe flex items-center justify-between px-4">
        <button onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Chiudi">
          <X size={22} strokeWidth={1.25} />
        </button>
        <span className="text-[16px] font-semibold capitalize">
          {new Date(entry.date + 'T12:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
        <button onClick={remove} className="flex h-11 w-11 items-center justify-center text-accent" aria-label="Togli dal diario">
          <Trash2 size={19} strokeWidth={1.4} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pb-12">
        <div className="mt-2 px-3">
          <Collage picks={picks} items={items} still />
        </div>
        <div className="px-6">
          <div className="mt-5 flex items-center justify-between">
            <div className="text-[13px] text-ink-2">
              {lookLabel(entry.occasion)}
              {entry.mood && <span className="text-muted"> · {entry.mood}</span>}
              {w && (
                <span className="text-muted">
                  {' '}· {w.tMin}°–{w.tMax}° {weatherLabel(w.code).toLowerCase()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <RateBtn on={entry.rating < 0} onClick={() => rate(-1)} label="Non mi piace"><ThumbsDown size={17} strokeWidth={1.4} /></RateBtn>
              <RateBtn on={entry.rating > 0} onClick={() => rate(1)} label="Mi piace"><ThumbsUp size={17} strokeWidth={1.4} /></RateBtn>
            </div>
          </div>
          {entry.reason && <p className="mt-3 text-[16.5px] leading-relaxed text-ink-2">“{entry.reason}”</p>}

          <ol className="mt-6 space-y-2">
            {picks.map((p) => {
              const it = items.get(p.itemId)!
              return (
                <li key={p.itemId} className="flex items-center gap-3.5 rounded-[22px] bg-paper-2 p-2 pr-4">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-paper">
                    <BlobImg blob={it.thumb} className={`h-full w-full ${it.cutout ? 'object-contain' : 'object-cover'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] text-muted">{categoryLabel(it.category)}</div>
                    <div className="truncate text-[15.5px] font-medium">{itemTitle(it)}</div>
                  </div>
                  {it.status !== 'pulito' && <span className="text-[12px] text-muted">da lavare</span>}
                </li>
              )
            })}
          </ol>
          {missing > 0 && <p className="mt-3 text-[12.5px] text-muted">{missing === 1 ? 'Un capo non è più' : `${missing} capi non sono più`} nell’armadio.</p>}

          {entry.date !== today && picks.length > 0 && (
            <button onClick={wearAgain} className="btn-ink mt-7 w-full">
              <RotateCcw size={15} strokeWidth={1.5} /> Lo rimetto oggi
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function RateBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <motion.button
      whileTap={{ scale: 0.85 }}
      onClick={onClick}
      aria-label={label}
      className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-300 ${on ? 'bg-ink text-paper' : 'text-ink-2'}`}
    >
      {children}
    </motion.button>
  )
}
