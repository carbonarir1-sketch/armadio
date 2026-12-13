// ————— Formule di look (dati, non codice) —————
// Ogni formula è un'intenzione di stile: quanto è curata, che stile ha, come usa colori e volumi,
// quali capi preferisce in ogni ruolo. Il motore la adatta al TUO armadio e la scarta se non la sostiene.
// I livelli (level) sono relativi all'armadio: 0 = i capi più rilassati che hai, 1 = i più curati.
// La formalità (form) è assoluta, sulla scala 1–5 dei capi.

import type { Slot } from '../../lib/outfit'
import type { StyleVec } from './features'

/** Strategia cromatica dell'intero outfit */
export type PaletteStrategy = 'neutri' | 'accento' | 'tono' | 'nero' | 'scuri' | 'chiari' | 'terrosi' | 'contrasto' | 'libero'
/** Regola dei volumi */
export type SilhouetteRule = 'bilanciata' | 'rilassata' | 'pulita' | 'libera'

export interface Formula {
  id: string
  label: string
  /** Una frase per spiegare l'idea */
  idea: string
  level: [number, number]
  form: [number, number]
  styles: Partial<StyleVec>
  /** Fascia di temperatura percepita in cui rende meglio */
  feel?: [number, number]
  palette: PaletteStrategy
  silhouette: SilhouetteRule
  /** Tipi di capo preferiti per ruolo (le alternative si accettano, con meno punti) */
  roles: Partial<Record<Slot, string[]>>
  /** Tipi che rompono la formula */
  avoid?: string[]
  /** Look sportivo/tecnico */
  sport?: boolean
  /** Denim su denim ammesso (con lavaggi diversi) */
  denim?: boolean
  /** Mescolare un capo curato con uno da strada è il punto */
  highLow?: boolean
  /** Un solo protagonista, il resto lo serve */
  statement?: boolean
  /** Vuole un terzo pezzo (overshirt, cardigan, giacca) anche se il meteo non lo chiede */
  thirdPiece?: boolean
  /** 0 = sicura e classica, 1 = audace */
  creative: number
}

const STREET_AVOID = ['stringate', 'cravatta', 'decollete']
const SMART_AVOID = ['felpa-cappuccio', 'tuta', 'leggings', 'running', 'top-sport', 'shorts-sport', 'cappellino', 'infradito', 'pile']

