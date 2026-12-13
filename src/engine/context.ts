// ————— Context Intelligence: cosa fai oggi —————
// Ogni occasione dice al motore quanto essere curato, quanto pratico/comodo e cosa è escluso.
// "level" è relativo al TUO armadio: 0 = i capi più rilassati che hai, 1 = i più curati.

export type Tone = 'auto' | 'casual' | 'smart' | 'elegante' | 'sportivo'
export type LookKind = Exclude<Tone, 'auto'>

export interface Occasion {
  id: string
  label: string
  level: number
  /** Look sportivo/tecnico */
  sport?: boolean
  /** Shorts ammessi (se fa caldo) */
  shortsOk: boolean
  /** 0–1: quanto conta stare comodi */
  comfort: number
  /** 0–1: quanto conta la praticità (camminare, muoversi, mezzi) */
  practical: number
}

export const OCCASIONS: Occasion[] = [
  { id: 'quotidiano', label: 'Tutti i giorni', level: 0.35, shortsOk: true, comfort: 0.5, practical: 0.6 },
  { id: 'lavoro', label: 'Lavoro', level: 0.7, shortsOk: false, comfort: 0.4, practical: 0.5 },
  { id: 'universita', label: 'Università', level: 0.35, shortsOk: true, comfort: 0.6, practical: 0.7 },
  { id: 'cena', label: 'Cena fuori', level: 0.65, shortsOk: false, comfort: 0.3, practical: 0.2 },
  { id: 'aperitivo', label: 'Aperitivo', level: 0.55, shortsOk: true, comfort: 0.3, practical: 0.3 },
  { id: 'appuntamento', label: 'Appuntamento', level: 0.7, shortsOk: false, comfort: 0.2, practical: 0.2 },
  { id: 'serata', label: 'Serata', level: 0.6, shortsOk: false, comfort: 0.3, practical: 0.3 },
  { id: 'discoteca', label: 'Discoteca', level: 0.55, shortsOk: false, comfort: 0.3, practical: 0.4 },
  { id: 'cerimonia', label: 'Cerimonia', level: 1, shortsOk: false, comfort: 0.1, practical: 0.1 },
  { id: 'evento', label: 'Evento elegante', level: 0.95, shortsOk: false, comfort: 0.1, practical: 0.1 },
  { id: 'viaggio', label: 'Viaggio', level: 0.3, shortsOk: true, comfort: 0.9, practical: 0.9 },
  { id: 'passeggiata', label: 'Passeggiata', level: 0.3, shortsOk: true, comfort: 0.7, practical: 0.8 },
  { id: 'sport', label: 'Sport', level: 0, sport: true, shortsOk: true, comfort: 1, practical: 1 },
  { id: 'commissioni', label: 'Commissioni', level: 0.25, shortsOk: true, comfort: 0.7, practical: 0.9 },
  { id: 'vacanza', label: 'Vacanza', level: 0.35, shortsOk: true, comfort: 0.7, practical: 0.6 },
  { id: 'relax', label: 'Relax', level: 0.1, shortsOk: true, comfort: 1, practical: 0.5 },
  { id: 'sorprendimi', label: 'Sorprendimi', level: 0.5, shortsOk: true, comfort: 0.4, practical: 0.4 },
]
export const occasionById = (id?: string) => OCCASIONS.find((o) => o.id === id)

export const TONES: { id: Tone; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'casual', label: 'Casual' },
  { id: 'smart', label: 'Smart casual' },
  { id: 'elegante', label: 'Elegante' },
  { id: 'sportivo', label: 'Sportivo' },
]
const TONE_LEVEL: Record<LookKind, number> = { sportivo: 0, casual: 0.25, smart: 0.6, elegante: 1 }
const isLook = (x?: string): x is LookKind => !!x && x in TONE_LEVEL

export interface ResolvedContext {
  occasion: Occasion
  /** Livello di cura relativo all'armadio (prima degli aggiustamenti di stile e mood) */
  level: number
  /** Il "tipo" di look che ne risulta */
  look: LookKind
  shortsOk: boolean
}

/**
 * Occasione + tono → contesto. Il tono "auto" segue l'occasione; un tono scelto la corregge.
 * Accetta ancora i vecchi valori (casual/smart/elegante/sportivo passati come occasione).
 */
export function resolveContext(occasionId?: string, tone: Tone = 'auto', sorpresa = Math.random): ResolvedContext {
  let occ = occasionById(occasionId)
  if (!occ && isLook(occasionId)) {
    tone = occasionId
    occ = occasionById('quotidiano')
  }
  occ ??= OCCASIONS[0]
  let level = isLook(tone) ? TONE_LEVEL[tone] : occ.level
  // "Sorprendimi": un livello diverso ogni volta (la creatività vera arriva con le formule, fase 3)
  if (occ.id === 'sorprendimi' && !isLook(tone)) level = Math.round(sorpresa() * 10) / 10
  const look: LookKind = isLook(tone) ? tone : occ.sport ? 'sportivo' : level >= 0.85 ? 'elegante' : level >= 0.5 ? 'smart' : 'casual'
  return { occasion: occ, level, look, shortsOk: occ.shortsOk && look !== 'elegante' }
}
