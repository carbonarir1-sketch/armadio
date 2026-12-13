import type { Category, Season } from './constants'

// ————— Tipi di capo —————
// Ogni tipo appartiene a una categoria e porta con sé dei valori tipici
// (eleganza, materiale, stagioni) che precompilano la scheda.

export interface GarmentType {
  id: string
  label: string
  category: Category
  formality: number
  material?: string
  seasons?: Season[]
  /** Genere per accordare il colore nel nome: m, f, mp (maschile plurale), fp */
  g?: 'm' | 'f' | 'mp' | 'fp'
  /** Descrizioni in inglese per il riconoscimento dalla foto */
  en?: string[]
  /** Proprietà usate dallo stylist */
  tags?: ('collo-alto' | 'colletto' | 'leggero' | 'sport' | 'sentiero' | 'cintura' | 'pioggia')[]
}

const W: Season[] = ['autunno', 'inverno']
const S: Season[] = ['primavera', 'estate']
const E: Season[] = ['estate']

export const GARMENT_TYPES: GarmentType[] = [
  // Top
  { id: 't-shirt', g: 'f', label: 'T-shirt', category: 'top', formality: 1, material: 'Cotone', en: ['a t-shirt', 'a short sleeve crew neck tee'] },
  { id: 'canotta', g: 'f', label: 'Canotta', category: 'top', formality: 1, material: 'Cotone', seasons: E, tags: ['leggero'], en: ['a tank top', 'a sleeveless vest top'] },
  { id: 'maglia-ml', g: 'f', label: 'Maglia a maniche lunghe', category: 'top', formality: 2, material: 'Cotone', en: ['a long sleeve t-shirt', 'a long sleeve jersey top'] },
  { id: 'polo', g: 'f', label: 'Polo', category: 'top', formality: 3, material: 'Cotone', seasons: S, tags: ['colletto'], en: ['a polo shirt', 'a short sleeve polo with collar'] },
  { id: 'camicia', g: 'f', label: 'Camicia', category: 'top', formality: 4, material: 'Cotone', tags: ['colletto'], en: ['a button-down shirt', 'a formal dress shirt'] },
  { id: 'camicia-jeans', g: 'f', label: 'Camicia di jeans', category: 'top', formality: 2, material: 'Denim', tags: ['colletto'], en: ['a denim shirt', 'a chambray button shirt'] },
  { id: 'camicia-lino', g: 'f', label: 'Camicia di lino', category: 'top', formality: 3, material: 'Lino', seasons: E, tags: ['colletto'], en: ['a linen shirt', 'a light linen button shirt'] },
  { id: 'camicia-flanella', g: 'f', label: 'Camicia di flanella', category: 'top', formality: 2, material: 'Cotone', seasons: W, tags: ['colletto'], en: ['a flannel shirt', 'a plaid checked flannel shirt'] },
  { id: 'blusa', g: 'f', label: 'Blusa', category: 'top', formality: 4, material: 'Seta', tags: ['colletto'], en: ['a blouse', 'a silk blouse for women'] },
  { id: 'top-sport', g: 'f', label: 'Maglia sportiva', category: 'top', formality: 1, material: 'Tecnico', tags: ['sport'], en: ['a sports t-shirt', 'a technical running top'] },
  // Maglieria
  { id: 'maglioncino', label: 'Maglioncino', category: 'maglia', formality: 3, material: 'Lana', en: ['a thin knit sweater', 'a fine knit crewneck jumper', 'a lightweight knitted pullover'] },
  { id: 'maglione', label: 'Maglione', category: 'maglia', formality: 2, material: 'Lana', seasons: W, en: ['a chunky knit sweater', 'a thick wool jumper', 'a knitted pullover sweater', 'a v-neck knit sweater'] },
  { id: 'dolcevita', label: 'Dolcevita', category: 'maglia', formality: 4, material: 'Lana', seasons: W, tags: ['collo-alto'], en: ['a turtleneck sweater', 'a roll neck jumper'] },
  { id: 'polo-maglia', g: 'f', label: 'Polo in maglia', category: 'maglia', formality: 3, material: 'Lana', tags: ['colletto'], en: ['a knitted polo sweater with an open collar', 'a long sleeve knit polo jumper'] },
  { id: 'cardigan', label: 'Cardigan', category: 'maglia', formality: 3, material: 'Lana', en: ['a cardigan', 'a button-up knit cardigan'] },
  { id: 'felpa', g: 'f', label: 'Felpa', category: 'maglia', formality: 1, material: 'Cotone', en: ['a sweatshirt', 'a crewneck sweatshirt', 'a cotton fleece pullover sweatshirt', 'a printed sweatshirt'] },
  { id: 'felpa-cappuccio', g: 'f', label: 'Felpa con cappuccio', category: 'maglia', formality: 1, material: 'Cotone', en: ['a hoodie', 'a hooded sweatshirt', 'a zip-up hoodie'] },
  { id: 'gilet-maglia', label: 'Gilet di maglia', category: 'maglia', formality: 3, material: 'Lana', en: ['a knitted sweater vest', 'a sleeveless knit vest'] },
  { id: 'pile', label: 'Pile', category: 'maglia', formality: 1, material: 'Tecnico', seasons: W, tags: ['sport'], en: ['a polar fleece jacket', 'a technical fleece for hiking'] },
  // Capispalla
  { id: 'giubbotto', label: 'Giubbotto', category: 'giacca', formality: 2, material: 'Poliestere', en: ['a casual jacket', 'a lightweight zip jacket'] },
  { id: 'giacca-jeans', g: 'f', label: 'Giacca di jeans', category: 'giacca', formality: 2, material: 'Denim', seasons: ['primavera', 'autunno'], en: ['a denim jacket', 'a jean jacket'] },
  { id: 'giubbotto-pelle', label: 'Giubbotto di pelle', category: 'giacca', formality: 3, material: 'Pelle', seasons: ['primavera', 'autunno'], en: ['a leather jacket', 'a black leather biker jacket'] },
  { id: 'bomber', label: 'Bomber', category: 'giacca', formality: 2, material: 'Poliestere', seasons: ['primavera', 'autunno'], en: ['a bomber jacket', 'a flight jacket'] },
  { id: 'overshirt', g: 'f', label: 'Giacca-camicia (overshirt)', category: 'giacca', formality: 3, material: 'Cotone', tags: ['colletto'], en: ['an overshirt shirt jacket', 'a heavy cotton shacket with chest pockets'] },
  { id: 'blazer', label: 'Blazer / Giacca', category: 'giacca', formality: 4, material: 'Lana', en: ['a blazer', 'a tailored suit jacket'] },
  { id: 'cappotto', label: 'Cappotto', category: 'giacca', formality: 4, material: 'Lana', seasons: W, en: ['a wool coat', 'a long overcoat'] },
  { id: 'trench', label: 'Trench', category: 'giacca', formality: 4, material: 'Cotone', seasons: ['primavera', 'autunno'], tags: ['pioggia'], en: ['a trench coat', 'a beige belted trench coat'] },
  { id: 'piumino', label: 'Piumino', category: 'giacca', formality: 2, material: 'Piumino', seasons: ['inverno'], en: ['a puffer jacket', 'a down jacket'] },
  { id: 'gilet-imbottito', label: 'Gilet imbottito', category: 'giacca', formality: 2, material: 'Piumino', seasons: W, en: ['a puffer vest', 'a padded sleeveless gilet'] },
  { id: 'parka', label: 'Parka', category: 'giacca', formality: 2, material: 'Tecnico', seasons: ['inverno'], tags: ['pioggia'], en: ['a parka', 'a hooded winter parka'] },
  { id: 'impermeabile', label: 'Impermeabile / K-way', category: 'giacca', formality: 1, material: 'Tecnico', tags: ['pioggia'], en: ['a rain jacket', 'a waterproof windbreaker'] },
  // Pantaloni
  { id: 'jeans', g: 'mp', label: 'Jeans', category: 'pantaloni', formality: 2, material: 'Denim', en: ['jeans', 'denim jeans trousers', 'blue denim jeans with five pockets', 'skinny jeans'] },
  { id: 'chino', g: 'mp', label: 'Chino', category: 'pantaloni', formality: 3, material: 'Cotone', en: ['chino trousers', 'cotton chinos'] },
  { id: 'sartoriale', label: 'Pantalone elegante', category: 'pantaloni', formality: 4, material: 'Lana', en: ['tailored dress trousers', 'formal suit trousers'] },
  { id: 'cargo', g: 'mp', label: 'Cargo', category: 'pantaloni', formality: 1, material: 'Cotone', en: ['cargo pants', 'cargo trousers with side pockets'] },
  { id: 'pantalone-lino', label: 'Pantalone di lino', category: 'pantaloni', formality: 3, material: 'Lino', seasons: E, en: ['linen trousers', 'loose linen pants'] },
  { id: 'velluto', label: 'Pantalone di velluto', category: 'pantaloni', formality: 3, material: 'Velluto', seasons: W, en: ['corduroy trousers', 'corduroy pants'] },
  { id: 'tuta', label: 'Pantalone della tuta', category: 'pantaloni', formality: 1, material: 'Cotone', en: ['track pants', 'jogger sweatpants', 'athletic track pants with elastic waist', 'sports trousers'] },
  { id: 'leggings', g: 'mp', label: 'Leggings', category: 'pantaloni', formality: 1, material: 'Tecnico', tags: ['sport'], en: ['leggings', 'sports tights'] },
  { id: 'gonna', g: 'f', label: 'Gonna', category: 'pantaloni', formality: 3, en: ['a skirt', 'a midi skirt', 'a mini skirt', 'a pleated skirt'] },
  // Pantaloni corti
  { id: 'shorts', g: 'mp', label: 'Pantaloncini', category: 'shorts', formality: 1, material: 'Cotone', seasons: E, en: ['shorts', 'casual cotton shorts'] },
  { id: 'bermuda', g: 'mp', label: 'Bermuda', category: 'shorts', formality: 2, material: 'Cotone', seasons: E, en: ['bermuda shorts', 'knee length shorts'] },
  { id: 'shorts-sport', g: 'mp', label: 'Pantaloncini sportivi', category: 'shorts', formality: 1, material: 'Tecnico', seasons: S, tags: ['sport'], en: ['running shorts', 'athletic sports shorts'] },
  { id: 'costume', label: 'Costume', category: 'shorts', formality: 1, material: 'Tecnico', seasons: E, en: ['swim shorts', 'swimming trunks'] },
  // Scarpe
  { id: 'sneakers', g: 'fp', label: 'Sneakers', category: 'scarpe', formality: 2, material: 'Pelle', en: ['sneakers', 'casual leather sneakers'] },
  { id: 'running', g: 'fp', label: 'Scarpe da running', category: 'scarpe', formality: 1, material: 'Tecnico', tags: ['sport'], en: ['running shoes', 'sports trainers'] },
  { id: 'mocassini', g: 'mp', label: 'Mocassini', category: 'scarpe', formality: 4, material: 'Pelle', en: ['loafers', 'leather loafers'] },
  { id: 'stringate', g: 'fp', label: 'Stringate (derby, oxford)', category: 'scarpe', formality: 5, material: 'Pelle', en: ['formal lace-up shoes', 'oxford dress shoes'] },
  { id: 'stivaletti', g: 'mp', label: 'Stivaletti', category: 'scarpe', formality: 4, material: 'Pelle', seasons: W, tags: ['sentiero'], en: ['ankle boots', 'chelsea boots'] },
  { id: 'stivali', g: 'mp', label: 'Stivali', category: 'scarpe', formality: 3, material: 'Pelle', seasons: W, en: ['knee high boots', 'tall boots'] },
  { id: 'scarponcini', g: 'mp', label: 'Scarponcini / Trekking', category: 'scarpe', formality: 1, material: 'Pelle', seasons: W, tags: ['sentiero'], en: ['hiking boots', 'trekking boots'] },
  { id: 'sandali', g: 'mp', label: 'Sandali', category: 'scarpe', formality: 2, material: 'Pelle', seasons: E, tags: ['leggero'], en: ['sandals', 'strappy sandals', 'leather sandals with straps', 'open toe sandals with ankle strap'] },
  { id: 'infradito', g: 'fp', label: 'Infradito / Ciabatte', category: 'scarpe', formality: 1, seasons: E, tags: ['leggero'], en: ['flip flops', 'rubber flip flops', 'pool slides'] },
  { id: 'espadrillas', g: 'fp', label: 'Espadrillas', category: 'scarpe', formality: 2, material: 'Tela', seasons: E, tags: ['leggero'], en: ['espadrilles', 'canvas espadrille shoes'] },
  { id: 'decollete', g: 'fp', label: 'Décolleté / Tacchi', category: 'scarpe', formality: 5, material: 'Pelle', en: ['high heels', 'pumps with heels', 'stiletto heels', "women's heeled shoes"] },
  // Accessori
  { id: 'cintura', g: 'f', label: 'Cintura', category: 'accessori', formality: 3, material: 'Pelle', tags: ['cintura'], en: ['a belt', 'a leather belt'] },
  { id: 'sciarpa', g: 'f', label: 'Sciarpa', category: 'accessori', formality: 3, material: 'Lana', seasons: W, en: ['a scarf', 'a knitted scarf', 'a printed silk scarf', 'a long woven stole'] },
  { id: 'cappello', label: 'Cappello', category: 'accessori', formality: 3, en: ['a hat', 'a fedora hat'] },
  { id: 'berretto', label: 'Berretto / Cuffia', category: 'accessori', formality: 1, material: 'Lana', seasons: W, en: ['a beanie', 'a knitted beanie hat'] },
  { id: 'cappellino', label: 'Cappellino', category: 'accessori', formality: 1, material: 'Cotone', en: ['a baseball cap', 'a cap with visor'] },
  { id: 'borsa', g: 'f', label: 'Borsa', category: 'accessori', formality: 3, material: 'Pelle', tags: ['cintura'], en: ['a handbag', 'a leather bag'] },
  { id: 'zaino', label: 'Zaino', category: 'accessori', formality: 1, en: ['a backpack', 'a rucksack'] },
  { id: 'occhiali', g: 'mp', label: 'Occhiali da sole', category: 'accessori', formality: 3, seasons: S, en: ['sunglasses', 'a pair of sunglasses'] },
  { id: 'orologio', label: 'Orologio', category: 'accessori', formality: 3, en: ['a wristwatch', 'a watch'] },
  { id: 'cravatta', g: 'f', label: 'Cravatta', category: 'accessori', formality: 5, material: 'Seta', en: ['a necktie', 'a tie'] },
  { id: 'guanti', g: 'mp', label: 'Guanti', category: 'accessori', formality: 3, seasons: ['inverno'], en: ['gloves', 'a pair of winter gloves'] },
]

