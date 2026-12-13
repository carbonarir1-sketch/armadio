// ————— Motore 2.0: la spiegazione dell'outfit —————
// Dice la verità su come è stato costruito: formula, colori, meteo, gusti. Niente frasi fatte che non corrispondono ai dati.

import type { WeatherSnapshot } from '../../db/db'
import { categoryLabel, colorById } from '../../lib/constants'
import { pairKey } from '../../lib/outfit'
import { resolveType } from '../../lib/garments'
import type { Ctx } from './ctx'
import type { Feat } from './features'
import type { Formula } from './formulas'
import type { Breakdown } from './score'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const itemName = (f: Feat) =>
  (f.it.name || `${resolveType(f.it)?.label ?? categoryLabel(f.it.category)} ${colorById(f.it.colorPrimary)?.label.toLowerCase() ?? ''}`).trim().toLowerCase()

const HARMONY_TEXT: Record<string, (acc: string[]) => string> = {
  'total black': () => 'Total black: il nero su nero vive di texture diverse.',
  'tono su tono': () => 'Tono su tono: una famiglia di colore in più sfumature.',
  'neutri caldi': () => 'Neutri caldi, morbidi e facili.',
  'neutri freddi': () => 'Neutri freddi, puliti e ordinati.',
  neutri: () => 'Palette tutta neutra.',
  'neutri con un accento': (a) => `Base neutra con un solo accento: ${a[0] ?? 'colore'}.`,
  'colore protagonista': (a) => `Il ${a[0] ?? 'colore'} è protagonista, il resto lo accompagna.`,
  'colori analoghi': (a) => `Colori vicini tra loro (${a.join(' e ')}): armonia morbida.`,
  complementari: (a) => `Complementari: ${a.join(' e ')} si esaltano a vicenda.`,
  'complementari divisi': (a) => `${cap(a.join(' e '))}: contrasto voluto, bilanciato dai neutri.`,
  'due colori in contrasto': (a) => `${cap(a.join(' e '))} insieme: un contrasto audace.`,
  'molti colori': () => 'Tanti colori insieme: un look vivace.',
}

/** L'outfit rispetta davvero la formula (capi e strategia di colore)? */
export const faithful = (_f: Formula, s: Breakdown) => s.parts.formula >= 0.8 && s.harmony.strategyOk

export function explain(o: Feat[], f: Formula | null, s: Breakdown, ctx: Ctx, w: WeatherSnapshot | null, opts: { locked?: Feat[] } = {}): string {
  const parts: string[] = []
  const locked = opts.locked ?? []
  if (locked.length === 1) parts.push(`Tutto costruito attorno a ${itemName(locked[0])}.`)
  else if (locked.length > 1) parts.push(`Tengo fermi ${locked.map(itemName).join(' e ')}.`)
  // Il nome della formula è nel titolino; qui l'idea, solo se l'outfit la rispetta davvero
  if (f && faithful(f, s)) parts.push(`${cap(f.idea)}.`)
  // Il protagonista
  const hero = s.hero ? o.find((x) => x.id === s.hero) : undefined
  if (hero && !locked.includes(hero) && f?.statement) parts.push(`Protagonista: ${itemName(hero)}.`)
  // I colori (con la verità sui mood che l'armadio non permette)
  const kind = s.harmony.kind.split(',')[0]
  let colorText = HARMONY_TEXT[kind]?.(s.harmony.accents) ?? ''
  if (s.harmony.kind.includes('alto contrasto')) colorText = colorText.replace(/\.$/, ', con un bel contrasto chiaro-scuro.')
  const core = o.filter((x) => x.slot !== 'accessorio')
  if (ctx.mood.black && kind !== 'total black') {
    const blacks = core.filter((x) => x.it.colorPrimary === 'nero').length
    colorText = blacks ? 'Nero dove possibile: non hai abbastanza capi neri puliti per un total black.' : 'Niente capi neri puliti: il total black oggi non riesco a farlo.'
  }
  if (ctx.mood.color > 0 && s.harmony.chromaW < 0.08) colorText = 'Non ho capi colorati puliti da proporti: resto sui neutri.'
  if (colorText) parts.push(colorText)
  // Meteo e strati
  if (w) {
    const outer = o.find((x) => x.slot === 'capospalla') ?? o.find((x) => x.slot === 'maglia')
    if (ctx.rain && !ctx.indoor) parts.push(o.find((x) => x.slot === 'capospalla')?.rainOk ? 'Pioggia: un capospalla che ripara.' : 'Pioggia in arrivo: tieni il capospalla chiuso e niente camoscio.')
    else if (ctx.layered && outer) parts.push(`Escursione (${w.tMin}° → ${w.tMax}°): a strati, nelle ore calde puoi togliere ${itemName(outer)}.`)
    else if (ctx.feel < 8) parts.push(`Freddo (${w.tMin}°–${w.tMax}°): strati caldi.`)
    else if (ctx.feel > 25) parts.push(`Caldo (${w.tMax}°): capi leggeri.`)
  }
  // Silhouette, solo quando la forma è misurata con un minimo di fiducia
  const bottom = o.find((x) => x.slot === 'sotto')
  const upper = o.find((x) => x.slot === 'maglia') ?? o.find((x) => x.slot === 'top')
  if (bottom?.leg === 'ampia' && bottom.shapeConf >= 0.4 && upper && (upper.cropped || upper.boxy) && f?.silhouette === 'rilassata')
    parts.push('Gamba ampia e parte alta corta: proporzioni rilassate ma in equilibrio.')
  // Nota personale
  const t = ctx.taste
  let bestPair: [Feat, Feat, number] | null = null
  for (let i = 0; i < o.length; i++)
    for (let j = i + 1; j < o.length; j++) {
      const v = t.pair.get(pairKey(o[i].id, o[j].id)) ?? 0
      if (v >= 0.9 && (!bestPair || v > bestPair[2])) bestPair = [o[i], o[j], v]
    }
  const rest = o.filter((x) => !locked.includes(x))
  const now = Date.parse(ctx.today)
  const loved = rest.filter((x) => (t.item.get(x.id) ?? 0) >= 0.9).sort((a, b) => (t.item.get(b.id) ?? 0) - (t.item.get(a.id) ?? 0))[0]
  const forgotten = rest.find((x) => x.it.lastWorn && (now - Date.parse(x.it.lastWorn)) / 86400000 > 21)
  const fresh = rest.find((x) => !x.it.lastWorn && x.it.wearCount === 0 && x.slot !== 'accessorio')
  if (bestPair) parts.push(`${cap(itemName(bestPair[0]))} con ${itemName(bestPair[1])}: un abbinamento che ti è già piaciuto.`)
  else if (loved) parts.push(`Riprendo ${itemName(loved)}, che ti piace.`)
  else if (forgotten) parts.push(`Rispolvero ${itemName(forgotten)}, che non metti da un po’.`)
  else if (fresh && parts.length < 4) parts.push(`Prima uscita per ${itemName(fresh)}.`)
  return parts.join(' ')
}
