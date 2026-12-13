import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ArrowRight, Check, CloudRain, Heart, LocateFixed, Lock, LockOpen, MapPin, Plus, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, WashingMachine, Wind, X } from 'lucide-react'
import { AnimatePresence, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db, todayISO, uid, type Item, type OutfitEntry, type WeatherSnapshot } from '../db/db'
import { CATEGORIES, categoryLabel, colorById, type Category } from '../lib/constants'
import { OCCASIONS, TONES, occasionById, type Tone } from '../engine/context'
import { MOODS, MOOD_CLASH, SLOT_LABEL, sortPicks, type Slot } from '../lib/outfit'
import { CREATIVITY, VARIATIONS, alternatives as rankAlternatives, compose, describe as describeOutfit, type Alternative, type Creativity, type EngineInput, type Proposal, type VariationKind } from '../engine/v2'
import { useSetting, useStored } from '../lib/settings'
import { WINDOWS, cachedForecast, defaultWindow, fetchForecast, getPosition, isRainy, isWindy, manualSnapshot, searchCity, snapshotFor, weatherLabel, type DayWindow, type Forecast, type Place } from '../lib/weather'
import { Collage, CollageSkeleton } from '../components/Collage'
import { BlobImg, Chip, PageHeader, Sheet, ease, spring, useToast } from '../components/ui'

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
  const profileList = useLiveQuery(() => db.profiles.toArray(), [])
  const profiles = useMemo(() => new Map((profileList ?? []).map((p) => [p.itemId, p])), [profileList])
  const [place, setPlace] = useSetting('place')
  const [prefs] = useSetting('stylePrefs')
  // Storico per i gusti e l'anti-ripetizione
  const history = useLiveQuery(() => db.outfits.orderBy('createdAt').reverse().limit(300).toArray(), [])
  // Meteo: previsione oraria (o l'ultima salvata, o inserita a mano) riassunta per la fascia scelta
  const [forecast, setForecast] = useState<Forecast | null>(() => cachedForecast())
  const [fresh, setFresh] = useState(false)
  const [wState, setWState] = useState<WState>('idle')
  const [wError, setWError] = useState('')
  const [cityOpen, setCityOpen] = useState(false)
  const [win, setWin] = useState<DayWindow>(defaultWindow)
  const [indoor, setIndoor] = useStored('atelier.indoor', false)
  const [manual, setManual] = useState<{ temp: number; rain: boolean; wind: boolean } | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const weather: WeatherSnapshot | null = useMemo(
    () => (manual ? manualSnapshot(manual.temp, manual.rain, manual.wind) : forecast ? snapshotFor(forecast, win, fresh ? 'live' : 'cache') : null),
    [manual, forecast, win, fresh],
  )
  // Cosa fai oggi + tono (Auto segue l'occasione). Il vecchio "look" diventa il tono.
  const [occasion, setOccasion] = useStored('atelier.occasion', 'quotidiano')
  const [tone, setTone] = useStored<Tone>('atelier.tone', (localStorage.getItem('atelier.look') as Tone | null) ?? 'auto')
  const [moods, setMoods] = useState<string[]>([])
  const [creativity, setCreativity] = useStored<Creativity>('atelier.creativity', 'bilanciato')
  const [result, setResult] = useState<Proposal | null>(null)
  // Il mazzo di proposte: "prossimo" scorre qui dentro, poi ne compone uno nuovo
  const [deck, setDeck] = useState<Proposal[]>([])
  const [deckIdx, setDeckIdx] = useState(0)
  // Capi bloccati con il lucchetto (oltre al capo di partenza)
  const [locks, setLocks] = useState<string[]>([])
  const [altSlot, setAltSlot] = useState<Slot | null>(null)
  const [busy, setBusy] = useState(false)
  const [entryId, setEntryId] = useState(uid())
  const [rating, setRating] = useState(0)
  const [worn, setWorn] = useState(false)
  const [washed, setWashed] = useState(false)
  const [picker, setPicker] = useState(false)
  const resultRef = useRef<HTMLDivElement>(null)
  // Il "mazzo": ogni nuovo outfit è una nuova card; lo scambio di un capo no
  const [deckKey, setDeckKey] = useState(0)
  const dragging = useRef(false)
  const [likeBurst, setLikeBurst] = useState(0)

  const today = todayISO()
  const clean = useMemo(() => (items ?? []).filter((i) => i.status === 'pulito' && !i.draft), [items])
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items])
  const anchor = anchorId ? byId.get(anchorId) : undefined
  const mood = moods.join(' ')
  const lockedIds = useMemo(() => [...new Set([anchorId, ...locks].filter((x): x is string => !!x && byId.has(x)))], [anchorId, locks, byId])
  /** Tutto quello che il motore deve sapere, adesso */
  const engineInput = (): EngineInput => ({
    items: clean.filter((i) => !lockedIds.includes(i.id)),
    locked: lockedIds.map((id) => byId.get(id)!),
    profiles,
    weather,
    occasion,
    tone,
    indoor,
    mood,
    history: history ?? [],
    prefs,
    creativity,
    recent: readRecent(),
  })

  async function loadWeather(p?: Place | null) {
    setWState('loading')
    setWError('')
    try {
      const target = p ?? (await getPosition())
      setForecast(await fetchForecast(target))
      setFresh(true)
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

  // Cambio look o mood con un outfit già sullo schermo: lo rifaccio subito con le nuove scelte
  const firstPrefs = useRef(true)
  useEffect(() => {
    if (firstPrefs.current) {
      firstPrefs.current = false
      return
    }
    if (result && !busy) generate(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occasion, tone, mood, win, indoor, manual, creativity])

  function newOutfit(r: Proposal) {
    setResult(r)
    setEntryId(uid())
    setRating(0)
    setWorn(false)
    setWashed(false)
  }

  /** Porta la card in alto, appena sotto la barra: così si vede tutta sopra i pulsanti */
  function bringIntoView() {
    requestAnimationFrame(() => {
      const el = resultRef.current
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.25) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  /** fast = sfoglio la card (niente attesa); altrimenti mostro le sagome che si riempiono */
  async function generate(fast = false) {
    if (!clean.length && !anchor) return toast('Nessun capo pulito nell’armadio')
    setBusy(true)
    try {
      if (!fast) {
        if (result) setResult(null)
        bringIntoView() // le sagome compaiono già dove arriverà la card
        await new Promise((r) => setTimeout(r, 650))
      }
      const r = compose(engineInput(), today, { k: 8 })
      if (!r.proposals.length) return toast('Non riesco a comporre un outfit con i capi puliti')
      setDeck(r.proposals)
      setDeckIdx(0)
      show(r.proposals[0])
      if (!fast) bringIntoView()
    } finally {
      setBusy(false)
    }
  }

  function show(p: Proposal) {
    pushRecent(p.picks.map((x) => x.itemId))
    newOutfit(p)
    setDeckKey((k) => k + 1)
  }

  /** Prossima proposta del mazzo; finito il mazzo, ne compongo uno nuovo */
  function next() {
    if (deckIdx + 1 < deck.length) {
      setDeckIdx(deckIdx + 1)
      show(deck[deckIdx + 1])
    } else generate(true)
  }

  /** Variazione a un tocco: un nuovo obiettivo per la ricerca, partendo dall'outfit sullo schermo */
  function vary(kind: VariationKind) {
    if (!result) return
    if (kind === 'scarpe') {
      const cur = result.picks.find((p) => p.slot === 'scarpe')?.itemId
      if (!clean.some((i) => i.category === 'scarpe' && i.id !== cur)) return toast(cur ? 'Non hai altre scarpe pulite' : 'Non hai scarpe pulite nell’armadio')
    }
    const r = compose(engineInput(), today, { k: 4, variation: { kind, base: result.picks } })
    if (!r.proposals.length) return toast('Nessuna variazione possibile con i capi puliti')
    const what: Record<VariationKind, string> = {
      elegante: 'una versione più elegante', casual: 'una versione più casual', colore: 'una versione con più colore', minimal: 'una versione più minimal',
      streetwear: 'una versione più streetwear', comodo: 'una versione più comoda', caldo: 'una versione più calda', leggero: 'una versione più leggera',
      scarpe: 'altre scarpe', palette: 'altri capi negli stessi colori',
    }
    if (r.unmet) toast(`Non trovo ${what[kind]} con i capi puliti: ecco la proposta più vicina`)
    setDeck(r.proposals)
    setDeckIdx(0)
    show(r.proposals[0])
  }

  function swap(slot: Slot) {
    if (!result || dragging.current) return
    setAltSlot(slot)
  }

  /** Scelta dall'elenco delle alternative: l'outfit viene rivalutato e la spiegazione aggiornata */
  function chooseAlternative(slot: Slot, itemId: string | null) {
    if (!result) return
    setAltSlot(null)
    // Cambiare un capo bloccato vuol dire lasciarlo andare
    const cur = result.picks.find((p) => p.slot === slot)?.itemId
    if (cur && cur === anchorId) onAnchor(null)
    if (cur) setLocks((l) => l.filter((x) => x !== cur))
    const picks = sortPicks([...result.picks.filter((p) => p.slot !== slot), ...(itemId ? [{ slot, itemId }] : [])])
    const d = describeOutfit(engineInput(), today, picks, result.formula?.id)
    newOutfit({ ...d, missing: result.missing.filter((m) => m !== slot || !itemId) })
    // Il resto del mazzo era pensato per l'outfit di prima
    setDeck((dk) => dk.slice(0, deckIdx + 1))
  }

  function toggleLock(id: string) {
    if (id === anchorId) onAnchor(null)
    else setLocks((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
    setDeck((dk) => dk.slice(0, deckIdx + 1))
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
      tone,
      mood,
      weather: weather ?? undefined,
      engine: 'regole',
      formula: result.formula?.id,
      reason: result.reason,
      rating: prev?.rating ?? 0,
      worn: prev?.worn ?? false,
      ...patch,
    }
    await db.outfits.put(entry)
  }

  async function like() {
    setLikeBurst((n) => n + 1)
    if (rating === 1) return
    setRating(1)
    await saveEntry({ rating: 1 })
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
  const dateLabel = cap(new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))
  const occ = occasionById(occasion) ?? OCCASIONS[0]
  const toneLabel = tone !== 'auto' ? TONES.find((t) => t.id === tone)?.label : null
  const lookLabel = toneLabel ? `${occ.label} · ${toneLabel}` : occ.label
  const fetchedLabel = weather?.fetchedAt
    ? new Date(weather.fetchedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : ''

  return (
    <div style={{ paddingBottom: 'calc(var(--nav-space) + 96px)' }}>
      <PageHeader
        compact="Stylist"
        kicker={dateLabel}
        right={
          learned > 0 && (
            <span className="eyebrow flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Gusti da {learned} {learned === 1 ? 'voto' : 'voti'}
            </span>
          )
        }
        title={
          <>
            Cosa indosso oggi?
          </>
        }
      />

      {/* Meteo: fascia oraria, al chiuso/all'aperto, previsione salvata o manuale */}
      <section className="panel mx-4 mt-4 px-4 py-3">
        <div className="flex items-center gap-3">
          {weather ? (
            <div className="flex shrink-0 items-baseline gap-1.5">
              <span className="display text-[26px]">{weather.tMax}°</span>
              <span className="text-[16px] font-medium text-muted">{weather.tMin}°</span>
            </div>
          ) : wState === 'error' ? null : (
            <div className="shimmer h-7 w-16 shrink-0 rounded-lg" />
          )}
          <div className="min-w-0 flex-1 text-[13px] leading-tight text-ink-2">
            <div className="truncate">{weather ? weatherLabel(weather.code) : wState === 'error' ? 'Meteo non disponibile' : 'Leggo il meteo…'}</div>
            {weather && (weather.feelMin != null || isRainy(weather) || isWindy(weather) || weather.precipProb >= 20) && (
              <div className="mt-0.5 flex items-center gap-2.5 whitespace-nowrap text-muted">
                {weather.feelMin != null && <span>Percepiti {weather.feelMin}°–{weather.feelMax}°</span>}
                {(isRainy(weather) || weather.precipProb >= 20) && (
                  <span className={`flex items-center gap-1 ${isRainy(weather) ? 'text-accent' : ''}`}>
                    <CloudRain size={12} strokeWidth={1.5} /> {weather.precipProb}%
                  </span>
                )}
                {isWindy(weather) && (
                  <span className="flex items-center gap-1 text-accent">
                    <Wind size={12} strokeWidth={1.5} /> {weather.wind} km/h
                  </span>
                )}
              </div>
            )}
          </div>
          <button onClick={() => setCityOpen((v) => !v)} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-paper px-3 text-[12.5px] text-ink-2">
            <MapPin size={13} strokeWidth={1.6} />
            <span className="max-w-[100px] truncate">{place?.name ?? weather?.place ?? (wState === 'error' ? 'Scegli città' : 'Qui')}</span>
          </button>
        </div>
        {/* Quando sarò fuori, e dove */}
        <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1">
          {WINDOWS.map((w) => (
            <Chip key={w.id} on={!manual && win === w.id} onClick={() => (setManual(null), setWin(w.id))} className="!h-8 !bg-paper !px-3 !text-[12.5px] data-[on=true]:!bg-ink">
              {w.label}
            </Chip>
          ))}
          <Chip on={indoor} onClick={() => setIndoor(!indoor)} className="!h-8 !bg-paper !px-3 !text-[12.5px] data-[on=true]:!bg-ink">
            Più al chiuso
          </Chip>
        </div>
        {weather?.source === 'cache' && !manual && (
          <p className="mt-2 text-[12px] text-muted">Senza rete: uso la previsione del {fetchedLabel}.</p>
        )}
        {!weather && wState === 'error' && <p className="mt-1.5 text-[12px] text-muted">{wError}</p>}
        <div className="mt-2 flex gap-4 text-[12.5px]">
          <button onClick={() => setManualOpen((v) => !v)} className="text-ink-2 underline underline-offset-4">
            {manual ? 'Meteo inserito a mano' : 'Inserisci il meteo a mano'}
          </button>
          {manual && (
            <button onClick={() => (setManual(null), setManualOpen(false))} className="text-muted underline underline-offset-4">
              Torna alle previsioni
            </button>
          )}
        </div>
        <AnimatePresence initial={false}>
          {manualOpen && (
            <ManualWeather
              value={manual ?? { temp: weather ? Math.round((weather.tMin + weather.tMax) / 2) : 15, rain: false, wind: false }}
              onChange={setManual}
            />
          )}
        </AnimatePresence>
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

      {/* Occasione, tono, mood e capo di partenza */}
      <section className="mt-5">
        <div className="eyebrow px-5">Cosa fai?</div>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
          {OCCASIONS.map((o) => (
            <Chip key={o.id} on={occasion === o.id} onClick={() => setOccasion(o.id)}>{o.label}</Chip>
          ))}
        </div>
        <div className="eyebrow mt-4 px-5">Tono</div>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
          {TONES.map((t) => (
            <Chip key={t.id} on={tone === t.id} onClick={() => setTone(t.id)} className="!h-8 !px-3.5 !text-[13px]">{t.label}</Chip>
          ))}
        </div>
        <div className="eyebrow mt-4 px-5">Creatività</div>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
          {CREATIVITY.map((c) => (
            <Chip key={c.id} on={creativity === c.id} onClick={() => setCreativity(c.id)} className="!h-8 !px-3.5 !text-[13px]">{c.label}</Chip>
          ))}
        </div>
        <div className="eyebrow mt-4 px-5">Mood <span className="font-normal">· facoltativo</span></div>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
          {MOODS.map((m) => (
            <Chip key={m.id} on={moods.includes(m.id)} onClick={() => toggleMood(m.id)} className="!h-8 !px-3.5 !text-[13px]">{m.label}</Chip>
          ))}
        </div>
        <div className="mt-4 px-4">
          {anchor ? (
            <div className="flex items-center gap-3 rounded-full bg-ink py-1 pl-1 pr-1.5 text-paper">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-paper">
                <BlobImg blob={anchor.thumb} className={`h-full w-full ${anchor.cutout ? 'object-contain p-1' : 'object-cover'}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-paper/60">Parto da</div>
                <div className="truncate text-[14px] font-medium">{itemTitle(anchor)}</div>
              </div>
              <button onClick={() => onAnchor(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-paper/15" aria-label="Togli il capo di partenza">
                <X size={16} strokeWidth={1.6} />
              </button>
            </div>
          ) : (
            <button onClick={() => setPicker(true)} className="flex h-11 w-full items-center gap-2.5 rounded-full bg-paper-2 pl-1.5 pr-4 text-[14px] text-ink-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-paper">
                <Plus size={15} strokeWidth={1.6} />
              </span>
              Parti da un capo che vuoi mettere
            </button>
          )}
        </div>
      </section>

      {/* Risultato: una card da sfogliare */}
      <div ref={resultRef} className="scroll-mt-[calc(var(--top-bar)+8px)]" />
      {busy && !result && (
        <div className="mt-6 px-4">
          <CollageSkeleton />
        </div>
      )}
      {result && (
        // overflow-x-clip: la card trascinata fuori dallo schermo non deve allargare la pagina
        <section className="mt-6 overflow-x-clip">
          <div className="relative grid px-4 [&>*]:col-start-1 [&>*]:row-start-1">
            {/* Le card "dietro": si capisce che ce ne sono altre */}
            <div className="translate-y-3 scale-[0.94] rounded-[28px] bg-stage/70" />
            <AnimatePresence initial={false}>
              <SwipeCard
                key={deckKey}
                dragging={dragging}
                onNext={next}
                onLike={like}
              >
                <Collage picks={result.picks} items={byId} onTap={swap} />
                <div className="pointer-events-none absolute left-3 top-3 flex gap-1.5">
                  <span className="rounded-full bg-paper/85 px-3 py-1 text-[12px] font-medium backdrop-blur">{lookLabel}</span>
                  {weather && <span className="rounded-full bg-paper/85 px-3 py-1 text-[12px] backdrop-blur">{weather.tMin}°–{weather.tMax}°</span>}
                </div>
              </SwipeCard>
            </AnimatePresence>
            {/* Cuore che pulsa quando ti piace */}
            <AnimatePresence>
              {likeBurst > 0 && (
                <motion.div
                  key={likeBurst}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: [0.4, 1.15, 1], opacity: [0, 1, 1] }}
                  exit={{ scale: 1.3, opacity: 0 }}
                  transition={{ duration: 0.45 }}
                  onAnimationComplete={() => setTimeout(() => setLikeBurst(0), 350)}
                  className="pointer-events-none !absolute inset-0 z-10 flex items-center justify-center"
                >
                  <Heart size={84} strokeWidth={1.2} className="fill-accent text-accent drop-shadow-xl" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="px-5">
            <div className="mt-4 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12px] text-muted">
                <ArrowLeft size={13} strokeWidth={1.5} /> prossimo · mi piace <ArrowRight size={13} strokeWidth={1.5} />
              </span>
              <div className="flex items-center gap-1">
                <IconBtn on={rating < 0} onClick={() => rate(-1)} label="Non mi piace"><ThumbsDown size={18} strokeWidth={1.4} /></IconBtn>
                <IconBtn on={rating > 0} onClick={() => rate(1)} label="Mi piace"><ThumbsUp size={18} strokeWidth={1.4} /></IconBtn>
              </div>
            </div>
            {result.formula && <div className="eyebrow mt-4">{result.formula.faithful ? result.formula.label : `Ispirato a: ${result.formula.label}`}</div>}
            <p className="mt-2 text-[16.5px] leading-relaxed text-ink-2">“{result.reason}”</p>
            {result.missing.length > 0 && (
              <p className="mt-3 text-[13px] text-muted">
                Manca qualcosa di pulito per: {result.missing.map((s) => SLOT_LABEL[s].toLowerCase()).join(', ')}.
              </p>
            )}

            {/* Variazioni a un tocco */}
            <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
              {VARIATIONS.map((v) => (
                <Chip key={v.id} on={false} onClick={() => vary(v.id)} className="!h-8 !shrink-0 !px-3.5 !text-[13px]">{v.label}</Chip>
              ))}
            </div>

            {/* Elenco capi: lucchetto per tenerli fermi, "cambia" per le alternative */}
            <ol className="mt-6 space-y-2">
              {result.picks.map((p) => {
                const it = byId.get(p.itemId)
                if (!it) return null
                return (
                  <PickRow
                    key={p.slot}
                    item={it}
                    slot={p.slot}
                    pinned={it.id === anchor?.id}
                    locked={lockedIds.includes(it.id)}
                    onLock={() => toggleLock(it.id)}
                    onSwap={() => swap(p.slot)}
                  />
                )
              })}
            </ol>
            {lockedIds.length > 0 && <p className="mt-2 text-[12.5px] text-muted">I capi con il lucchetto restano negli outfit successivi.</p>}

            <AnimatePresence initial={false}>
              {worn && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} transition={{ duration: 0.5, ease }} className="overflow-hidden">
                  <Laundry items={result.picks.map((p) => byId.get(p.itemId)).filter((x): x is Item => !!x)} done={washed} onWash={wash} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>
      )}

      {!result && !busy && items && clean.length === 0 && (
        <p className="mx-6 mt-10 text-[16px] text-muted">
          {items.length ? 'Tutto in lavatrice? Segna qualche capo come pulito.' : 'Aggiungi qualche capo nell’armadio e torno a vestirti.'}
        </p>
      )}

      {/* Azioni fisse in basso, a portata di pollice */}
      <div
        className="fixed inset-x-0 z-20 bg-gradient-to-t from-paper via-paper/90 to-transparent px-4 pb-3 pt-8"
        style={{ bottom: 'var(--nav-space)' }}
      >
        <div className="mx-auto flex max-w-lg gap-2.5">
          {!result ? (
            <button className="btn-ink flex-1" onClick={() => generate()} disabled={busy}>
              {busy ? (
                <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.4 }}>
                  Compongo il look…
                </motion.span>
              ) : (
                <>
                  <Sparkles size={16} strokeWidth={1.6} /> Crea il look
                </>
              )}
            </button>
          ) : (
            <>
              <motion.button
                whileTap={{ scale: 0.88, rotate: -120 }}
                transition={spring}
                onClick={next}
                aria-label="Un altro outfit"
                className="btn-ghost !w-[52px] !px-0"
              >
                <RefreshCw size={18} strokeWidth={1.6} />
              </motion.button>
              <button onClick={wearToday} disabled={worn} className={`flex-1 ${worn ? 'btn-ghost !opacity-100' : 'btn-accent'}`}>
                {worn ? (
                  <>
                    <Check size={17} strokeWidth={1.8} /> Nel diario di oggi
                  </>
                ) : (
                  'Lo metto oggi'
                )}
              </button>
            </>
          )}
        </div>
      </div>

      <Sheet open={!!altSlot} onClose={() => setAltSlot(null)}>
        {altSlot && result && (
          <AlternativesList
            slot={altSlot}
            current={result.picks.find((p) => p.slot === altSlot)?.itemId ?? null}
            list={rankAlternatives(engineInput(), today, result.picks, altSlot, result.formula?.id)}
            items={byId}
            onClose={() => setAltSlot(null)}
            onPick={(id) => chooseAlternative(altSlot, id)}
          />
        )}
      </Sheet>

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

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const itemTitle = (it: Item) => it.name || `${categoryLabel(it.category)} ${colorById(it.colorPrimary)?.label.toLowerCase() ?? ''}`

/** A fine giornata: cosa va in lavatrice (la maglia a contatto con la pelle è già selezionata) */
function Laundry({ items, done, onWash }: { items: Item[]; done: boolean; onWash: (ids: string[]) => void }) {
  const washable = items.filter((i) => !['scarpe', 'accessori', 'giacca'].includes(i.category))
  const [sel, setSel] = useState<string[]>(() => washable.filter((i) => i.category === 'top').map((i) => i.id))
  if (!washable.length) return null
  return (
    <div className="panel mt-5 p-5">
      <div className="flex items-center gap-2">
        <WashingMachine size={16} strokeWidth={1.4} className="text-ink-2" />
        <span className="eyebrow">A fine giornata</span>
      </div>
      {done ? (
        <p className="mt-3 text-[14.5px] text-ink-2">In lavatrice. Te li ripropongo quando li segni puliti.</p>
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
              <div className={`relative aspect-[4/5] overflow-hidden rounded-2xl ${it.cutout ? 'bg-card' : 'bg-paper-2'}`}>
                <BlobImg blob={it.thumb} className={`h-full w-full ${it.cutout ? 'lift object-contain p-3' : 'object-cover'} ${it.status !== 'pulito' ? 'opacity-45' : ''}`} />
                {it.status !== 'pulito' && (
                  <span className="absolute bottom-1.5 left-1.5 rounded-full bg-paper/90 px-2 py-0.5 text-[10.5px] font-medium text-ink-2">Da lavare</span>
                )}
              </div>
              <div className="mt-1.5 truncate text-[12px] text-ink-2">{itemTitle(it)}</div>
            </button>
          ))}
        </div>
        {!list.length && <p className="mt-10 text-center text-[15px] text-muted">Nessun capo qui.</p>}
      </div>
    </div>
  )
}

/** Alternative per un ruolo, ordinate da come cambiano l'outfit intero */
function AlternativesList({ slot, current, list, items, onClose, onPick }: { slot: Slot; current: string | null; list: Alternative[]; items: Map<string, Item>; onClose: () => void; onPick: (id: string | null) => void }) {
  const cur = current ? items.get(current) : undefined
  return (
    <div className="mx-auto flex h-full w-full max-w-lg flex-col">
      <div className="pt-safe flex items-center justify-between px-4">
        <button onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Chiudi">
          <X size={22} strokeWidth={1.25} />
        </button>
        <span className="eyebrow">Cambia {SLOT_LABEL[slot].toLowerCase()}</span>
        <span className="w-11" />
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-10 pt-4">
        {cur && (
          <div className="mb-4 flex items-center gap-3 rounded-[22px] border border-line p-2 pr-3">
            <Thumb item={cur} />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-muted">Adesso</div>
              <div className="truncate text-[15px] font-medium">{itemTitle(cur)}</div>
            </div>
          </div>
        )}
        <p className="mb-3 px-1 text-[13px] text-muted">Dal migliore al meno adatto, pensando all’outfit intero.</p>
        {!list.length && <p className="mt-6 text-center text-[15px] text-muted">Nessuna alternativa pulita e adatta a oggi.</p>}
        <ol className="space-y-2">
          {list.map((a, i) => {
            const it = a.itemId ? items.get(a.itemId) : undefined
            if (a.itemId && !it) return null
            // Differenze sotto 0,015 sono rumore: "simile", non "meglio"
            const tag = i === 0 && a.delta > 0.015 ? 'Consigliato' : a.delta > 0.015 ? 'Migliora' : a.delta > -0.015 ? 'Simile' : 'Meno adatto'
            return (
              <li key={a.itemId ?? 'nessuno'}>
                <button onClick={() => onPick(a.itemId)} className="flex w-full items-center gap-3 rounded-[22px] bg-paper-2 p-2 pr-3 text-left">
                  {it ? <Thumb item={it} /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-paper text-muted"><X size={18} strokeWidth={1.4} /></span>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium">{it ? itemTitle(it) : `Senza ${SLOT_LABEL[slot].toLowerCase()}`}</div>
                    {a.note && <div className="truncate text-[12.5px] text-muted">{a.note}</div>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${tag === 'Consigliato' || tag === 'Migliora' ? 'bg-accent text-accent-ink' : tag === 'Simile' ? 'bg-paper text-ink-2' : 'bg-paper text-muted'}`}>{tag}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

function Thumb({ item }: { item: Item }) {
  return (
    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-paper">
      <BlobImg blob={item.thumb} className={`h-full w-full ${item.cutout ? 'object-contain p-1.5' : 'object-cover'}`} />
    </div>
  )
}

function PickRow({ item, slot, pinned, locked, onLock, onSwap }: { item: Item; slot: Slot; pinned?: boolean; locked: boolean; onLock: () => void; onSwap: () => void }) {
  return (
    <motion.li layout transition={spring} className="flex items-center gap-3.5 rounded-[22px] bg-paper-2 p-2 pr-2.5">
      <div className={`h-14 w-14 shrink-0 overflow-hidden rounded-2xl ${item.cutout ? 'bg-paper' : 'bg-paper'}`}>
        <BlobImg blob={item.thumb} className={`h-full w-full ${item.cutout ? 'object-contain p-1.5' : 'object-cover'}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-muted">
          {SLOT_LABEL[slot]}
          {pinned && <span className="text-accent"> · scelto da te</span>}
        </div>
        <div className="truncate text-[15.5px] font-medium">{itemTitle(item)}</div>
      </div>
      <motion.button
        whileTap={{ scale: 0.85 }}
        onClick={onLock}
        aria-label={locked ? `Sblocca ${SLOT_LABEL[slot].toLowerCase()}` : `Blocca ${SLOT_LABEL[slot].toLowerCase()}`}
        aria-pressed={locked}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${locked ? 'bg-ink text-paper' : 'bg-paper text-ink-2'}`}
      >
        {locked ? <Lock size={15} strokeWidth={1.6} /> : <LockOpen size={15} strokeWidth={1.5} />}
      </motion.button>
      <motion.button
        whileTap={{ scale: 0.85, rotate: -90 }}
        transition={spring}
        onClick={onSwap}
        aria-label={`Cambia ${SLOT_LABEL[slot].toLowerCase()}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper"
      >
        <RefreshCw size={15} strokeWidth={1.5} />
      </motion.button>
    </motion.li>
  )
}

/** Card da trascinare: a sinistra il prossimo outfit, a destra "mi piace" */
function SwipeCard({ children, onNext, onLike, dragging }: { children: React.ReactNode; onNext: () => void; onLike: () => void; dragging: React.MutableRefObject<boolean> }) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-240, 240], [-9, 9])
  const nextOpacity = useTransform(x, [-110, -25], [1, 0])
  const likeOpacity = useTransform(x, [25, 110], [0, 1])
  return (
    <motion.div
      drag="x"
      dragSnapToOrigin
      dragElastic={0.85}
      dragTransition={{ bounceStiffness: 420, bounceDamping: 32 }}
      style={{ x, rotate }}
      initial={{ scale: 0.93, y: 14, opacity: 0 }}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      exit={{ x: -460, rotate: -16, opacity: 0, transition: { duration: 0.32, ease: [0.4, 0, 1, 1] } }}
      transition={spring}
      onDragStart={() => (dragging.current = true)}
      onDragEnd={(_, info) => {
        setTimeout(() => (dragging.current = false), 60)
        if (info.offset.x < -110 || info.velocity.x < -650) onNext()
        else if (info.offset.x > 110 || info.velocity.x > 650) onLike()
      }}
      className="relative cursor-grab touch-pan-y active:cursor-grabbing"
    >
      {children}
      <motion.div style={{ opacity: nextOpacity }} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-paper">
        Prossimo →
      </motion.div>
      <motion.div style={{ opacity: likeOpacity }} className="pointer-events-none absolute left-4 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-[14px] font-medium text-accent-ink">
        <Heart size={15} strokeWidth={2} className="fill-current" /> Mi piace
      </motion.div>
    </motion.div>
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

/** Meteo a mano: temperatura, pioggia, vento */
function ManualWeather({ value, onChange }: { value: { temp: number; rain: boolean; wind: boolean }; onChange: (v: { temp: number; rain: boolean; wind: boolean }) => void }) {
  const set = (patch: Partial<typeof value>) => onChange({ ...value, ...patch })
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
      <div className="flex items-center gap-2 pt-3">
        <button onClick={() => set({ temp: value.temp - 1 })} className="flex h-9 w-9 items-center justify-center rounded-full bg-paper text-[18px]" aria-label="Meno caldo">−</button>
        <span className="w-12 text-center text-[17px] font-semibold">{value.temp}°</span>
        <button onClick={() => set({ temp: value.temp + 1 })} className="flex h-9 w-9 items-center justify-center rounded-full bg-paper text-[18px]" aria-label="Più caldo">+</button>
        <Chip on={value.rain} onClick={() => set({ rain: !value.rain })} className="!h-8 !bg-paper !px-3 !text-[12.5px] data-[on=true]:!bg-ink">Pioggia</Chip>
        <Chip on={value.wind} onClick={() => set({ wind: !value.wind })} className="!h-8 !bg-paper !px-3 !text-[12.5px] data-[on=true]:!bg-ink">Vento</Chip>
      </div>
    </motion.div>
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