export const typeById = (id?: string) => GARMENT_TYPES.find((t) => t.id === id)
export const typesOf = (c: Category) => GARMENT_TYPES.filter((t) => t.category === c)

/** Ricava il tipo dal nome, per i capi inseriti prima che esistesse il campo */
const NAME_HINTS: [RegExp, string][] = [
  [/dolcevita|collo alto|turtleneck/i, 'dolcevita'],
  [/canott|tank/i, 'canotta'],
  [/polo\b/i, 'polo'],
  [/camicia|oxford/i, 'camicia'],
  [/scarpon|trekking/i, 'scarponcini'],
  [/stivalett|chelsea/i, 'stivaletti'],
  [/sandal/i, 'sandali'],
  [/infradito|ciabatt/i, 'infradito'],
  [/running|corsa/i, 'running'],
  [/cintur/i, 'cintura'],
  [/felpa/i, 'felpa'],
  [/cardigan/i, 'cardigan'],
  [/piumin/i, 'piumino'],
  [/cappott/i, 'cappotto'],
  [/blazer/i, 'blazer'],
  [/jeans/i, 'jeans'],
  [/tuta/i, 'tuta'],
]
export function resolveType(it: { type?: string; name: string; notes: string }): GarmentType | undefined {
  const t = typeById(it.type)
  if (t) return t
  const text = `${it.name} ${it.notes}`
  for (const [re, id] of NAME_HINTS) if (re.test(text)) return typeById(id)
  return undefined
}
export const hasTag = (it: { type?: string; name: string; notes: string }, tag: NonNullable<GarmentType['tags']>[number]) =>
  !!resolveType(it)?.tags?.includes(tag)
