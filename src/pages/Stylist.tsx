import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CloudRain, LocateFixed, MapPin, Plus, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, WashingMachine, Wind, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db, todayISO, uid, type Item, type OutfitEntry, type WeatherSnapshot } from '../db/db'
import { CATEGORIES, LOOKS, categoryLabel, colorById, lookById, type Category, type Look } from '../lib/constants'
import { MOODS, MOOD_CLASH, SLOT_LABEL, generateRules, slotOf, swapRules, type OutfitResult, type Slot } from '../lib/outfit'
import { useSetting } from '../lib/settings'
import { cachedWeather, fetchWeather, getPosition, isRainy, isWindy, searchCity, weatherLabel, type Place } from '../lib/weather'
import { Collage } from '../components/Collage'
import { BlobImg, Chip, Sheet, ease, useToast } from '../components/ui'

type WState = 'idle' | 'loading' | 'ok' | 'error'

// Ultime proposte (anche dopo aver chiuso l'app): servono a non ripetersi a ogni "Rigenera"
const RECENT_KEY = 'atelier.recentLooks'
function readRecent(): string[][] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as { t: number; ids: string[] }[]
    return list.filter((x) => Date.now() - x.t < 36 * 3600_000).map((x) => x.ids)
  } catch {
    return []
  }
}
function pushRecent(ids: string[]) {
  const now = Date.now()
  let list: { t: number; ids: string[] }[] = []
  try {
    list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
  } catch {
    /* lista vuota */
  }
  list = [{ t: now, ids }, ...list.filter((x) => now - x.t < 36 * 3600_000)].slice(0, 10)
  localStorage.setItem(RECENT_KEY, JSON.stringify(list))
}

