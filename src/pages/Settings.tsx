import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Upload } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../db/db'
import { exportBackup, importBackup, saveFile } from '../lib/backup'
import { needsAnalysis, runReanalysis, useReanalysis } from '../intelligence/reanalyze'
import { COLORS } from '../lib/constants'
import { useSetting, type StyleId } from '../lib/settings'
import { Chip, ColorDot, PageHeader, useToast } from '../components/ui'
import { BlindCompareSection } from '../components/BlindCompare'

const STYLES: { id: StyleId; label: string; hint: string }[] = [
  { id: 'classico', label: 'Classico', hint: 'Un tocco più elegante, colori sobri' },
  { id: 'minimal', label: 'Minimal', hint: 'Neutri, linee pulite, niente fantasie' },
  { id: 'casual', label: 'Casual', hint: 'Comodo e rilassato' },
  { id: 'sportivo', label: 'Sportivo', hint: 'Il più informale possibile' },
  { id: 'audace', label: 'Audace', hint: 'Più colore, più contrasto' },
]

export function Settings() {
  const toast = useToast()
  const [prefs, setPrefs] = useSetting('stylePrefs')
  const [backupBusy, setBackupBusy] = useState('')
  const [usage, setUsage] = useState('')
  const votes = useLiveQuery(() => db.outfits.toArray().then((o) => ({ up: o.filter((x) => x.rating > 0).length, down: o.filter((x) => x.rating < 0).length })), [])

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB usati sul dispositivo`)
    })
  }, [backupBusy])

  const toggleColor = (list: 'favColors' | 'avoidColors', id: string) => {
    const other = list === 'favColors' ? 'avoidColors' : 'favColors'
    const on = prefs[list].includes(id)
    setPrefs({
      ...prefs,
      [list]: on ? prefs[list].filter((c) => c !== id) : [...prefs[list], id],
      [other]: prefs[other].filter((c) => c !== id), // un colore non può essere in entrambe le liste
    })
  }

  async function resetTaste() {
    if (!confirm('Dimenticare tutti i like e dislike? Il diario resta.')) return
    const all = await db.outfits.toArray()
    await db.transaction('rw', db.outfits, async () => {
      for (const o of all) if (o.rating) await db.outfits.update(o.id, { rating: 0 })
    })
    toast('Gusti azzerati')
  }

  async function doExport() {
    setBackupBusy('Preparo il backup…')
    try {
      const { file, count } = await exportBackup((r) => setBackupBusy(`Preparo il backup… ${Math.round(r * 100)}%`))
      await saveFile(file)
      toast(`Backup di ${count} capi pronto`)
    } catch (e) {
      toast(`Errore: ${(e as Error).message}`)
    } finally {
      setBackupBusy('')
    }
  }

  async function doImport(f?: File) {
    if (!f) return
    if (!confirm('Importare il backup? I capi con lo stesso id verranno sovrascritti, gli altri restano.')) return
    setBackupBusy('Importo…')
    try {
      const r = await importBackup(f)
      runReanalysis()
      toast(`Importati ${r.items} capi e ${r.outfits} outfit`)
    } catch (e) {
      toast(`Errore: ${(e as Error).message}`)
    } finally {
      setBackupBusy('')
    }
  }

  return (
    <div style={{ paddingBottom: 'calc(var(--nav-space) + 40px)' }}>
      <PageHeader kicker="Preferenze e backup" compact="Profilo" title="Il tuo profilo" />

      <Section title="Il mio stile" note="Lo stylist ne tiene conto ogni giorno. Il mood che scegli nello Stylist vale solo per quel giorno.">
        <div className="eyebrow mb-3">Stile</div>
        <div className="flex flex-wrap gap-2">
          {STYLES.map((st) => (
            <Chip key={st.id} on={prefs.style === st.id} onClick={() => setPrefs({ ...prefs, style: prefs.style === st.id ? null : st.id })}>
              {st.label}
            </Chip>
          ))}
        </div>
        <p className="mt-2 min-h-[18px] text-[12.5px] text-muted">{STYLES.find((x) => x.id === prefs.style)?.hint ?? 'Nessuno stile: decide solo il contesto.'}</p>

        <div className="eyebrow mb-3 mt-7">Colori che ami</div>
        <ColorPick selected={prefs.favColors} onToggle={(id) => toggleColor('favColors', id)} />
        <div className="eyebrow mb-3 mt-7">Colori da evitare</div>
        <ColorPick selected={prefs.avoidColors} onToggle={(id) => toggleColor('avoidColors', id)} cross />
      </Section>

      <Section title="Gusti imparati" note="Ogni like e dislike nello Stylist insegna quali capi e abbinamenti preferisci. Anche gli outfit che indossi contano un po’.">
        <div className="flex items-baseline gap-6">
          <span className="text-[28px] font-semibold tracking-[-0.03em]">{votes?.up ?? 0}<span className="ml-1.5 text-[13px] text-muted">mi piace</span></span>
          <span className="text-[28px] font-semibold tracking-[-0.03em]">{votes?.down ?? 0}<span className="ml-1.5 text-[13px] text-muted">non mi piace</span></span>
        </div>
        {(votes?.up || votes?.down) ? (
          <button className="mt-4 text-[13px] text-muted underline underline-offset-4" onClick={resetTaste}>
            Azzera i gusti
          </button>
        ) : null}
      </Section>

      <AnalysisSection />

      <Section title="Confronto alla cieca" note="Due outfit per la stessa giornata: uno dal nuovo stylist, uno dal vecchio, in ordine casuale. Scegli quello che metteresti: è il modo vero per capire se il nuovo è migliore.">
        <BlindCompareSection />
      </Section>

      <Section title="Backup" note="Un unico file .zip con capi, foto, diario e ciò che lo stylist ha imparato. Fallo ogni tanto e prima di cambiare telefono.">
        <div className="grid gap-3">
          <button className="btn-ink" onClick={doExport} disabled={!!backupBusy}>
            <Download size={16} strokeWidth={1.5} /> Esporta armadio
          </button>
          <label className={`btn bg-paper text-ink ${backupBusy ? 'pointer-events-none opacity-40' : ''}`}>
            <Upload size={16} strokeWidth={1.5} /> Importa backup
            <input type="file" accept="application/zip,.zip,application/json,.json" className="hidden" onChange={(e) => doImport(e.target.files?.[0])} />
          </label>
        </div>
        {backupBusy && <p className="mt-3 text-[13px] text-ink-2">{backupBusy}</p>}
        {usage && <p className="mt-4 text-[12.5px] text-muted">{usage}</p>}
      </Section>

      <p className="mt-12 text-center text-[13px] text-muted">Atelier · v0.1</p>
    </div>
  )
}

function ColorPick({ selected, onToggle, cross }: { selected: string[]; onToggle: (id: string) => void; cross?: boolean }) {
  return (
    <div className="grid grid-cols-7 gap-y-3">
      {COLORS.map((c) => {
        const on = selected.includes(c.id)
        return (
          <button key={c.id} onClick={() => onToggle(c.id)} className="relative flex justify-center" aria-label={c.label} aria-pressed={on}>
            <span className={`transition-opacity duration-300 ${selected.length && !on ? 'opacity-35' : ''}`}>
              <ColorDot id={c.id} size={30} ring={on} />
            </span>
            {on && cross && <span className="pointer-events-none absolute top-1/2 h-[1.5px] w-9 -translate-y-1/2 rotate-45 bg-accent" />}
          </button>
        )
      })}
    </div>
  )
}

/** Quanti capi l'app ha già "studiato" con l'analisi attuale, e rianalisi completa a richiesta */
function AnalysisSection() {
  const r = useReanalysis()
  const stats = useLiveQuery(async () => {
    const [items, profiles] = await Promise.all([db.items.toArray(), db.profiles.toArray()])
    const by = new Map(profiles.map((p) => [p.itemId, p]))
    const real = items.filter((i) => !i.draft)
    return { total: real.length, ok: real.filter((i) => !needsAnalysis(i, by.get(i.id))).length }
  }, [r.running, r.done])
  return (
    <Section title="Analisi dei capi" note="L'app studia ogni capo sul telefono: colori veri, fantasia, forma, stile. Serve allo stylist per capire cosa abbinare.">
      <p className="text-[14px] text-ink-2">
        {r.running ? `Analizzo… ${r.done} di ${r.total}` : stats ? `${stats.ok} capi su ${stats.total} analizzati` : '—'}
      </p>
      {r.error && <p className="mt-1 text-[12.5px] text-muted">Interrotta: {r.error}. Riprende da sola al prossimo avvio con la rete.</p>}
      <button className="btn bg-paper mt-4 w-full text-ink" disabled={r.running} onClick={() => runReanalysis({ force: true })}>
        Rianalizza tutti i capi
      </button>
    </Section>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="panel mx-4 mt-5 p-5">
      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
      {note && <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}
