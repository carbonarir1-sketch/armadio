// ————— Attributi dei capi: cosa proviamo a riconoscere con FashionCLIP —————
// Ogni classe ha più descrizioni in inglese (il modello è addestrato in inglese) per ridurre l'effetto di una frase sola.
// "{n}" diventa il nome del capo per la sua categoria (top, maglione, giacca…).
// Le descrizioni si trasformano in impronte sul PC: scripts/build-attribute-embeddings.mjs

import type { Category } from '../lib/constants'

export interface AttrClass {
  id: string
  label: string
  prompts: string[]
}
export interface AttrDef {
  id: string
  label: string
  applies: Category[]
  classes: AttrClass[]
  /** Solo per capi di jeans */
  denimOnly?: boolean
  /** Profilo a più dimensioni (punteggi), non un valore unico */
  profile?: boolean
}

export const NOUN: Record<Category, string> = {
  top: 'top',
  maglia: 'sweater',
  giacca: 'jacket',
  pantaloni: 'pair of trousers',
  shorts: 'pair of shorts',
  scarpe: 'pair of shoes',
  accessori: 'accessory',
}

const UPPER: Category[] = ['top', 'maglia', 'giacca']
const APPAREL: Category[] = ['top', 'maglia', 'giacca', 'pantaloni', 'shorts']

