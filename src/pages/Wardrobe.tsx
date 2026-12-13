import { useLiveQuery } from 'dexie-react-hooks'
import { Sparkles } from 'lucide-react'
import { confirmAutoFilled, useBatch } from '../lib/batch'
import { Check, SlidersHorizontal, Plus, WashingMachine } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { db, type Item } from '../db/db'
import { CATEGORIES, COLORS, STATUSES, categoryLabel, colorById, statusLabel, type Category, type Status } from '../lib/constants'
import { resolveType } from '../lib/garments'
import { useReanalysis } from '../intelligence/reanalyze'
import { BlobImg, Chip, ColorDot, PageHeader, ease, spring, useToast } from '../components/ui'

export function Wardrobe({ onAdd, onOpen }: { onAdd: () => void; onOpen: (id: string, from?: DOMRect) => void }) {
  const all = useLiveQuery(() => db.items.orderBy('createdAt').reverse().toArray(), [])
  const items = useMemo(() => all?.filter((i) => !i.draft), [all])
  const drafts = useMemo(() => (all ?? []).filter((i) => i.draft).reverse(), [all])
  const [cat, setCat] = useState<Category | 'tutto'>('tutto')
  const [color, setColor] = useState<string | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const [dirtyOnly, setDirtyOnly] = useState(false)
  const toast = useToast()

  const filtered = useMemo(
    () =>
      (items ?? []).filter(
        (it) =>
          (cat === 'tutto' || it.category === cat) &&
          (!color || it.colorPrimary === color || it.colorSecondary === color) &&
          (!status || it.status === status) &&
          (!dirtyOnly || it.status !== 'pulito'),
      ),
    [items, cat, color, status, dirtyOnly],
  )
  const usedColors = useMemo(() => {
    const s = new Set((items ?? []).flatMap((i) => [i.colorPrimary, i.colorSecondary].filter(Boolean) as string[]))
    return COLORS.filter((c) => s.has(c.id))
  }, [items])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const it of items ?? []) m.set(it.category, (m.get(it.category) ?? 0) + 1)
    return m
  }, [items])
  const dirty = (items ?? []).filter((i) => i.status !== 'pulito').length
  const activeFilters = (color ? 1 : 0) + (status ? 1 : 0)

  async function setClean(ids: string[]) {
    await db.items.bulkUpdate(ids.map((id) => ({ key: id, changes: { status: 'pulito' as const, updatedAt: Date.now() } })))
  }
  async function allClean() {
    const ids = (items ?? []).filter((i) => i.status !== 'pulito').map((i) => i.id)
    if (!confirm(ids.length === 1 ? 'Segnare il capo come pulito?' : `Segnare tutti i ${ids.length} capi come puliti?`)) return
    await setClean(ids)
    setDirtyOnly(false)
    toast('Tutto pulito e di nuovo nell’armadio')
  }

  return (
    <div style={{ paddingBottom: 'calc(var(--nav-space) + 90px)' }}>
      <PageHeader
        compact="Armadio"
        kicker={items ? `N° ${String(items.length).padStart(2, '0')} capi${dirty ? ` · ${dirty} da lavare` : ''}` : '—'}
        title={
          <>
            L’armadio
          </>
        }
      />

      {drafts.length > 0 && <DraftStrip drafts={drafts} onOpen={onOpen} />}
      <ReanalysisBanner />

      {/* Lavatrice veloce */}
      <AnimatePresence initial={false}>
        {(dirty > 0 || dirtyOnly) && (
          <motion.section
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease }}
            className="overflow-hidden"
          >
            <div className="panel mx-4 mt-5 flex items-center gap-3 py-2.5 pl-4 pr-2">
              <WashingMachine size={18} strokeWidth={1.3} className="shrink-0 text-ink-2" />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px]">{dirty ? `${dirty} ${dirty === 1 ? 'capo da lavare' : 'capi da lavare'}` : 'Tutto pulito'}</div>
                <button onClick={() => setDirtyOnly((v) => !v)} className="text-[12px] text-muted underline underline-offset-4">
                  {dirtyOnly ? 'Mostra tutto l’armadio' : 'Vedi quali'}
                </button>
              </div>
              {dirty > 0 && (
                <button onClick={allClean} className="btn-ink !h-10 !px-4 !text-[13px]">
                  Tutto pulito
                </button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Categorie: restano attaccate in alto mentre scorri */}
      <div className="sticky z-10 mt-4 bg-paper/85 py-2.5 backdrop-blur-xl" style={{ top: 'var(--top-bar)' }}>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
        <Chip on={cat === 'tutto'} onClick={() => setCat('tutto')}>Tutto</Chip>
        {CATEGORIES.filter((c) => counts.get(c.id)).map((c) => (
          <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>
            {c.plural} <span className="opacity-50">{counts.get(c.id)}</span>
          </Chip>
        ))}
        <button
          onClick={() => setShowFilters((v) => !v)}
          data-on={activeFilters > 0}
          className="chip"
          aria-label="Altri filtri"
        >
          <SlidersHorizontal size={14} strokeWidth={1.5} />
          {activeFilters ? activeFilters : null}
        </button>
      </div>
      </div>

      {/* Filtri colore / stato */}
      <AnimatePresence initial={false}>
        {showFilters && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease }}
            className="overflow-hidden"
          >
            <div className="px-6 pt-5">
              <div className="eyebrow mb-3">Colore</div>
              <div className="flex flex-wrap gap-2.5">
                {usedColors.map((c) => (
                  <button key={c.id} onClick={() => setColor(color === c.id ? null : c.id)} className="p-1" aria-label={c.label}>
                    <ColorDot id={c.id} size={24} ring={color === c.id} />
                  </button>
                ))}
                {!usedColors.length && <span className="text-[13px] text-muted">Nessun colore ancora</span>}
              </div>
              <div className="eyebrow mb-3 mt-5">Stato</div>
              <div className="flex flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <Chip key={s.id} on={status === s.id} onClick={() => setStatus(status === s.id ? null : s.id)}>
                    {s.label}
                  </Chip>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Griglia catalogo */}
      {all && all.length === 0 ? (
        <EmptyState onAdd={onAdd} />
      ) : (
        <motion.div layout className="mt-3 grid grid-cols-3 gap-x-2.5 gap-y-5 px-4">
          <AnimatePresence mode="popLayout">
            {filtered.map((it, i) => (
              <ItemCard key={it.id} item={it} index={i} onClick={(r) => onOpen(it.id, r)} onClean={() => setClean([it.id])} />
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      {items && items.length > 0 && filtered.length === 0 && (
        <p className="mt-16 text-center text-[15px] text-muted">Nessun capo con questi filtri.</p>
      )}

      {/* Pulsante aggiungi: in basso a destra, raggiungibile col pollice */}
      <motion.button
        whileTap={{ scale: 0.92 }}
        onClick={onAdd}
        className="fixed right-5 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-ink text-paper shadow-[var(--shadow-float)]"
        style={{ bottom: 'calc(var(--nav-space) + 12px)' }}
        aria-label="Aggiungi capo"
      >
        <Plus size={26} strokeWidth={1.25} />
      </motion.button>
    </div>
  )
}

/** Capi aggiunti in blocco: in lavorazione o da confermare */
function DraftStrip({ drafts, onOpen }: { drafts: Item[]; onOpen: (id: string) => void }) {
  const batch = useBatch()
  const toast = useToast()
  const ready = drafts.filter((d) => !d.processing)
  const auto = ready.filter((d) => d.autoFilled)
  const first = ready[0]
  return (
    <section className="panel mx-4 mt-6 py-5">
      <div className="flex items-baseline justify-between px-5">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          Da controllare <span className="text-muted">{drafts.length}</span>
        </h2>
        {auto.length > 0 && !batch.running && (
          <button
            className="text-[13px] font-medium text-ink-2 underline underline-offset-4"
            onClick={async () => {
              if (!confirm(`Confermare i ${auto.length} capi riconosciuti in automatico senza controllarli uno per uno?`)) return
              const n = await confirmAutoFilled()
              toast(`${n} capi aggiunti all’armadio`)
            }}
          >
            Conferma tutti
          </button>
        )}
      </div>

      {batch.running && (
        <div className="mt-3 px-5">
          <div className="flex justify-between text-[12.5px] text-ink-2">
            <span>{batch.label}</span>
            <span className="text-muted">ne mancano {batch.remaining}</span>
          </div>
          <div className="mt-2 h-px w-full bg-line">
            <motion.div className="h-px bg-ink" animate={{ width: `${Math.max(4, batch.ratio * 100)}%` }} transition={{ duration: 0.4 }} />
          </div>
          <p className="mt-2 text-[11.5px] text-muted">Tieni l’app aperta: lavoro una foto alla volta.</p>
        </div>
      )}

      <div className="no-scrollbar mt-4 flex gap-3 overflow-x-auto px-5">
        {drafts.map((d) => (
          <button
            key={d.id}
            disabled={!!d.processing}
            onClick={() => onOpen(d.id)}
            className="w-[92px] shrink-0 text-left disabled:cursor-default"
          >
            <div className={`relative aspect-[4/5] overflow-hidden rounded-2xl ${d.cutout ? 'bg-paper' : 'bg-paper'}`}>
              <BlobImg blob={d.thumb} className={`h-full w-full ${d.cutout ? 'lift object-contain p-2' : 'object-cover'} ${d.processing ? 'opacity-40' : ''}`} />
              {d.processing && <div className="shimmer absolute inset-0 opacity-50" />}
              {d.autoFilled && !d.processing && (
                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-paper/90">
                  <Sparkles size={10} strokeWidth={1.6} className="text-accent" />
                </span>
              )}
            </div>
            <div className="mt-1.5 truncate text-[11.5px] text-ink-2">{d.processing ? 'In lavorazione…' : d.name || 'Da completare'}</div>
          </button>
        ))}
      </div>

      {first && (
        <div className="mt-4 px-5">
          <button className="btn-ink w-full" onClick={() => onOpen(first.id)}>
            Controlla uno per uno
          </button>
        </div>
      )}
    </section>
  )
}

function ItemCard({ item, index, onClick, onClean }: { item: Item; index: number; onClick: (from: DOMRect) => void; onClean: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ ...spring, delay: Math.min(index, 12) * 0.02 }}
      className="relative"
    >
      <motion.button whileTap={{ scale: 0.96 }} transition={spring} onClick={() => ref.current && onClick(ref.current.getBoundingClientRect())} className="w-full text-left">
        <div ref={ref} className={`relative aspect-[4/5] overflow-hidden rounded-[18px] ${item.cutout ? 'bg-card' : 'bg-paper-2'}`}>
          <BlobImg
            blob={item.thumb}
            className={`h-full w-full ${item.cutout ? 'lift object-contain p-3' : 'object-cover'} ${item.status !== 'pulito' ? 'opacity-40 grayscale-[40%]' : ''}`}
          />
          {item.status !== 'pulito' && (
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-paper/90 px-2 py-0.5 text-[10.5px] font-medium text-ink-2 backdrop-blur">
              {statusLabel(item.status)}
            </span>
          )}
        </div>
        <div className="mt-1.5 truncate px-0.5 text-[13px] font-medium leading-tight">
          {item.name || colorById(item.colorPrimary)?.label || 'Senza nome'}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 px-0.5">
          <ColorDot id={item.colorPrimary} size={8} />
          <span className="truncate text-[11.5px] text-muted">{resolveType(item)?.label ?? categoryLabel(item.category)}</span>
        </div>
      </motion.button>
      {/* Un tocco e torna pulito */}
      {item.status !== 'pulito' && (
        <motion.button
          whileTap={{ scale: 0.85 }}
          onClick={onClean}
          aria-label="Segna come pulito"
          className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ink text-paper shadow"
        >
          <Check size={15} strokeWidth={1.9} />
        </motion.button>
      )}
    </motion.div>
  )
}

/** Avanzamento dell'analisi dei capi (impronte, colori, attributi), che gira in background */
function ReanalysisBanner() {
  const r = useReanalysis()
  if (!r.running || !r.total) return null
  return (
    <div className="panel mx-4 mt-5 px-4 py-3">
      <div className="flex justify-between text-[12.5px] text-ink-2">
        <span>Studio i tuoi capi: colori, forme, stile…</span>
        <span className="text-muted">
          {r.done} di {r.total}
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper">
        <motion.div className="h-1 rounded-full bg-ink" animate={{ width: `${Math.max(4, (r.done / r.total) * 100)}%` }} transition={{ duration: 0.4 }} />
      </div>
    </div>
  )
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="px-6 pt-16 text-center">
      <div className="display text-[28px]">Il tuo armadio è vuoto</div>
      <p className="mx-auto mt-4 max-w-[260px] text-[14px] leading-relaxed text-ink-2">
        Fotografa il primo capo: lo scontorno, ne leggo il colore e lo archivio qui, come in un catalogo.
      </p>
      <button className="btn-ink mt-8" onClick={onAdd}>
        Aggiungi il primo capo
      </button>
    </div>
  )
}
