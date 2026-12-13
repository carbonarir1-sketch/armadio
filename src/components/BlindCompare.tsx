// ————— Confronto alla cieca: motore nuovo contro motore v1 —————
// Per la stessa giornata e la stessa occasione, due outfit in ordine casuale: uno dal motore 2.0, uno dal vecchio.
// Scegli quello che metteresti. Il risultato si vede solo nel Profilo, non durante il confronto.
// È il giudice vero della fase 3: i test automatici misurano vincoli e varietà, non la bellezza.

import { useLiveQuery } from 'dexie-react-hooks'
import { X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { db, todayISO, uid, type Item, type WeatherSnapshot } from '../db/db'
import { resolveContext, occasionById } from '../engine/context'
import { generateRules as legacyGenerate } from '../engine/legacy/outfit-v1'
import { compose } from '../engine/v2'
import { categoryLabel, colorById } from '../lib/constants'
import { sortPicks, type Pick } from '../lib/outfit'
import { useSetting } from '../lib/settings'
import { cachedForecast, defaultWindow, manualSnapshot, snapshotFor } from '../lib/weather'
import { Collage } from './Collage'
import { Sheet } from './ui'

const OCCS = ['quotidiano', 'lavoro', 'universita', 'cena', 'aperitivo', 'appuntamento', 'serata', 'passeggiata', 'commissioni', 'viaggio']
export const COMPARE_TARGET = 50

interface Round {
  occasion: string
  weather: WeatherSnapshot
  /** Il lato sinistro (A) è il motore nuovo? */
  newLeft: boolean
  v1: Pick[]
  v2: Pick[]
  formula?: string
}

/** I risultati raccolti finora */
export function useCompareStats() {
  return useLiveQuery(async () => {
    const ev = await db.feedback.where('kind').equals('compare').toArray()
    const w = (x: string) => ev.filter((e) => (e.context as { winner?: string } | undefined)?.winner === x).length
    return { total: ev.length, v2: w('v2'), v1: w('v1'), pari: w('pari') }
  }, [])
}

export function BlindCompareSection() {
  const [open, setOpen] = useState(false)
  const st = useCompareStats()
  const decided = (st?.v2 ?? 0) + (st?.v1 ?? 0)
  return (
    <>
      <p className="text-[14px] text-ink-2">
        {st?.total
          ? `${st.total} confronti: il nuovo motore ha vinto ${st.v2}, il vecchio ${st.v1}, pari ${st.pari}.`
          : 'Nessun confronto ancora.'}
      </p>
      {decided > 0 && (
        <p className="mt-1 text-[13px] text-muted">
          Nuovo preferito nel {Math.round((100 * (st?.v2 ?? 0)) / decided)}% dei confronti con un vincitore
          {st && st.total < COMPARE_TARGET ? ` · servono almeno ${COMPARE_TARGET} confronti per fidarsi del risultato` : ''}.
        </p>
      )}
      <button className="btn-ink mt-4 w-full" onClick={() => setOpen(true)}>
        {st?.total ? 'Continua il confronto' : 'Inizia il confronto'}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)}>
        {open && <CompareSession onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  )
}