export const ATTRIBUTES: AttrDef[] = [
  {
    id: 'fantasia', label: 'Fantasia', applies: APPAREL,
    classes: [
      { id: 'unita', label: 'Tinta unita', prompts: ['a plain solid color {n} with no pattern', 'a {n} in one single color'] },
      { id: 'righe', label: 'Righe', prompts: ['a striped {n}', 'a {n} with stripes'] },
      { id: 'quadri', label: 'Quadri', prompts: ['a plaid checked {n}', 'a tartan check {n}'] },
      { id: 'fantasia', label: 'Fantasia', prompts: ['a {n} with an all-over printed pattern', 'a {n} with a floral or geometric pattern'] },
    ],
  },
  {
    id: 'grafica', label: 'Grafiche e loghi', applies: UPPER,
    classes: [
      { id: 'nessuna', label: 'Nessuna', prompts: ['a plain {n} without any logo or text', 'a clean minimal {n} with no graphics'] },
      { id: 'piccola', label: 'Logo piccolo', prompts: ['a {n} with a small logo on the chest', 'a {n} with a tiny embroidered logo'] },
      { id: 'grande', label: 'Grafica grande', prompts: ['a {n} with a big graphic print or large lettering', 'a {n} with a large logo across the front'] },
    ],
  },
  {
    id: 'volume', label: 'Volume', applies: UPPER,
    classes: [
      { id: 'aderente', label: 'Aderente', prompts: ['a slim fitted {n}', 'a tight fitting {n}'] },
      { id: 'regolare', label: 'Regolare', prompts: ['a regular fit {n}', 'a classic fit {n}'] },
      { id: 'ampio', label: 'Ampio / oversize', prompts: ['an oversized boxy {n}', 'a loose baggy {n} with dropped shoulders'] },
    ],
  },
  {
    id: 'gamba', label: 'Gamba', applies: ['pantaloni'],
    classes: [
      { id: 'stretta', label: 'Stretta', prompts: ['slim skinny trousers', 'tapered narrow leg pants'] },
      { id: 'dritta', label: 'Dritta', prompts: ['straight leg regular trousers', 'classic straight fit pants'] },
      { id: 'ampia', label: 'Ampia', prompts: ['wide leg baggy trousers', 'loose relaxed wide pants'] },
    ],
  },
  {
    id: 'lunghezza', label: 'Lunghezza', applies: UPPER,
    classes: [
      { id: 'corta', label: 'Corta (cropped)', prompts: ['a cropped short {n}', 'a {n} that ends above the waist'] },
      { id: 'normale', label: 'Normale', prompts: ['a regular length {n}', 'a {n} that ends at the hips'] },
      { id: 'lunga', label: 'Lunga', prompts: ['a long {n} that covers the hips', 'a longline {n}'] },
    ],
  },
  {
    id: 'collo', label: 'Collo', applies: ['top', 'maglia'],
    classes: [
      { id: 'girocollo', label: 'Girocollo', prompts: ['a crew neck {n}', 'a round neck {n}'] },
      { id: 'scollo-v', label: 'Scollo a V', prompts: ['a v-neck {n}'] },
      { id: 'collo-alto', label: 'Collo alto', prompts: ['a turtleneck {n}', 'a high neck {n}'] },
      { id: 'colletto', label: 'Colletto', prompts: ['a {n} with a shirt collar', 'a {n} with a polo collar'] },
      { id: 'cappuccio', label: 'Cappuccio', prompts: ['a hooded {n}', 'a {n} with a hood'] },
    ],
  },
  {
    id: 'chiusura', label: 'Chiusura', applies: ['maglia', 'giacca', 'top'],
    classes: [
      { id: 'nessuna', label: 'Nessuna', prompts: ['a pullover {n} without zip or buttons', 'a slip-on {n}'] },
      { id: 'zip', label: 'Zip', prompts: ['a {n} with a full zip', 'a zip-up {n}'] },
      { id: 'bottoni', label: 'Bottoni', prompts: ['a {n} with buttons', 'a button-up {n}'] },
    ],
  },
  {
    id: 'superficie', label: 'Superficie', applies: APPAREL,
    classes: [
      { id: 'liscia', label: 'Liscia', prompts: ['a {n} made of smooth plain woven fabric'] },
      { id: 'maglia', label: 'Maglia', prompts: ['a knitted {n}', 'a {n} in chunky knit'] },
      { id: 'felpata', label: 'Felpata', prompts: ['a {n} made of soft cotton fleece jersey', 'a sweatshirt fabric {n}'] },
      { id: 'denim', label: 'Denim', prompts: ['a denim {n}', 'a jeans fabric {n}'] },
      { id: 'pelle', label: 'Pelle', prompts: ['a leather {n}', 'a shiny leather {n}'] },
      { id: 'lana', label: 'Lana lavorata', prompts: ['a {n} made of textured wool', 'a boucle wool {n}'] },
      { id: 'tecnico', label: 'Tecnico', prompts: ['a {n} made of shiny technical nylon', 'a sporty polyester {n}'] },
    ],
  },
  {
    id: 'vissuto', label: 'Effetto vissuto', applies: APPAREL,
    classes: [
      { id: 'no', label: 'No', prompts: ['a clean new looking {n}', 'a crisp {n}'] },
      { id: 'si', label: 'Sì', prompts: ['a washed faded {n}', 'a distressed vintage {n}'] },
    ],
  },
  {
    id: 'lavaggio', label: 'Lavaggio denim', applies: ['pantaloni', 'shorts', 'giacca', 'top'], denimOnly: true,
    classes: [
      { id: 'chiaro', label: 'Chiaro', prompts: ['light wash denim', 'bleached light blue jeans'] },
      { id: 'medio', label: 'Medio', prompts: ['medium blue wash denim', 'classic blue jeans'] },
      { id: 'scuro', label: 'Scuro', prompts: ['dark indigo rinse denim', 'raw dark blue jeans'] },
      { id: 'nero', label: 'Nero', prompts: ['black denim', 'washed black jeans'] },
    ],
  },
  {
    id: 'stile', label: 'Stile', applies: APPAREL.concat(['scarpe', 'accessori']), profile: true,
    classes: [
      { id: 'minimal', label: 'Minimal', prompts: ['a minimalist clean {n}', 'a simple understated {n}'] },
      { id: 'streetwear', label: 'Streetwear', prompts: ['a streetwear {n}', 'an urban skate style {n}'] },
      { id: 'sartoriale', label: 'Sartoriale', prompts: ['a tailored smart {n}', 'an elegant formal {n}'] },
      { id: 'classico', label: 'Classico / old money', prompts: ['a classic preppy {n}', 'an old money quiet luxury {n}'] },
      { id: 'workwear', label: 'Workwear', prompts: ['a rugged workwear {n}', 'a utility work {n}'] },
      { id: 'sportivo', label: 'Sportivo', prompts: ['a sporty athletic {n}', 'an athleisure {n} for the gym'] },
      { id: 'vintage', label: 'Vintage', prompts: ['a vintage retro {n}', 'a washed 90s style {n}'] },
    ],
  },
]

export const attrById = (id: string) => ATTRIBUTES.find((a) => a.id === id)
