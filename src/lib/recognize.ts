import { analyzeImage } from '../intelligence/clip'
import type { AnalysisHint } from '../intelligence/clip-core'
import type { GarmentAnalysis } from '../intelligence/profile'
import { colorById } from './constants'
import { typeById, type GarmentType } from './garments'

// ————— Riconoscimento del tipo di capo, tutto sul telefono —————
// L'analisi vera (FashionCLIP) gira in un Web Worker: vedi src/intelligence/clip*.ts.
// Ogni analisi produce anche l'"impronta" del capo, che viene salvata nel suo profilo.

export interface TypeGuess {
  type: GarmentType
  /** Peso relativo 0–1 tra i tipi (non è una probabilità calibrata) */
  p: number
}

/** Tipi più probabili + impronta del capo */
export async function analyzeGarment(
  src: Blob,
  onProgress?: (ratio: number) => void,
  hint?: AnalysisHint,
): Promise<{ guesses: TypeGuess[]; embedding: Float32Array; analysis: GarmentAnalysis }> {
  const { top, embedding, analysis } = await analyzeImage(src, onProgress, hint)
  const guesses = top.map(([id, p]) => ({ type: typeById(id)!, p })).filter((g) => g.type)
  return { guesses, embedding, analysis }
}

/** I tipi più probabili, dal più al meno probabile */
export async function recognizeType(src: Blob, onProgress?: (ratio: number) => void): Promise<TypeGuess[]> {
  return (await analyzeGarment(src, onProgress)).guesses
}

/** Sopra questa soglia il riconoscimento è abbastanza sicuro da confermare in blocco */
export const CONFIDENT = 0.6

/** Accorda il colore al capo: "camicia bianca", "jeans neri", "sneakers bianche" */
const FORMS: Record<string, [string, string, string, string]> = {
  // m, f, mp, fp
  nero: ['nero', 'nera', 'neri', 'nere'],
  bianco: ['bianco', 'bianca', 'bianchi', 'bianche'],
  grigio: ['grigio', 'grigia', 'grigi', 'grigie'],
  azzurro: ['azzurro', 'azzurra', 'azzurri', 'azzurre'],
  rosso: ['rosso', 'rossa', 'rossi', 'rosse'],
  giallo: ['giallo', 'gialla', 'gialli', 'gialle'],
  verde: ['verde', 'verde', 'verdi', 'verdi'],
  marrone: ['marrone', 'marrone', 'marroni', 'marroni'],
  arancione: ['arancione', 'arancione', 'arancioni', 'arancioni'],
  fantasia: ['a fantasia', 'a fantasia', 'a fantasia', 'a fantasia'],
}
function inflect(color: string, g: GarmentType['g'] = 'm'): string {
  const c = color.toLowerCase()
  const f = FORMS[c]
  if (!f) return c // beige, blu, cammello, blu navy…: invariabili
  return f[['m', 'f', 'mp', 'fp'].indexOf(g)]
}

/** Nome da catalogo: "Maglione blu navy", "Camicia bianca" */
export const autoName = (t: GarmentType, colorId?: string) => {
  const col = colorById(colorId)?.label
  return `${t.label.split(' / ')[0].split(' (')[0]} ${col ? inflect(col, t.g) : ''}`.trim()
}