function CompareSession({ onClose }: { onClose: () => void }) {
  const items = useLiveQuery(() => db.items.toArray(), [])
  const profileList = useLiveQuery(() => db.profiles.toArray(), [])
  const history = useLiveQuery(() => db.outfits.orderBy('createdAt').reverse().limit(300).toArray(), [])
  const [prefs] = useSetting('stylePrefs')
  const st = useCompareStats()
  const [n, setN] = useState(0)
  const [round, setRound] = useState<Round | null>(null)
  const [note, setNote] = useState('')
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items])
  const ready = items && profileList && history

  function makeRound(): Round | null {
    if (!items || !profileList || !history) return null
    const clean = items.filter((i) => i.status === 'pulito' && !i.draft)
    if (clean.length < 3) return null
    const f = cachedForecast()
    const weather = f ? snapshotFor(f, defaultWindow(), 'cache') : manualSnapshot(15, false, false)
    const profiles = new Map(profileList.map((p) => [p.itemId, p]))
    const today = todayISO()
    for (let attempt = 0; attempt < 6; attempt++) {
      const occasion = OCCS[Math.floor(Math.random() * OCCS.length)]
      const look = resolveContext(occasion).look
      const v1 = legacyGenerate({ items: clean, weather, occasion: look, mood: '', history, prefs }, today).picks
      const r = compose({ items: clean, profiles, weather, occasion, mood: '', history, prefs }, today, { k: 3 })
      // Tra le prime tre proposte prendo a caso: anche il vecchio motore pesca con un po' di libertà
      const p = r.proposals[Math.floor(Math.random() * Math.min(3, r.proposals.length))]
      if (!p) continue
      const key = (x: Pick[]) => x.map((y) => y.itemId).sort().join()
      if (key(v1) === key(p.picks)) continue // identici: niente da confrontare
      return { occasion, weather, newLeft: Math.random() < 0.5, v1: sortPicks(v1), v2: p.picks, formula: p.formula?.id }
    }
    return null
  }

  function nextRound() {
    const r = makeRound()
    setRound(r)
    setNote(r ? '' : 'Con i capi puliti di oggi i due motori propongono lo stesso outfit: niente da confrontare. Aggiungi capi o riprova più tardi.')
  }

  useEffect(() => {
    if (ready && !round && !note) nextRound()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  async function vote(side: 'A' | 'B' | 'pari') {
    if (!round) return
    const winner = side === 'pari' ? 'pari' : (side === 'A') === round.newLeft ? 'v2' : 'v1'
    await db.feedback.put({
      id: uid(),
      at: Date.now(),
      kind: 'compare',
      itemIds: [...new Set([...round.v1, ...round.v2].map((p) => p.itemId))],
      context: { winner, occasion: round.occasion, v1: round.v1.map((p) => p.itemId), v2: round.v2.map((p) => p.itemId), formula: round.formula, tMin: round.weather.tMin, tMax: round.weather.tMax },
    })
    setN((x) => x + 1)
    nextRound()
  }

  const left = round ? (round.newLeft ? round.v2 : round.v1) : []
  const right = round ? (round.newLeft ? round.v1 : round.v2) : []
  const occ = round ? occasionById(round.occasion)?.label : ''
  return (
    <div className="mx-auto flex h-full w-full max-w-lg flex-col">
      <div className="pt-safe flex items-center justify-between px-4">
        <button onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Chiudi">
          <X size={22} strokeWidth={1.25} />
        </button>
        <span className="eyebrow">Confronto alla cieca · {(st?.total ?? 0)}</span>
        <span className="w-11" />
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-10 pt-3">
        {!ready && <p className="mt-10 text-center text-[15px] text-muted">Preparo…</p>}
        {note && <p className="mt-10 px-4 text-center text-[15px] text-muted">{note}</p>}
        {round && (
          <>
            <p className="px-1 text-[15px] text-ink-2">
              <span className="font-medium text-ink">{occ}</span> · {round.weather.tMin}°–{round.weather.tMax}°
            </p>
            <p className="mt-1 px-1 text-[13px] text-muted">Quale metteresti? L’ordine è casuale.</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {([['A', left], ['B', right]] as const).map(([lab, picks]) => (
                <button key={lab + (n % 2)} onClick={() => vote(lab)} className="text-left">
                  <Collage picks={picks} items={byId} still />
                  <div className="mt-2 flex items-center gap-2 px-1">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-paper">{lab}</span>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 px-1 text-[12px] leading-snug text-ink-2">
                    {picks.map((p) => {
                      const it = byId.get(p.itemId)
                      return it ? <li key={p.itemId} className="truncate">{title(it)}</li> : null
                    })}
                  </ul>
                </button>
              ))}
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2">
              <button className="btn-ink" onClick={() => vote('A')}>A</button>
              <button className="btn bg-paper-2 text-ink" onClick={() => vote('pari')}>Pari</button>
              <button className="btn-ink" onClick={() => vote('B')}>B</button>
            </div>
            <button className="mt-4 w-full text-center text-[13px] text-muted underline underline-offset-4" onClick={nextRound}>
              Salta questo
            </button>
            {n > 0 && <p className="mt-6 text-center text-[12.5px] text-muted">{n} in questa sessione. Puoi chiudere quando vuoi: i voti sono salvati.</p>}
          </>
        )}
      </div>
    </div>
  )
}

const title = (it: Item) => it.name || `${categoryLabel(it.category)} ${colorById(it.colorPrimary)?.label.toLowerCase() ?? ''}`
