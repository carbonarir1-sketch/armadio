import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CloudRain, LocateFixed, MapPin, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Wind } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { db, todayISO, uid, type Item, type OutfitEntry, type WeatherSnapshot } from '../db/db'
import { LOOKS, categoryLabel, colorById, lookById, type Look } from '../lib/constants'
import { SLOT_LABEL, generateRules, swapRules, type OutfitResult, type Slot } from '../lib/outfit'
import { useSetting } from '../lib/settings'
import { cachedWeather, fetchWeather, getPosition, isRainy, isWindy, searchCity, weatherLabel, type Place } from '../lib/weather'
import { Collage } from '../components/Collage'
import { BlobImg, Chip, ease, useToast } from '../components/ui'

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

export function Stylist() {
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
  const [mood, setMood] = useState('')
  const [result, setResult] = useState<OutfitResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [entryId, setEntryId] = useState(uid())
  const [rating, setRating] = useState(0)
  const [worn, setWorn] = useState(false)
  const [seen, setSeen] = useState<Record<string, Set<string>>>({})

  const today = todayISO()
  const clean = useMemo(() => (items ?? []).filter((i) => i.status === 'pulito' && !i.draft), [items])
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items])
  const input = { items: clean, weather, occasion, mood, history: history ?? [], prefs }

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

  function newOutfit(r: OutfitResult) {
    setResult(r)
    setEntryId(uid())
    setRating(0)
    setWorn(false)
  }

  async function generate() {
    if (!clean.length) return toast('Nessun capo pulito nell’armadio')
    setBusy(true)
    setSeen({})
    try {
      await new Promise((r) => setTimeout(r, 350)) // piccola pausa: la transizione respira
      const r = generateRules({ ...input, recent: readRecent() }, today)
      pushRecent(r.picks.map((p) => p.itemId))
      newOutfit(r)
    } finally {
      setBusy(false)
    }
  }

  function swap(slot: Slot) {
    if (!result) return
    const cur = result.picks.find((p) => p.slot === slot)?.itemId
    const ex = new Set(seen[slot] ?? [])
    if (cur) ex.add(cur)
    const picks = swapRules({ ...input, recent: readRecent() }, result.picks, slot, ex, today)
    setSeen((s) => ({ ...s, [slot]: ex }))
    newOutfit({ ...result, picks, reason: result.reason })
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
        <h1 className="display mt-3 text-[52px]">
          Cosa <em className="italic">indosso</em> oggi?
        </h1>
      </header>

      {/* Meteo */}
      <section className="mx-6 mt-7 border-y border-line py-5">
        <div className="flex items-start justify-between">
          <div>
            {weather ? (
              <div className="flex items-baseline gap-3">
                <span className="display text-[44px]">{weather.tMax}°</span>
                <span className="font-serif text-[22px] text-muted">{weather.tMin}°</span>
              </div>
            ) : (
              <div className={`h-11 w-32 ${wState === 'loading' ? 'shimmer' : ''}`} />
            )}
            <div className="mt-1 text-[13px] text-ink-2">
              {weather ? weatherLabel(weather.code) : wState === 'error' ? wError : 'Leggo il meteo…'}
            </div>
            {!weather && wState === 'error' && (
              <button onClick={() => setCityOpen(true)} className="mt-2 text-[13px] text-accent underline underline-offset-4">
                Scegli la città a mano
              </button>
            )}
          </div>
          <div className="flex flex-col items-end gap-1.5 text-[12.5px] text-ink-2">
            {weather && (
              <>
                <span className={`flex items-center gap-1.5 ${isRainy(weather) ? 'text-accent' : ''}`}>
                  <CloudRain size={14} strokeWidth={1.5} /> {weather.precipProb}%
                </span>
                <span className={`flex items-center gap-1.5 ${isWindy(weather) ? 'text-accent' : ''}`}>
                  <Wind size={14} strokeWidth={1.5} /> {weather.wind} km/h
                </span>
              </>
            )}
            <button onClick={() => setCityOpen((v) => !v)} className="mt-1 flex items-center gap-1 text-muted">
              <MapPin size={12} strokeWidth={1.5} />
              <span className="max-w-[130px] truncate underline underline-offset-4">{place?.name ?? weather?.place ?? 'Posizione attuale'}</span>
            </button>
          </div>
        </div>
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

      {/* Tipo di look */}
      <section className="mt-7">
        <div className="eyebrow px-6">Che look?</div>
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-6">
          {LOOKS.map((o) => (
            <Chip key={o.id} on={occasion === o.id} onClick={() => setOccasion(o.id)}>{o.label}</Chip>
          ))}
        </div>
        <div className="mt-5 px-6">
          <input
            className="field font-serif !text-[19px] italic"
            placeholder="Mood… “minimal”, “voglia di colore”, “comodo”"
            value={mood}
            onChange={(e) => setMood(e.target.value)}
          />
        </div>
      </section>

      {/* Risultato */}
      <AnimatePresence mode="wait">
        {result && (
          <motion.section
            key="result"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease }}
            className="mt-9"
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
                  return <PickRow key={p.slot} n={i + 1} item={it} slot={p.slot} onSwap={() => swap(p.slot)} />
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
  )
}

function PickRow({ n, item, slot, onSwap }: { n: number; item: Item; slot: Slot; onSwap: () => void }) {
  return (
    <motion.li layout className="flex items-center gap-4 border-b border-line py-3">
      <span className="w-5 font-serif text-[13px] text-muted">{String(n).padStart(2, '0')}</span>
      <div className={`h-14 w-12 shrink-0 overflow-hidden ${item.cutout ? '' : 'bg-paper-2'}`}>
        <BlobImg blob={item.thumb} className={`h-full w-full ${item.cutout ? 'object-contain' : 'object-cover'}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="eyebrow">{SLOT_LABEL[slot]}</div>
        <div className="truncate font-serif text-[17px]">
          {item.name || `${categoryLabel(item.category)} ${colorById(item.colorPrimary)?.label.toLowerCase() ?? ''}`}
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