export function Stylist({ anchorId, onAnchor }: { anchorId: string | null; onAnchor: (id: string | null) => void }) {
  const toast = useToast()
  const items = useLiveQuery(() => db.items.toArray(), [])
  const [place, setPlace] = useSetting('place')
  const [prefs] = useSetting('stylePrefs')
  // Storico per i gusti e l'anti-ripetizione
  const history = useLiveQuery(() => db.outfits.orderBy('createdAt').reverse().limit(300).toArray(), [])
  const [weather, setWeather] = useState<WeatherSnapshot | null>(cachedWeather())
  const [wState, setWState] = useState<WState>('idle')
  const [wError, setWError] = useState('')
  const [cityOpen, setCityOpen] = useState(false)
  const [occasion, setOccasionState] = useState<Look>(() => lookById(localStorage.getItem('atelier.look') ?? 'casual').id)
  const setOccasion = (l: Look) => {
    setOccasionState(l)
    localStorage.setItem('atelier.look', l)
  }
  const [moods, setMoods] = useState<string[]>([])
  const [result, setResult] = useState<OutfitResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [entryId, setEntryId] = useState(uid())
  const [rating, setRating] = useState(0)
  const [worn, setWorn] = useState(false)
  const [washed, setWashed] = useState(false)
  const [seen, setSeen] = useState<Record<string, Set<string>>>({})
  const [picker, setPicker] = useState(false)
  const resultRef = useRef<HTMLDivElement>(null)

  const today = todayISO()
  const clean = useMemo(() => (items ?? []).filter((i) => i.status === 'pulito' && !i.draft), [items])
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items])
  const anchor = anchorId ? byId.get(anchorId) : undefined
  const mood = moods.join(' ')
  const input = { items: clean, weather, occasion, mood, history: history ?? [], prefs, anchor }

  async function loadWeather(p?: Place | null) {
    setWState('loading')
    setWError('')
    try {
      const target = p ?? (await getPosition())
      const w = await fetchWeather(target)
      setWeather(w)
      setWState('ok')
    } catch (e) {
      setWState('error')
      setWError((e as Error).message)
    }
  }

  useEffect(() => {
    loadWeather(place)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Arrivo dalla scheda di un capo ("Crea un look con questo"): compongo subito
  const lastAnchor = useRef<string | null>(null)
  useEffect(() => {
    if (!anchorId || !items || !history || lastAnchor.current === anchorId) return
    lastAnchor.current = anchorId
    generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorId, items, history])

  function newOutfit(r: OutfitResult) {
    setResult(r)
    setEntryId(uid())
    setRating(0)
    setWorn(false)
    setWashed(false)
  }

  async function generate() {
    if (!clean.length && !anchor) return toast('Nessun capo pulito nell’armadio')
    setBusy(true)
    setSeen({})
    try {
      await new Promise((r) => setTimeout(r, 350)) // piccola pausa: la transizione respira
      const r = generateRules({ ...input, items: clean.filter((i) => i.id !== anchor?.id), recent: readRecent() }, today)
      pushRecent(r.picks.map((p) => p.itemId))
      newOutfit(r)
      // Porta l'outfit in vista se è sotto la piega
      requestAnimationFrame(() => {
        const el = resultRef.current
        if (el && el.getBoundingClientRect().top > window.innerHeight * 0.55) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    } finally {
      setBusy(false)
    }
  }

  function swap(slot: Slot) {
    if (!result) return
    // Cambiare il capo di partenza vuol dire lasciarlo andare
    if (anchor && slotOf(anchor.category) === slot) onAnchor(null)
    const cur = result.picks.find((p) => p.slot === slot)?.itemId
    const ex = new Set(seen[slot] ?? [])
    if (cur) ex.add(cur)
    const picks = swapRules({ ...input, recent: readRecent() }, result.picks, slot, ex, today)
    setSeen((s) => ({ ...s, [slot]: ex }))
    newOutfit({ ...result, picks, reason: result.reason })
  }

  function toggleMood(id: string) {
    setMoods((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m.filter((x) => !(MOOD_CLASH[id] ?? []).includes(x)), id]))
  }

  async function saveEntry(patch: Partial<OutfitEntry>) {
    if (!result) return
    const prev = await db.outfits.get(entryId)
    const entry: OutfitEntry = {
      id: entryId,
      date: today,
      createdAt: prev?.createdAt ?? Date.now(),
      itemIds: result.picks.map((p) => p.itemId),
      occasion,
      mood,
      weather: weather ?? undefined,
      engine: result.engine,
      reason: result.reason,
      rating: prev?.rating ?? 0,
      worn: prev?.worn ?? false,
      ...patch,
    }
    await db.outfits.put(entry)
  }

  async function rate(v: 1 | -1) {
    const nv = rating === v ? 0 : v
    setRating(nv)
    await saveEntry({ rating: nv })
    if (nv) toast(nv > 0 ? 'Segnato tra i preferiti' : 'Ok, ne terrò conto')
  }

  async function wearToday() {
    if (!result || worn) return
    setWorn(true)
    await saveEntry({ worn: true })
    await db.transaction('rw', db.items, async () => {
      for (const p of result.picks) {
        const it = await db.items.get(p.itemId)
        if (it && it.lastWorn !== today) await db.items.update(it.id, { wearCount: it.wearCount + 1, lastWorn: today })
      }
    })
    toast('Salvato nel diario di oggi')
  }

  async function wash(ids: string[]) {
    await db.items.bulkUpdate(ids.map((id) => ({ key: id, changes: { status: 'lavatrice' as const, updatedAt: Date.now() } })))
    setWashed(true)
    toast(ids.length === 1 ? '1 capo in lavatrice' : `${ids.length} capi in lavatrice`)
  }

  const learned = (history ?? []).filter((h) => h.rating !== 0).length
  const dateLabel = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="pb-48">
      <header className="pt-safe px-6">
        <div className="flex items-center justify-between pt-4">
          <span className="eyebrow">{dateLabel}</span>
          {learned > 0 && (
            <span className="eyebrow flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Gusti da {learned} {learned === 1 ? 'voto' : 'voti'}
            </span>
          )}
        </div>
        <h1 className="display mt-2 text-[40px]">
          Cosa <em className="italic">indosso</em> oggi?
        </h1>
      </header>

      {/* Meteo in una riga */}
      <section className="mx-6 mt-5 border-y border-line py-3">
        <div className="flex items-center gap-3">
          {weather ? (
            <div className="flex shrink-0 items-baseline gap-1.5">
              <span className="display text-[28px]">{weather.tMax}°</span>
              <span className="font-serif text-[16px] text-muted">{weather.tMin}°</span>
            </div>
          ) : wState === 'error' ? null : (
            <div className="shimmer h-7 w-16 shrink-0" />
          )}
          <div className="min-w-0 flex-1 text-[12.5px] leading-tight text-ink-2">
            <div className="truncate">{weather ? weatherLabel(weather.code) : wState === 'error' ? 'Meteo non disponibile' : 'Leggo il meteo…'}</div>
            {weather && (isRainy(weather) || isWindy(weather) || weather.precipProb >= 20) && (
              <div className="mt-0.5 flex items-center gap-2.5 text-muted">
                <span className={`flex items-center gap-1 ${isRainy(weather) ? 'text-accent' : ''}`}>
                  <CloudRain size={12} strokeWidth={1.5} /> {weather.precipProb}%
                </span>
                {isWindy(weather) && (
                  <span className="flex items-center gap-1 text-accent">
                    <Wind size={12} strokeWidth={1.5} /> {weather.wind} km/h
                  </span>
                )}
              </div>
            )}
          </div>
          <button onClick={() => setCityOpen((v) => !v)} className="flex shrink-0 items-center gap-1 text-[12px] text-muted">
            <MapPin size={12} strokeWidth={1.5} />
            <span className="max-w-[110px] truncate underline underline-offset-4">
              {place?.name ?? weather?.place ?? (wState === 'error' ? 'Scegli città' : 'Qui')}
            </span>
          </button>
        </div>
        {!weather && wState === 'error' && <p className="mt-1.5 text-[11.5px] text-muted">{wError}</p>}
        <AnimatePresence initial={false}>
          {cityOpen && (
            <CityPicker
              onPick={(p) => {
                setPlace(p)
                setCityOpen(false)
                loadWeather(p)
              }}
              onGps={() => {
                setPlace(null)
                setCityOpen(false)
                loadWeather(null)
              }}
            />
          )}
        </AnimatePresence>
      </section>

      {/* Look, mood e capo di partenza */}
      <section className="mt-5">
        <div className="eyebrow px-6">Che look?</div>
        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto px-6">
          {LOOKS.map((o) => (
            <Chip key={o.id} on={occasion === o.id} onClick={() => setOccasion(o.id)}>{o.label}</Chip>
          ))}
        </div>
        <div className="eyebrow mt-4 px-6">Mood <span className="normal-case tracking-normal">· facoltativo</span></div>
        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto px-6">
          {MOODS.map((m) => (
            <Chip key={m.id} on={moods.includes(m.id)} onClick={() => toggleMood(m.id)} className="!h-8 !text-[12.5px]">{m.label}</Chip>
          ))}
        </div>
        <div className="mt-4 px-6">
          {anchor ? (
            <div className="flex items-center gap-3 rounded-full border border-ink py-1 pl-1 pr-2">
              <div className={`h-9 w-9 shrink-0 overflow-hidden rounded-full ${anchor.cutout ? 'bg-card' : 'bg-paper-2'}`}>
                <BlobImg blob={anchor.thumb} className={`h-full w-full ${anchor.cutout ? 'object-contain p-1' : 'object-cover'}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="eyebrow !text-[9.5px]">Parto da</div>
                <div className="truncate text-[13.5px]">{itemTitle(anchor)}</div>
              </div>
              <button onClick={() => onAnchor(null)} className="flex h-8 w-8 items-center justify-center rounded-full" aria-label="Togli il capo di partenza">
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          ) : (
            <button onClick={() => setPicker(true)} className="flex items-center gap-2 text-[13px] text-ink-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-ink-2/50">
                <Plus size={14} strokeWidth={1.5} />
              </span>
              Parti da un capo che vuoi mettere
            </button>
          )}
        </div>
      </section>

      {/* Risultato */}
      <div ref={resultRef} className="scroll-mt-4" />
      <AnimatePresence mode="wait">
        {result && (
          <motion.section
            key="result"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease }}
            className="mt-6"
          >
            <div className="px-3">
              <Collage picks={result.picks} items={byId} onTap={swap} />
            </div>

            <div className="px-6">
              <div className="mt-6 flex items-center justify-between">
                <span className="eyebrow">Nota dello stylist</span>
                <div className="flex items-center gap-1">
                  <IconBtn on={rating < 0} onClick={() => rate(-1)} label="Non mi piace"><ThumbsDown size={18} strokeWidth={1.4} /></IconBtn>
                  <IconBtn on={rating > 0} onClick={() => rate(1)} label="Mi piace"><ThumbsUp size={18} strokeWidth={1.4} /></IconBtn>
                </div>
              </div>
              <p className="mt-3 font-serif text-[21px] italic leading-snug">“{result.reason}”</p>
              {result.missing.length > 0 && (
                <p className="mt-3 text-[12.5px] text-muted">
                  Manca qualcosa di pulito per: {result.missing.map((s) => SLOT_LABEL[s].toLowerCase()).join(', ')}.
                </p>
              )}

              {/* Elenco capi con "cambia" */}
              <ol className="mt-7 border-t border-line">
                {result.picks.map((p, i) => {
                  const it = byId.get(p.itemId)
                  if (!it) return null
                  return <PickRow key={p.slot} n={i + 1} item={it} slot={p.slot} pinned={it.id === anchor?.id} onSwap={() => swap(p.slot)} />
                })}
              </ol>

              <button onClick={wearToday} disabled={worn} className={`mt-7 w-full ${worn ? 'btn-ghost' : 'btn-accent'}`}>
                {worn ? (
                  <>
                    <Check size={16} strokeWidth={1.75} /> Nel diario di oggi
                  </>
                ) : (
                  'Lo metto oggi'
                )}
              </button>

              <AnimatePresence initial={false}>
                {worn && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} transition={{ duration: 0.5, ease }} className="overflow-hidden">
                    <Laundry items={result.picks.map((p) => byId.get(p.itemId)).filter((x): x is Item => !!x)} done={washed} onWash={wash} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {!result && items && clean.length === 0 && (
        <p className="mx-6 mt-10 font-serif text-[19px] italic text-muted">
          {items.length ? 'Tutto in lavatrice? Segna qualche capo come pulito.' : 'Aggiungi qualche capo nell’armadio e torno a vestirti.'}
        </p>
      )}

      {/* CTA fissa in basso, a portata di pollice */}
      <div className="fixed inset-x-0 bottom-[calc(56px+max(env(safe-area-inset-bottom),10px))] z-20 bg-gradient-to-t from-paper via-paper/90 to-transparent px-6 pb-3 pt-6">
        <div className="mx-auto max-w-lg">
        <button className="btn-ink w-full" onClick={generate} disabled={busy}>
          {busy ? (
            <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.4 }}>
              Compongo…
            </motion.span>
          ) : result ? (
            <>
              <RefreshCw size={15} strokeWidth={1.5} /> Rigenera tutto
            </>
          ) : (
            <>
              <Sparkles size={15} strokeWidth={1.5} /> Crea il look
            </>
          )}
        </button>
        </div>
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)}>
        <AnchorPicker
          items={(items ?? []).filter((i) => !i.draft)}
          onClose={() => setPicker(false)}
          onPick={(id) => {
            setPicker(false)
            lastAnchor.current = null
            if (id === anchorId) generate()
            else onAnchor(id)
          }}
        />
      </Sheet>
    </div>
  )
}

const itemTitle = (it: Item) => it.name || `${categoryLabel(it.category)} ${colorById(it.colorPrimary)?.label.toLowerCase() ?? ''}`

/** A fine giornata: cosa va in lavatrice (la maglia a contatto con la pelle è già selezionata) */
function Laundry({ items, done, onWash }: { items: Item[]; done: boolean; onWash: (ids: string[]) => void }) {
  const washable = items.filter((i) => !['scarpe', 'accessori', 'giacca'].includes(i.category))
  const [sel, setSel] = useState<string[]>(() => washable.filter((i) => i.category === 'top').map((i) => i.id))
  if (!washable.length) return null
  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex items-center gap-2">
        <WashingMachine size={16} strokeWidth={1.4} className="text-ink-2" />
        <span className="eyebrow">A fine giornata</span>
      </div>
      {done ? (
        <p className="mt-3 font-serif text-[17px] italic text-ink-2">In lavatrice. Te li ripropongo quando li segni puliti.</p>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-ink-2">Cosa va in lavatrice?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {washable.map((it) => (
              <Chip key={it.id} on={sel.includes(it.id)} onClick={() => setSel((s) => (s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id]))}>
                {itemTitle(it)}
              </Chip>
            ))}
          </div>
          <button className="btn-ghost mt-4 w-full" disabled={!sel.length} onClick={() => onWash(sel)}>
            Metti in lavatrice {sel.length ? `(${sel.length})` : ''}
          </button>
        </>
      )}
    </div>
  )
}

/** Scegli il capo da cui partire */
function AnchorPicker({ items, onClose, onPick }: { items: Item[]; onClose: () => void; onPick: (id: string) => void }) {
  const [cat, setCat] = useState<Category | null>(null)
  const cats = CATEGORIES.filter((c) => items.some((i) => i.category === c.id))
  const list = items.filter((i) => !cat || i.category === cat).sort((a, b) => Number(a.status !== 'pulito') - Number(b.status !== 'pulito'))
  return (
    <div className="mx-auto flex h-full w-full max-w-lg flex-col">
      <div className="pt-safe flex items-center justify-between px-4">
        <button onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Chiudi">
          <X size={22} strokeWidth={1.25} />
        </button>
        <span className="eyebrow">Parti da un capo</span>
        <span className="w-11" />
      </div>
      <div className="no-scrollbar mt-3 flex shrink-0 gap-2 overflow-x-auto px-6">
        <Chip on={!cat} onClick={() => setCat(null)}>Tutto</Chip>
        {cats.map((c) => (
          <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.plural}</Chip>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-10 pt-5">
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-5">
          {list.map((it) => (
            <button key={it.id} onClick={() => onPick(it.id)} className="text-left">
              <div className={`relative aspect-[4/5] overflow-hidden rounded-[2px] ${it.cutout ? 'bg-card' : 'bg-paper-2'}`}>
                <BlobImg blob={it.thumb} className={`h-full w-full ${it.cutout ? 'lift object-contain p-3' : 'object-cover'} ${it.status !== 'pulito' ? 'opacity-45' : ''}`} />
                {it.status !== 'pulito' && (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-paper/90 px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-ink-2">Da lavare</span>
                )}
              </div>
              <div className="mt-1.5 truncate text-[12px] text-ink-2">{itemTitle(it)}</div>
            </button>
          ))}
        </div>
        {!list.length && <p className="mt-10 text-center font-serif text-lg italic text-muted">Nessun capo qui.</p>}
      </div>
    </div>
  )
}

function PickRow({ n, item, slot, pinned, onSwap }: { n: number; item: Item; slot: Slot; pinned?: boolean; onSwap: () => void }) {
  return (
    <motion.li layout className="flex items-center gap-4 border-b border-line py-3">
      <span className="w-5 font-serif text-[13px] text-muted">{String(n).padStart(2, '0')}</span>
      <div className={`h-14 w-12 shrink-0 overflow-hidden ${item.cutout ? '' : 'bg-paper-2'}`}>
        <BlobImg blob={item.thumb} className={`h-full w-full ${item.cutout ? 'object-contain' : 'object-cover'}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="eyebrow">{SLOT_LABEL[slot]}{pinned && <span className="text-accent"> · scelto da te</span>}</div>
        <div className="truncate font-serif text-[17px]">
          {itemTitle(item)}
        </div>
      </div>
      <motion.button
        whileTap={{ scale: 0.88, rotate: -90 }}
        onClick={onSwap}
        aria-label={`Cambia ${SLOT_LABEL[slot].toLowerCase()}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line"
      >
        <RefreshCw size={15} strokeWidth={1.4} />
      </motion.button>
    </motion.li>
  )
}

function IconBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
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

function CityPicker({ onPick, onGps }: { onPick: (p: Place) => void; onGps: () => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Place[]>([])
  useEffect(() => {
    if (q.trim().length < 2) return setRes([])
    const t = setTimeout(() => searchCity(q.trim()).then(setRes).catch(() => setRes([])), 350)
    return () => clearTimeout(t)
  }, [q])
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
      <div className="pt-4">
        <input autoFocus className="field" placeholder="Cerca una città" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul>
          {res.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button onClick={() => onPick(p)} className="w-full border-b border-line py-3 text-left text-[14px]">{p.name}</button>
            </li>
          ))}
        </ul>
        <button onClick={onGps} className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <LocateFixed size={14} strokeWidth={1.5} /> Usa la posizione del telefono
        </button>
      </div>
    </motion.div>
  )
}
