import { ChevronDown } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import type { AttributeValue, GarmentProfile } from '../db/db'
import { colorById, type Category } from '../lib/constants'
import { ATTRIBUTES } from '../intelligence/attribute-defs'
import { Chip, ease } from './ui'

// ————— Dettagli avanzati del capo —————
// Ciò che l'app ha capito dalla foto, con il grado di sicurezza. Tutto correggibile con un tocco:
// le correzioni sono "manuali" e nessuna rianalisi le sovrascrive.

const CONF_LABEL = { alta: 'stima sicura', media: 'stima probabile', bassa: 'stima incerta' } as const
const STYLE_LABEL: Record<string, string> = {
  minimal: 'Minimal', streetwear: 'Streetwear', sartoriale: 'Sartoriale', classico: 'Classico', workwear: 'Workwear', sportivo: 'Sportivo', vintage: 'Vintage',
}

export function AdvancedDetails({
  profile,
  category,
  denim,
  overrides,
  onOverride,
  colorLabel,
  onUseColor,
  analyzing,
}: {
  profile?: Partial<GarmentProfile>
  category: Category
  denim: boolean
  overrides: Record<string, string | null>
  onOverride: (attr: string, value: string | null) => void
  colorLabel: string
  onUseColor: (id: string) => void
  analyzing: boolean
}) {
  const [open, setOpen] = useState(false)
  const attrs = profile?.attributes ?? {}
  const current = (id: string): AttributeValue | undefined => {
    if (id in overrides) return overrides[id] == null ? undefined : { value: overrides[id]!, confidence: 'alta', source: 'manuale' }
    return attrs[id]
  }
  const defs = ATTRIBUTES.filter((a) => !a.profile && a.applies.includes(category) && (!a.denimOnly || denim))
  const dominant = profile?.palette?.[0]?.label
  const styles = Object.entries(profile?.styles ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3)
  const known = defs.filter((d) => current(d.id)).length

  return (
    <section>
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between rounded-2xl bg-paper-2 px-4 py-3.5 text-left">
        <span>
          <span className="block text-[15px] font-medium">Dettagli avanzati</span>
          <span className="block text-[12.5px] text-muted">
            {analyzing ? 'Analizzo la foto…' : profile?.attributes ? `Stimati dalla foto · ${known} di ${defs.length} riconosciuti` : 'Disponibili dopo l’analisi della foto'}
          </span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }}>
          <ChevronDown size={18} strokeWidth={1.6} className="text-muted" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }} className="overflow-hidden">
            <div className="space-y-6 px-1 pt-5">
              {/* Palette vera */}
              {!!profile?.palette?.length && (
                <div>
                  <div className="eyebrow mb-2">Colori rilevati</div>
                  <div className="flex h-9 w-full overflow-hidden rounded-xl">
                    {profile.palette.map((p, i) => (
                      <div key={i} style={{ background: p.hex, width: `${p.share * 100}%` }} title={`${Math.round(p.share * 100)}%`} />
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
                    {profile.palette.map((p, i) => (
                      <span key={i}>
                        {colorById(p.label)?.label} {Math.round(p.share * 100)}%
                      </span>
                    ))}
                    {profile.colorStats && <span className="text-muted">· sottotono {profile.colorStats.undertone}</span>}
                  </div>
                  {dominant && dominant !== colorLabel && (
                    <button onClick={() => onUseColor(dominant)} className="mt-2 text-[13px] font-medium text-accent">
                      Usa «{colorById(dominant)?.label}» come colore principale
                    </button>
                  )}
                </div>
              )}

              {/* Attributi */}
              {defs.map((d) => {
                const v = current(d.id)
                return (
                  <div key={d.id}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <span className="eyebrow">{d.label}</span>
                      <span className="text-[11.5px] text-muted">{v ? (v.source === 'manuale' ? 'scelto da te' : CONF_LABEL[v.confidence]) : 'non so'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {d.classes.map((c) => (
                        <Chip
                          key={c.id}
                          on={v?.value === c.id}
                          onClick={() => onOverride(d.id, v?.value === c.id && v.source === 'manuale' ? null : c.id)}
                          className={`!h-8 !px-3 !text-[12.5px] ${v?.value === c.id && v.source !== 'manuale' && v.confidence === 'bassa' ? 'opacity-60' : ''}`}
                        >
                          {c.label}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )
              })}

              {/* Profilo di stile e punteggi */}
              {styles.length > 0 && (
                <div>
                  <div className="eyebrow mb-2">Stile (stima)</div>
                  <div className="space-y-1.5">
                    {styles.map(([k, w]) => (
                      <div key={k} className="flex items-center gap-3 text-[13px]">
                        <span className="w-24 shrink-0 text-ink-2">{STYLE_LABEL[k] ?? k}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                          <div className="h-full rounded-full bg-ink" style={{ width: `${Math.round(w * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {profile?.scores && (
                    <p className="mt-3 text-[12.5px] text-muted">
                      Eleganza stimata {String(profile.scores.formality).replace('.', ',')} su 5 · raffinatezza {Math.round(profile.scores.refinement * 100)}% · sportività{' '}
                      {Math.round(profile.scores.sportiness * 100)}%
                    </p>
                  )}
                </div>
              )}
              <p className="text-[12px] leading-relaxed text-muted">
                Sono stime dalla foto: la vestibilità su di te e il tessuto reale una foto non li dice con certezza. Tocca per correggere; tocca di nuovo per tornare alla stima.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