export const FORMULAS: Formula[] = [
  {
    id: 'clean-minimal', label: 'Clean minimal', idea: 'pochi capi essenziali, linee pulite e niente di superfluo',
    level: [0.15, 0.7], form: [1.8, 3.3], styles: { minimal: 1 }, palette: 'neutri', silhouette: 'pulita',
    roles: { top: ['t-shirt', 'maglia-ml', 'camicia'], maglia: ['maglioncino', 'felpa', 'dolcevita'], capospalla: ['cappotto', 'giubbotto', 'bomber', 'overshirt'], sotto: ['jeans', 'chino', 'sartoriale'], scarpe: ['sneakers', 'stivaletti'] },
    avoid: ['top-sport', 'camicia-flanella', 'cappellino', 'running'], creative: 0.1,
  },
  {
    id: 'elevated-casual', label: 'Elevated casual', idea: 'capi di tutti i giorni scelti con cura, con un pezzo più ricercato',
    level: [0.35, 0.75], form: [2.3, 3.6], styles: { minimal: 0.6, classico: 0.6 }, palette: 'accento', silhouette: 'bilanciata',
    roles: { top: ['t-shirt', 'polo', 'camicia', 'maglia-ml'], maglia: ['maglioncino', 'polo-maglia', 'cardigan'], capospalla: ['overshirt', 'giubbotto-pelle', 'blazer', 'trench'], sotto: ['chino', 'jeans', 'sartoriale'], scarpe: ['sneakers', 'mocassini', 'stivaletti'] },
    avoid: ['top-sport', 'tuta', 'leggings', 'running'], thirdPiece: true, creative: 0.2,
  },
  {
    id: 'streetwear', label: 'Streetwear contemporaneo', idea: 'volumi rilassati, felpe e sneakers, tutto calibrato',
    level: [0, 0.5], form: [1, 2.6], styles: { streetwear: 1, minimal: 0.3 }, palette: 'neutri', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'maglia-ml'], maglia: ['felpa', 'felpa-cappuccio'], capospalla: ['bomber', 'giubbotto', 'giacca-jeans', 'piumino', 'parka', 'giubbotto-pelle'], sotto: ['cargo', 'jeans', 'tuta'], scarpe: ['sneakers', 'running', 'scarponcini'], accessorio: ['cappellino', 'berretto', 'zaino'] },
    avoid: STREET_AVOID.concat(['mocassini', 'gilet-maglia']), creative: 0.35,
  },
  {
    id: 'old-money', label: 'Old money', idea: 'classici senza tempo, colori calmi e materiali nobili',
    level: [0.55, 1], form: [3, 4.6], styles: { classico: 1, sartoriale: 0.5 }, palette: 'neutri', silhouette: 'bilanciata',
    roles: { top: ['camicia', 'polo', 'camicia-lino'], maglia: ['maglioncino', 'cardigan', 'polo-maglia', 'gilet-maglia'], capospalla: ['blazer', 'cappotto', 'trench'], sotto: ['chino', 'sartoriale', 'pantalone-lino'], scarpe: ['mocassini', 'stringate'], accessorio: ['cintura', 'orologio'] },
    avoid: SMART_AVOID.concat(['cargo', 'felpa', 'bomber', 'piumino']), creative: 0.25,
  },
  {
    id: 'quiet-luxury', label: 'Quiet luxury', idea: 'lusso silenzioso: tinte unite, toni vicini, niente loghi',
    level: [0.5, 0.95], form: [2.8, 4.3], styles: { minimal: 0.8, classico: 0.6, sartoriale: 0.4 }, palette: 'tono', silhouette: 'pulita',
    roles: { top: ['t-shirt', 'maglia-ml', 'polo'], maglia: ['maglioncino', 'dolcevita', 'polo-maglia'], capospalla: ['cappotto', 'blazer', 'overshirt'], sotto: ['sartoriale', 'chino'], scarpe: ['mocassini', 'stivaletti', 'sneakers'] },
    avoid: SMART_AVOID.concat(['cargo', 'camicia-flanella']), creative: 0.3,
  },
  {
    id: 'scandi', label: 'Scandi minimal', idea: 'semplice e funzionale, toni chiari o naturali, volumi morbidi',
    level: [0.15, 0.6], form: [1.8, 3.1], styles: { minimal: 1, workwear: 0.3 }, palette: 'tono', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'maglia-ml'], maglia: ['maglione', 'maglioncino', 'cardigan'], capospalla: ['overshirt', 'cappotto', 'parka'], sotto: ['jeans', 'chino', 'pantalone-lino'], scarpe: ['sneakers', 'stivaletti'] },
    avoid: ['top-sport', 'stringate', 'cappellino'], creative: 0.3,
  },
  {
    id: 'workwear', label: 'Modern workwear', idea: 'capi da lavoro robusti, tele e denim, toni terrosi',
    level: [0.1, 0.55], form: [1.8, 3], styles: { workwear: 1, vintage: 0.3 }, feel: [-5, 22], palette: 'terrosi', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'camicia-jeans', 'camicia-flanella', 'maglia-ml'], maglia: ['maglione', 'felpa'], capospalla: ['overshirt', 'giacca-jeans', 'parka', 'giubbotto'], sotto: ['jeans', 'cargo', 'chino', 'velluto'], scarpe: ['scarponcini', 'stivaletti', 'sneakers'] },
    avoid: ['stringate', 'mocassini', 'top-sport', 'tuta', 'cravatta'], denim: true, creative: 0.35,
  },
  {
    id: 'smart-casual', label: 'Smart casual', idea: 'curato senza essere formale',
    level: [0.45, 0.8], form: [2.6, 3.7], styles: { classico: 0.7, minimal: 0.4, sartoriale: 0.3 }, palette: 'accento', silhouette: 'bilanciata',
    roles: { top: ['camicia', 'polo', 'maglia-ml'], maglia: ['maglioncino', 'polo-maglia', 'cardigan'], capospalla: ['blazer', 'overshirt', 'giubbotto', 'trench'], sotto: ['chino', 'jeans'], scarpe: ['mocassini', 'sneakers', 'stivaletti'] },
    avoid: SMART_AVOID, creative: 0.1,
  },
  {
    id: 'preppy', label: 'Preppy', idea: 'college americano: camicia, maglia sulle spalle, un colore allegro',
    level: [0.4, 0.75], form: [2.5, 3.6], styles: { classico: 1, vintage: 0.3 }, palette: 'accento', silhouette: 'bilanciata',
    roles: { top: ['camicia', 'polo'], maglia: ['maglioncino', 'cardigan', 'gilet-maglia'], capospalla: ['blazer', 'giubbotto', 'trench'], sotto: ['chino', 'bermuda', 'jeans'], scarpe: ['mocassini', 'sneakers', 'espadrillas'] },
    avoid: SMART_AVOID.concat(['cargo', 'parka']), creative: 0.4,
  },
  {
    id: 'business-casual', label: 'Business casual', idea: 'da ufficio, ordinato ma senza cravatta',
    level: [0.65, 0.95], form: [3.2, 4.3], styles: { sartoriale: 0.8, classico: 0.7 }, palette: 'neutri', silhouette: 'pulita',
    roles: { top: ['camicia', 'polo'], maglia: ['maglioncino', 'dolcevita'], capospalla: ['blazer', 'cappotto', 'trench'], sotto: ['sartoriale', 'chino'], scarpe: ['mocassini', 'stringate', 'stivaletti'], accessorio: ['cintura', 'orologio'] },
    avoid: SMART_AVOID.concat(['cargo', 'felpa', 'bomber', 'giacca-jeans', 'shorts', 'bermuda']), creative: 0.05,
  },
  {
    id: 'relaxed-tailoring', label: 'Sartoriale rilassato', idea: 'pezzi sartoriali portati morbidi, anche con una t-shirt',
    level: [0.5, 0.9], form: [2.8, 4], styles: { sartoriale: 0.8, minimal: 0.5, streetwear: 0.2 }, palette: 'tono', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'maglia-ml', 'camicia', 'polo'], maglia: ['maglioncino', 'dolcevita', 'polo-maglia'], capospalla: ['blazer', 'cappotto', 'overshirt'], sotto: ['sartoriale', 'pantalone-lino', 'chino'], scarpe: ['mocassini', 'sneakers'] },
    avoid: SMART_AVOID, creative: 0.45,
  },
  {
    id: 'modern-classic', label: 'Classico moderno', idea: 'il guardaroba elegante, essenziale e preciso',
    level: [0.75, 1], form: [3.5, 5], styles: { sartoriale: 1, classico: 0.6 }, palette: 'neutri', silhouette: 'pulita',
    roles: { top: ['camicia'], maglia: ['dolcevita', 'maglioncino'], capospalla: ['blazer', 'cappotto'], sotto: ['sartoriale'], scarpe: ['stringate', 'mocassini', 'stivaletti'], accessorio: ['cintura', 'orologio', 'cravatta'] },
    avoid: SMART_AVOID.concat(['cargo', 'felpa', 'jeans', 'giacca-jeans', 'bomber', 'sneakers']), creative: 0,
  },
  {
    id: 'athleisure', label: 'Athleisure', idea: 'capi sportivi portati in città, puliti e coordinati',
    level: [0, 0.35], form: [1, 2.2], styles: { sportivo: 0.8, streetwear: 0.5, minimal: 0.3 }, palette: 'tono', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'top-sport', 'maglia-ml'], maglia: ['felpa', 'felpa-cappuccio', 'pile'], capospalla: ['piumino', 'impermeabile', 'bomber', 'giubbotto'], sotto: ['tuta', 'leggings', 'shorts-sport', 'cargo'], scarpe: ['running', 'sneakers'] },
    avoid: ['stringate', 'mocassini', 'blazer', 'cappotto', 'sartoriale', 'camicia', 'cravatta'], sport: true, creative: 0.3,
  },
  {
    id: 'sporty', label: 'Sportivo', idea: 'pronto a muoversi: tecnico, leggero, comodo',
    level: [0, 0.25], form: [1, 1.8], styles: { sportivo: 1 }, palette: 'libero', silhouette: 'libera',
    roles: { top: ['top-sport', 't-shirt'], maglia: ['felpa', 'pile', 'felpa-cappuccio'], capospalla: ['impermeabile', 'piumino', 'giubbotto'], sotto: ['tuta', 'shorts-sport', 'leggings'], scarpe: ['running', 'sneakers'], accessorio: ['cappellino'] },
    avoid: ['stringate', 'mocassini', 'blazer', 'cappotto', 'sartoriale', 'camicia', 'jeans', 'cravatta', 'stivaletti'], sport: true, creative: 0.1,
  },
  {
    id: 'total-black', label: 'Total black', idea: 'tutto nero, giocato sulle texture',
    level: [0.15, 1], form: [1.5, 4.6], styles: { minimal: 0.7, streetwear: 0.3, sartoriale: 0.3 }, palette: 'nero', silhouette: 'pulita',
    roles: {}, avoid: ['top-sport'], creative: 0.5,
  },
  {
    id: 'tonal', label: 'Tono su tono', idea: 'una sola famiglia di colore in più sfumature',
    level: [0.15, 0.9], form: [1.5, 4], styles: { minimal: 0.7, classico: 0.4 }, palette: 'tono', silhouette: 'libera',
    roles: {}, avoid: ['top-sport'], creative: 0.45,
  },
  {
    id: 'mediterraneo', label: 'Estate mediterranea', idea: 'lino, toni chiari e scarpe leggere',
    level: [0.15, 0.75], form: [1.8, 3.4], styles: { classico: 0.7, minimal: 0.5 }, feel: [21, 45], palette: 'chiari', silhouette: 'rilassata',
    roles: { top: ['camicia-lino', 'polo', 't-shirt', 'camicia'], sotto: ['pantalone-lino', 'bermuda', 'chino', 'shorts'], scarpe: ['espadrillas', 'mocassini', 'sandali', 'sneakers'], accessorio: ['occhiali'] },
    avoid: ['top-sport', 'felpa-cappuccio', 'stivaletti', 'scarponcini', 'velluto'], creative: 0.25,
  },
  {
    id: 'urban-winter', label: 'Inverno urbano', idea: 'caldo e pratico per la città, strati robusti',
    level: [0.1, 0.7], form: [1.8, 3.4], styles: { minimal: 0.6, streetwear: 0.5 }, feel: [-20, 10], palette: 'neutri', silhouette: 'bilanciata',
    roles: { maglia: ['maglione', 'dolcevita', 'felpa-cappuccio', 'maglioncino'], capospalla: ['piumino', 'parka', 'cappotto'], sotto: ['jeans', 'cargo', 'velluto'], scarpe: ['stivaletti', 'scarponcini', 'sneakers'], accessorio: ['berretto', 'sciarpa', 'guanti'] },
    avoid: ['top-sport', 'mocassini', 'espadrillas'], creative: 0.2,
  },
  {
    id: 'vintage', label: 'Vintage casual', idea: 'sapore anni 70–90: denim vissuto, maglie, toni caldi',
    level: [0.1, 0.55], form: [1.5, 3], styles: { vintage: 1, workwear: 0.4 }, palette: 'terrosi', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'camicia-jeans', 'camicia-flanella', 'polo'], maglia: ['cardigan', 'maglione', 'felpa', 'gilet-maglia', 'polo-maglia'], capospalla: ['giacca-jeans', 'giubbotto-pelle', 'overshirt'], sotto: ['jeans', 'velluto', 'chino'], scarpe: ['sneakers', 'stivaletti', 'mocassini'] },
    avoid: ['top-sport', 'stringate', 'tuta', 'piumino'], denim: true, creative: 0.5,
  },
  {
    id: 'high-low', label: 'High-low', idea: 'un capo elegante insieme a uno da strada, voluto',
    level: [0.3, 0.75], form: [2, 3.6], styles: { streetwear: 0.6, sartoriale: 0.6 }, palette: 'neutri', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'maglia-ml'], maglia: ['felpa', 'felpa-cappuccio', 'dolcevita'], capospalla: ['blazer', 'cappotto', 'trench', 'giubbotto-pelle'], sotto: ['sartoriale', 'jeans', 'cargo'], scarpe: ['sneakers', 'mocassini', 'stivaletti'] },
    avoid: ['top-sport', 'cravatta'], highLow: true, creative: 0.7,
  },
  {
    id: 'statement', label: 'Un pezzo protagonista', idea: 'un solo capo forte, tutto il resto gli fa da cornice',
    level: [0.15, 0.85], form: [1.5, 4], styles: {}, palette: 'accento', silhouette: 'libera',
    roles: {}, avoid: ['top-sport'], statement: true, creative: 0.7,
  },
  {
    id: 'weekend', label: 'Weekend', idea: 'comodo e rilassato, ma in ordine',
    level: [0, 0.4], form: [1, 2.6], styles: { minimal: 0.4, streetwear: 0.4, workwear: 0.2 }, palette: 'libero', silhouette: 'rilassata',
    roles: { top: ['t-shirt', 'maglia-ml', 'polo'], maglia: ['felpa', 'felpa-cappuccio', 'maglione', 'cardigan'], capospalla: ['giubbotto', 'giacca-jeans', 'bomber', 'piumino'], sotto: ['jeans', 'chino', 'cargo', 'shorts', 'bermuda'], scarpe: ['sneakers'] },
    avoid: ['stringate', 'cravatta', 'blazer'], creative: 0.1,
  },
  {
    id: 'evening-casual', label: 'Sera casual', idea: 'per la sera: toni scuri, un tocco curato',
    level: [0.45, 0.85], form: [2.5, 3.9], styles: { minimal: 0.6, sartoriale: 0.5, streetwear: 0.2 }, palette: 'scuri', silhouette: 'pulita',
    roles: { top: ['camicia', 't-shirt', 'maglia-ml', 'polo'], maglia: ['dolcevita', 'maglioncino', 'polo-maglia'], capospalla: ['giubbotto-pelle', 'blazer', 'cappotto', 'bomber'], sotto: ['jeans', 'sartoriale', 'chino'], scarpe: ['stivaletti', 'mocassini', 'sneakers'] },
    avoid: SMART_AVOID, creative: 0.3,
  },
  {
    id: 'layered-autumn', label: 'Strati d\'autunno', idea: 'tre strati che si vedono, toni caldi',
    level: [0.2, 0.7], form: [1.8, 3.4], styles: { workwear: 0.5, classico: 0.4, minimal: 0.3 }, feel: [5, 17], palette: 'terrosi', silhouette: 'bilanciata',
    roles: { top: ['t-shirt', 'camicia', 'camicia-flanella', 'camicia-jeans'], maglia: ['maglione', 'cardigan', 'maglioncino', 'gilet-maglia', 'felpa'], capospalla: ['overshirt', 'giacca-jeans', 'trench', 'giubbotto', 'parka'], sotto: ['jeans', 'chino', 'velluto'], scarpe: ['stivaletti', 'scarponcini', 'sneakers'] },
    avoid: ['top-sport', 'shorts', 'espadrillas'], thirdPiece: true, creative: 0.3,
  },
  {
    id: 'minimal-evening', label: 'Sera minimal', idea: 'essenziale e scuro, con un capo sartoriale',
    level: [0.55, 1], form: [3, 4.6], styles: { minimal: 0.9, sartoriale: 0.6 }, palette: 'scuri', silhouette: 'pulita',
    roles: { top: ['t-shirt', 'maglia-ml', 'camicia'], maglia: ['dolcevita', 'maglioncino'], capospalla: ['blazer', 'cappotto', 'giubbotto-pelle'], sotto: ['sartoriale', 'jeans'], scarpe: ['stivaletti', 'mocassini'] },
    avoid: SMART_AVOID.concat(['cargo', 'camicia-flanella']), creative: 0.35,
  },
  {
    id: 'color-block', label: 'Color blocking', idea: 'due colori pieni che dialogano, il resto neutro',
    level: [0.1, 0.65], form: [1.3, 3.2], styles: { streetwear: 0.5, minimal: 0.3 }, palette: 'contrasto', silhouette: 'libera',
    roles: {}, avoid: ['top-sport'], creative: 0.85,
  },
]

export const formulaById = (id?: string) => FORMULAS.find((f) => f.id === id)
