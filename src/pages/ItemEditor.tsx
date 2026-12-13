import { Camera, ImageIcon, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { db, deleteItem, uid, type Item } from '../db/db'
import {
  CATEGORIES, COLORS, MATERIALS, SEASONS, STATUSES,
  type Category, type Season, type Status,
} from '../lib/constants'
import { resolveType, typeById, typesOf } from '../lib/garments'
import { guessColor, removeBackgroundLocal, resizeBlob } from '../lib/image'
import { analyzeGarment, autoName } from '../lib/recognize'
import { saveProfile } from '../intelligence/clip'
import { runReanalysis } from '../intelligence/reanalyze'
import type { GarmentAnalysis } from '../intelligence/profile'
import { enqueuePhotos, nextDraftId } from '../lib/batch'
import { BlobImg, Chip, ColorDot, Segmented, Toggle, ease, useObjectUrl, useToast } from '../components/ui'
import { AdvancedDetails } from '../components/AdvancedDetails'
import { useLiveQuery } from 'dexie-react-hooks'

type Phase = 'pick' | 'processing' | 'review' | 'form'

interface Draft {
  name: string
  type?: string
  category: Category
  colorPrimary: string
  colorSecondary?: string
  seasons: Season[]
  formality: number
  material: string
  notes: string
  price: string
  status: Status
}

const EMPTY: Draft = {
  name: '', category: 'top', colorPrimary: 'nero', seasons: [], formality: 3,
  material: '', notes: '', price: '', status: 'pulito',
}

export function ItemEditor({ itemId, onClose, onNext, onStyle }: { itemId?: string; onClose: () => void; onNext?: (id: string) => void; onStyle?: (id: string) => void }) {
  const toast = useToast()
  const [phase, setPhase] = useState<Phase>(itemId ? 'form' : 'pick')
  const [existing, setExisting] = useState<Item>()
  const [photo, setPhoto] = useState<Blob>() // originale (ridotta)
  const [cut, setCut] = useState<Blob>() // scontornata
  const [useCut, setUseCut] = useState(true)
  const [keepOriginal, setKeepOriginal] = useState(false)
  const [progress, setProgress] = useState({ label: 'Preparo…', ratio: 0 })
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [saving, setSaving] = useState(false)
  // Ogni scontorno ha un numero: se l'utente salta o chiude, il risultato vecchio viene ignorato
  const runRef = useRef(0)
  // Riconoscimento del tipo (sul telefono) e i 3 tipi più probabili
  const [recState, setRecState] = useState<'off' | 'working' | 'done'>('off')
  const [suggest, setSuggest] = useState<string[]>([])
  // Impronta FashionCLIP dell'ultima foto analizzata: si salva nel profilo insieme al capo
  const embRef = useRef<{ embedding: Float32Array; analysis: GarmentAnalysis } | null>(null)
  // Dettagli avanzati: analisi della foto nuova (se c'è) o profilo salvato; correzioni manuali in attesa di salvataggio
  const [freshAnalysis, setFreshAnalysis] = useState<GarmentAnalysis | null>(null)
  const storedProfile = useLiveQuery(() => (itemId ? db.profiles.get(itemId) : undefined), [itemId])
  const [attrOverrides, setAttrOverrides] = useState<Record<string, string | null>>({})
  const [secondOpen, setSecondOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)

  useEffect(() => {
    if (!itemId) return
    db.items.get(itemId).then((it) => {
      if (!it) return
      setExisting(it)
      setDraft({
        name: it.name, type: resolveType(it)?.id, category: it.category, colorPrimary: it.colorPrimary, colorSecondary: it.colorSecondary,
        seasons: it.seasons, formality: it.formality, material: it.material, notes: it.notes,
        price: it.price != null ? String(it.price) : '', status: it.status,
      })
      if (it.cutout) {
        setCut(it.image)
        setPhoto(it.original)
        setUseCut(true)
      } else {
        setPhoto(it.image)
        setUseCut(false)
      }
      setKeepOriginal(!!it.original && !it.draft)
      if (it.draft && it.suggest?.length) {
        setSuggest(it.suggest)
        setRecState('done')
      }
    })
  }, [itemId])

  useEffect(() => () => void runRef.current++, [])

  async function onFile(file?: File) {
    if (!file) return
    const small = await resizeBlob(file, 1600, { quality: 0.9 })
    setPhoto(small)
    setCut(undefined)
    setPhase('processing')
    runCutout(small)
  }

  /** Analizza la foto: impronta sempre (anche cambiando foto), tipo precompilato solo per i capi nuovi */
  async function recognize(src: Blob, color?: string) {
    const isNew = !existing || !!existing.draft
    if (!isNew) {
      // Capo esistente con foto nuova: aggiorno solo l'impronta, in silenzio
      analyzeGarment(src, undefined, { category: existing.category, type: existing.type, denim: existing.material === 'Denim' })
        .then((r) => {
          embRef.current = r
          setFreshAnalysis(r.analysis)
        })
        .catch(() => {})
      return
    }
    setRecState('working')
    setProgress({ label: 'Riconosco il tipo di capo…', ratio: 1 })
    try {
      const r = await analyzeGarment(src, (x) => setProgress({ label: 'Scarico il modello dei capi (solo la prima volta)…', ratio: x }))
      const guesses = r.guesses
      embRef.current = r
      setFreshAnalysis(r.analysis)
      const best = guesses[0]
      setSuggest(guesses.map((g) => g.type.id))
      if (best) {
        const t = best.type
        setDraft((d) => ({
          ...d,
          type: t.id,
          category: t.category,
          formality: t.formality,
          material: t.material ?? d.material,
          seasons: t.seasons ?? [],
          name: d.name || autoName(t, color ?? d.colorPrimary),
        }))
      }
      setRecState('done')
    } catch (e) {
      console.error(e)
      setRecState('off')
      toast('Non sono riuscito a riconoscere il capo: scegli tu il tipo')
    }
  }

  /** Scelta manuale del tipo: imposta la categoria e, per un capo nuovo, i valori tipici */
  function chooseType(id: string) {
    const t = typeById(id)
    if (!t) return
    setDraft((d) => {
      const next = { ...d, type: t.id, category: t.category }
      if (!existing || existing.draft) {
        next.formality = t.formality
        if (t.material) next.material = t.material
        next.seasons = t.seasons ?? []
      }
      return next
    })
  }

  async function runCutout(src: Blob) {
    const run = ++runRef.current
    setProgress({ label: 'Preparo…', ratio: 0 })
    try {
      const out = await removeBackgroundLocal(src, (label, ratio) => setProgress({ label, ratio }))
      if (run !== runRef.current) return
      setCut(out)
      setUseCut(true)
      const guessed = await guessColor(out)
      if (guessed && !itemId) setDraft((d) => ({ ...d, colorPrimary: guessed }))
      await recognize(out, guessed)
      if (run !== runRef.current) return
      setPhase('review')
    } catch (e) {
      console.error(e)
      if (run !== runRef.current) return
      toast('Scontorno non riuscito: uso la foto originale')
      setUseCut(false)
      const guessed = await guessColor(src)
      if (guessed && !itemId) setDraft((d) => ({ ...d, colorPrimary: guessed }))
      await recognize(src, guessed)
      setPhase(itemId ? 'form' : 'review')
    }
  }

  async function save() {
    const image = useCut && cut ? cut : photo
    if (!image) return
    setSaving(true)
    try {
      const thumb = await resizeBlob(image, 520, { alpha: useCut && !!cut, quality: 0.86 })
      const now = Date.now()
      const price = parseFloat(draft.price.replace(',', '.'))
      const item: Item = {
        id: existing?.id ?? uid(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        image,
        thumb,
        cutout: useCut && !!cut,
        original: keepOriginal && photo && image !== photo ? photo : undefined,
        name: draft.name.trim() || (typeById(draft.type) ? autoName(typeById(draft.type)!, draft.colorPrimary) : ''),
        type: draft.type,
        category: draft.category,
        colorPrimary: draft.colorPrimary,
        colorSecondary: draft.colorSecondary,
        seasons: draft.seasons,
        formality: draft.formality,
        material: draft.material,
        notes: draft.notes.trim(),
        price: Number.isFinite(price) ? price : undefined,
        status: draft.status,
        wearCount: existing?.wearCount ?? 0,
        lastWorn: existing?.lastWorn,
        draft: false,
      }
      await db.items.put(item)
      // Il profilo segue il tipo confermato da te: se è cambiato, la rianalisi in coda lo aggiornerà
      if (embRef.current) await saveProfile(item.id, embRef.current.embedding, embRef.current.analysis)
      // Correzioni manuali degli attributi: mai sovrascritte dalle rianalisi
      if (Object.keys(attrOverrides).length) {
        const p = await db.profiles.get(item.id)
        const attrs = { ...(p?.attributes ?? {}) }
        for (const [k, v] of Object.entries(attrOverrides)) {
          if (v == null) {
            if (attrs[k]?.source === 'manuale') delete attrs[k]
          } else attrs[k] = { value: v, confidence: 'alta', source: 'manuale' }
        }
        if (p) await db.profiles.update(item.id, { attributes: attrs })
        else await db.profiles.put({ itemId: item.id, analysisVersion: 0, updatedAt: Date.now(), attributes: attrs })
      }
      runReanalysis() // se il tipo confermato è diverso da quello analizzato, il profilo si aggiorna in background
      if (existing?.draft) {
        // Bozza confermata: passo direttamente alla prossima
        const next = await nextDraftId(existing.id)
        toast(next ? 'Confermato, ecco il prossimo' : 'Tutti i capi sono confermati')
        if (next && onNext) return onNext(next)
      } else {
        toast(existing ? 'Capo aggiornato' : 'Capo aggiunto all’armadio')
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!existing || !confirm('Togliere questo capo dall’armadio? L’operazione non si può annullare.')) return
    await deleteItem(existing.id)
    toast('Capo eliminato')
    const next = existing.draft ? await nextDraftId(existing.id) : undefined
    if (next && onNext) return onNext(next)
    onClose()
  }

  /** Galleria: con più foto si passa all'aggiunta multipla */
  async function onFiles(files: File[]) {
    if (!files.length) return
    if (files.length === 1 || existing) return onFile(files[0])
    toast(`Preparo ${files.length} capi…`)
    const n = await enqueuePhotos(files)
    toast(`${n} capi in lavorazione: li trovi in “Da controllare”`)
    onClose()
  }

  // Bozza senza riconoscimento AI: il tipo va scelto a mano prima di confermare
  const needsType = !!existing?.draft && !draft.type

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  // Se il nome resta vuoto lo compongo io da tipo e colore
  const curType = typeById(draft.type)
  const autoPlaceholder = curType ? autoName(curType, draft.colorPrimary) : 'Es. Camicia oxford'
  const shown = useCut && cut ? cut : photo

  return (
    <>
      <div className="pt-safe flex items-center justify-between px-4">
        <button onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Chiudi">
          <X size={22} strokeWidth={1.25} />
        </button>
        <span className="text-[16px] font-semibold">{existing?.draft ? 'Da controllare' : existing ? 'Scheda capo' : 'Nuovo capo'}</span>
        {existing ? (
          <button onClick={remove} className="flex h-11 w-11 items-center justify-center text-accent" aria-label="Elimina capo">
            <Trash2 size={20} strokeWidth={1.4} />
          </button>
        ) : (
          <span className="w-11" />
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {phase === 'pick' && (
            <Fade key="pick">
              <div className="px-6 pt-6">
                <h2 className="display text-[34px]">
                  Mostrami il capo
                </h2>
                <p className="mt-4 max-w-[300px] text-[14px] leading-relaxed text-ink-2">
                  Appoggialo su una superficie piana e ben illuminata. Lo sfondo lo tolgo io, direttamente sul telefono.
                </p>
              </div>
              <div className="mt-10 grid gap-3 px-6">
                <PickButton icon={<Camera size={22} strokeWidth={1.25} />} label="Scatta una foto" capture onFiles={(f) => onFile(f[0])} />
                <PickButton
                  icon={<ImageIcon size={22} strokeWidth={1.25} />}
                  label="Scegli dalla galleria"
                  hint={existing ? undefined : 'Puoi selezionarne anche tante insieme'}
                  multiple={!existing}
                  onFiles={onFiles}
                />
              </div>
              <p className="mt-6 px-6 text-[12.5px] leading-relaxed text-muted">
                Riconosco da solo il tipo di capo e il colore: dovrai solo controllare. La prima volta scarico i modelli (circa 130 MB, meglio col Wi‑Fi), poi funziona anche offline.
              </p>
              {(existing || shown) && (
                <div className="mt-6 px-6">
                  <button className="text-[13px] text-muted underline underline-offset-4" onClick={() => setPhase('form')}>
                    Annulla, tengo la foto di prima
                  </button>
                </div>
              )}
            </Fade>
          )}

          {phase === 'processing' && (
            <Fade key="processing">
              <div className="px-6 pt-4">
                <div className="relative mx-auto aspect-[4/5] w-full max-w-sm overflow-hidden rounded-[24px] bg-paper-2">
                  <BlobImg blob={photo} className="h-full w-full object-cover opacity-60" />
                  <div className="shimmer absolute inset-0 opacity-40 mix-blend-overlay" />
                </div>
                <div className="mx-auto mt-6 max-w-sm">
                  <div className="eyebrow">{progress.label}</div>
                  <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-paper-2">
                    <motion.div className="h-1 rounded-full bg-ink" animate={{ width: `${Math.max(4, progress.ratio * 100)}%` }} transition={{ duration: 0.4 }} />
                  </div>
                  <button
                    className="mt-6 text-[13px] text-muted underline underline-offset-4"
                    onClick={() => {
                      runRef.current++
                      setUseCut(false)
                      setPhase(itemId ? 'form' : 'review')
                    }}
                  >
                    Salta, tengo la foto così com’è
                  </button>
                </div>
              </div>
            </Fade>
          )}

          {phase === 'review' && (
            <Fade key="review">
              <div className="px-6 pt-2">
                <span className="eyebrow">Prima / dopo</span>
                <h2 className="display mt-2 text-[30px]">
                  Ecco lo scontorno
                </h2>
              </div>
              <div className="mt-5 px-6">
                {cut && photo ? <Compare before={photo} after={cut} /> : <BlobImg blob={photo} className="aspect-[4/5] w-full object-cover" />}
              </div>
              <div className="mt-6 grid gap-3 px-6">
                {cut && (
                  <button className="btn-ink" onClick={() => { setUseCut(true); setPhase('form') }}>
                    Usa lo scontornato
                  </button>
                )}
                <button className="btn-ghost" onClick={() => { setUseCut(false); setPhase('form') }}>
                  Tieni la foto originale
                </button>
                {cut && (
                  <div className="border-t border-line">
                    <Toggle on={keepOriginal} onChange={setKeepOriginal} label="Conserva anche l’originale" hint="Occupa più spazio, ma potrai tornare alla foto intera." />
                  </div>
                )}
              </div>
            </Fade>
          )}

          {phase === 'form' && (
            <Fade key="form">
              <div className="px-6">
                <div className={`relative mx-auto aspect-square w-full max-w-[280px] overflow-hidden rounded-[28px] ${useCut && cut ? 'bg-stage' : 'bg-paper-2'}`}>
                  <BlobImg blob={shown} className={`h-full w-full ${useCut && cut ? 'lift object-contain p-6' : 'object-cover'}`} />
                </div>
                {cut && photo && (
                  <div className="mt-4 flex justify-center">
                    <Segmented
                      value={useCut ? 'cut' : 'orig'}
                      options={[{ id: 'cut', label: 'Scontornato' }, { id: 'orig', label: 'Originale' }]}
                      onChange={(v) => setUseCut(v === 'cut')}
                    />
                  </div>
                )}
                <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
                  <button className="flex items-center gap-1.5 text-[13px] text-ink-2 underline underline-offset-4" onClick={() => setPhase('pick')}>
                    <Camera size={14} strokeWidth={1.4} /> Cambia foto
                  </button>
                  {!cut && photo && (
                    <button className="flex items-center gap-1.5 text-[13px] text-ink-2 underline underline-offset-4" onClick={() => { setPhase('processing'); runCutout(photo) }}>
                      <RefreshCw size={13} strokeWidth={1.4} /> Togli lo sfondo
                    </button>
                  )}
                </div>
                <RecBadge state={recState} />
              </div>

              <div className="mt-8 space-y-9 px-6 pb-40">
                <Field label={needsType ? 'Tipo di capo — sceglilo per confermare' : 'Tipo di capo'}>
                  {suggest.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] text-muted">Sembra:</span>
                      {suggest.map((id) => (
                        <Chip key={id} on={draft.type === id} onClick={() => chooseType(id)}>
                          {typeById(id)?.label}
                        </Chip>
                      ))}
                    </div>
                  )}
                  <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6">
                    {CATEGORIES.map((c) => (
                      <Chip key={c.id} on={draft.category === c.id} onClick={() => setDraft((d) => ({ ...d, category: c.id, type: typeById(d.type)?.category === c.id ? d.type : undefined }))}>
                        {c.plural}
                      </Chip>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {typesOf(draft.category).map((t) => (
                      <button
                        key={t.id}
                        onClick={() => chooseType(t.id)}
                        className={`py-1.5 text-[15.5px] font-medium transition-colors duration-300 ${draft.type === t.id ? 'text-ink underline decoration-accent decoration-2 underline-offset-[6px]' : 'text-muted'}`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </Field>

                <Field label="Colore">
                  <ColorGrid value={draft.colorPrimary} onChange={(v) => set('colorPrimary', v!)} />
                  {/* Il secondo colore serve solo per righe, quadri e fantasie */}
                  {secondOpen || draft.colorSecondary ? (
                    <div className="mt-5">
                      <div className="mb-3 text-[12.5px] text-muted">Secondo colore (righe, quadri, dettagli)</div>
                      <ColorGrid value={draft.colorSecondary} onChange={(v) => set('colorSecondary', v)} allowNone />
                    </div>
                  ) : (
                    <button onClick={() => setSecondOpen(true)} className="mt-4 text-[13px] text-ink-2 underline underline-offset-4">
                      + Ha un secondo colore? (righe, quadri…)
                    </button>
                  )}
                </Field>

                <Field label="Stato">
                  <Segmented value={draft.status} options={STATUSES.map((s) => ({ id: s.id, label: s.label }))} onChange={(v) => set('status', v)} />
                </Field>

                {/* Stagione e materiale: li compila il tipo di capo, si aprono solo per correggerli */}
                <Field label="Stagione e materiale">
                  <button onClick={() => setDetailsOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-paper-2 px-4 py-3.5 text-left">
                    <span className="text-[15px] font-medium">
                      {draft.seasons.length ? draft.seasons.map((x) => SEASONS.find((z) => z.id === x)?.label).join(', ') : 'Tutte le stagioni'}
                      <span className="text-muted"> · {draft.material || 'materiale ?'}</span>
                    </span>
                    <span className="shrink-0 text-[13px] font-medium text-accent">{detailsOpen ? 'Chiudi' : 'Modifica'}</span>
                  </button>
                  <AnimatePresence initial={false}>
                    {detailsOpen && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                        <div className="flex flex-wrap gap-2 pt-4">
                          <Chip on={draft.seasons.length === 0} onClick={() => set('seasons', [])}>Tutte</Chip>
                          {SEASONS.map((x) => (
                            <Chip
                              key={x.id}
                              on={draft.seasons.includes(x.id)}
                              onClick={() => set('seasons', draft.seasons.includes(x.id) ? draft.seasons.filter((y) => y !== x.id) : [...draft.seasons, x.id])}
                            >
                              {x.label}
                            </Chip>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-5">
                          {MATERIALS.map((m) => (
                            <Chip key={m} on={draft.material === m} onClick={() => set('material', draft.material === m ? '' : m)}>{m}</Chip>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Field>

                <AdvancedDetails
                  profile={freshAnalysis ?? storedProfile}
                  category={draft.category}
                  denim={draft.material === 'Denim'}
                  overrides={attrOverrides}
                  onOverride={(k, v) => setAttrOverrides((o) => ({ ...o, [k]: v }))}
                  colorLabel={draft.colorPrimary}
                  onUseColor={(id) => set('colorPrimary', id)}
                  analyzing={recState === 'working'}
                />

                <Field label="Nome (facoltativo)">
                  <input className="field !text-[16px]" placeholder={autoPlaceholder} value={draft.name} onChange={(e) => set('name', e.target.value)} />
                </Field>

                {existing && !existing.draft && onStyle && (
                  <button onClick={() => onStyle(existing.id)} className="btn-ghost w-full">
                    <Sparkles size={15} strokeWidth={1.5} /> Crea un look con questo
                  </button>
                )}

                {existing && (
                  <button onClick={remove} className="btn w-full bg-accent/10 text-accent">
                    <Trash2 size={15} strokeWidth={1.5} /> Togli dall’armadio
                  </button>
                )}
              </div>
            </Fade>
          )}
        </AnimatePresence>
      </div>

      {phase === 'form' && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-paper via-paper to-transparent px-6 pt-8">
          <button className="btn-ink w-full" disabled={saving || !shown || needsType} onClick={save}>
            {saving ? 'Salvo…' : needsType ? 'Scegli il tipo di capo' : existing?.draft ? 'Conferma capo' : existing ? 'Salva modifiche' : 'Aggiungi all’armadio'}
          </button>
        </div>
      )}
    </>
  )
}

function RecBadge({ state }: { state: 'off' | 'working' | 'done' }) {
  if (state === 'off') return null
  return (
    <div className="mt-4 flex justify-center">
      <span className="flex items-center gap-1.5 rounded-full bg-paper-2 px-3 py-1.5 text-[12px] text-ink-2">
        <Sparkles size={12} strokeWidth={1.5} className="text-accent" />
        {state === 'working' ? (
          <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.4 }}>Riconosco il capo…</motion.span>
        ) : (
          'Riconosciuto in automatico: controlla e salva'
        )}
      </span>
    </div>
  )
}

function Fade({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.45, ease }}>
      {children}
    </motion.div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <div className="eyebrow mb-3">{label}</div>
      {children}
    </section>
  )
}

function PickButton({ icon, label, hint, capture, multiple, onFiles }: { icon: ReactNode; label: string; hint?: string; capture?: boolean; multiple?: boolean; onFiles: (f: File[]) => void }) {
  return (
    <label className="panel flex h-20 cursor-pointer items-center justify-between px-5 transition-transform active:scale-[0.98]">
      <span>
        <span className="block text-[18px] font-semibold tracking-[-0.02em]">{label}</span>
        {hint && <span className="block text-[12px] text-muted">{hint}</span>}
      </span>
      {icon}
      <input
        type="file"
        accept="image/*"
        multiple={multiple}
        {...(capture ? { capture: 'environment' as const } : {})}
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
    </label>
  )
}

function ColorGrid({ value, onChange, allowNone }: { value?: string; onChange: (v?: string) => void; allowNone?: boolean }) {
  return (
    <div className="grid grid-cols-7 gap-y-3">
      {allowNone && (
        <button onClick={() => onChange(undefined)} className="flex flex-col items-center gap-1.5" aria-label="Nessuno">
          <span className={`flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-muted ${!value ? 'ring-1 ring-ink ring-offset-2 ring-offset-paper' : ''}`}>
            <X size={12} strokeWidth={1.5} className="text-muted" />
          </span>
        </button>
      )}
      {COLORS.map((c) => (
        <button key={c.id} onClick={() => onChange(c.id)} className="flex flex-col items-center gap-1.5" aria-label={c.label}>
          <ColorDot id={c.id} size={32} ring={value === c.id} />
        </button>
      ))}
      <div className="col-span-7 -mt-1 text-[12.5px] text-muted">{COLORS.find((c) => c.id === value)?.label ?? 'Nessuno'}</div>
    </div>
  )
}

/** Confronto prima/dopo con cursore trascinabile */
function Compare({ before, after }: { before: Blob; after: Blob }) {
  const b = useObjectUrl(before)
  const a = useObjectUrl(after)
  const [pos, setPos] = useState(50)
  const ref = useRef<HTMLDivElement>(null)
  const move = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)))
  }
  return (
    <div
      ref={ref}
      className="relative aspect-[4/5] w-full touch-none select-none overflow-hidden rounded-[24px] bg-paper-2"
      onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); move(e.clientX) }}
      onPointerMove={(e) => e.buttons && move(e.clientX)}
    >
      {b && <img src={b} className="absolute inset-0 h-full w-full object-contain" alt="" draggable={false} />}
      <div className="checker absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
        {a && <img src={a} className="lift h-full w-full object-contain p-6" alt="" draggable={false} />}
      </div>
      <div className="absolute inset-y-0 w-px bg-paper mix-blend-difference" style={{ left: `${pos}%` }} />
      <div
        className="absolute top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-paper text-[11px] tracking-widest text-ink shadow-lg"
        style={{ left: `${pos}%` }}
      >
        ‹ ›
      </div>
      <span className="eyebrow absolute bottom-3 left-3 !text-paper mix-blend-difference">Prima</span>
      <span className="eyebrow absolute bottom-3 right-3">Dopo</span>
    </div>
  )
}
