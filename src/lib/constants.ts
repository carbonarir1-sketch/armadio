// ————— Vocabolario dell'armadio —————

export const CATEGORIES = [
  { id: 'top', label: 'Top', plural: 'Top' },
  { id: 'maglia', label: 'Felpa / Maglione', plural: 'Maglieria' },
  { id: 'giacca', label: 'Giacca / Cappotto', plural: 'Capispalla' },
  { id: 'pantaloni', label: 'Pantaloni', plural: 'Pantaloni' },
  { id: 'shorts', label: 'Shorts', plural: 'Shorts' },
  { id: 'scarpe', label: 'Scarpe', plural: 'Scarpe' },
  { id: 'accessori', label: 'Accessori', plural: 'Accessori' },
] as const
export type Category = (typeof CATEGORIES)[number]['id']
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c

export const STATUSES = [
  { id: 'pulito', label: 'Pulito' },
  { id: 'lavatrice', label: 'In lavatrice' },
  { id: 'stirare', label: 'Da stirare' },
] as const
export type Status = (typeof STATUSES)[number]['id']
export const statusLabel = (s: Status) => STATUSES.find((x) => x.id === s)?.label ?? s

export const SEASONS = [
  { id: 'primavera', label: 'Primavera' },
  { id: 'estate', label: 'Estate' },
  { id: 'autunno', label: 'Autunno' },
  { id: 'inverno', label: 'Inverno' },
] as const
export type Season = (typeof SEASONS)[number]['id']

export const MATERIALS = [
  'Cotone', 'Lino', 'Lana', 'Cashmere', 'Seta', 'Denim', 'Pelle', 'Camoscio',
  'Poliestere', 'Tecnico', 'Viscosa', 'Velluto', 'Piumino', 'Tela', 'Altro',
]

export const FORMALITY_LABELS = ['', 'Sportivo', 'Casual', 'Smart casual', 'Elegante', 'Black tie']

// Palette colori: "neutral" = si abbina con tutto
export interface ColorDef {
  id: string
  label: string
  hex: string
  neutral: boolean
  hue?: number // tonalità in gradi, per l'armonia
}
export const COLORS: ColorDef[] = [
  { id: 'nero', label: 'Nero', hex: '#141414', neutral: true },
  { id: 'bianco', label: 'Bianco', hex: '#F7F6F2', neutral: true },
  { id: 'panna', label: 'Panna', hex: '#EAE2D0', neutral: true },
  { id: 'grigio', label: 'Grigio', hex: '#8E8E8C', neutral: true },
  { id: 'antracite', label: 'Antracite', hex: '#3B3C3E', neutral: true },
  { id: 'beige', label: 'Beige', hex: '#CDBB9B', neutral: true },
  { id: 'cammello', label: 'Cammello', hex: '#B08550', neutral: true },
  { id: 'marrone', label: 'Marrone', hex: '#5C3D2A', neutral: true },
  { id: 'navy', label: 'Blu navy', hex: '#1F2A44', neutral: true },
  { id: 'denim', label: 'Denim', hex: '#4D6A8E', neutral: true },
  { id: 'azzurro', label: 'Azzurro', hex: '#9CC3E0', neutral: false, hue: 205 },
  { id: 'blu', label: 'Blu', hex: '#2D58B8', neutral: false, hue: 222 },
  { id: 'oliva', label: 'Verde oliva', hex: '#6B6B3A', neutral: true },
  { id: 'verde', label: 'Verde', hex: '#2F7A4D', neutral: false, hue: 145 },
  { id: 'salvia', label: 'Salvia', hex: '#9DAE94', neutral: false, hue: 105 },
  { id: 'rosso', label: 'Rosso', hex: '#B3261E', neutral: false, hue: 2 },
  { id: 'bordeaux', label: 'Bordeaux', hex: '#6B1F2A', neutral: false, hue: 350 },
  { id: 'rosa', label: 'Rosa', hex: '#E8A9B5', neutral: false, hue: 345 },
  { id: 'arancio', label: 'Arancione', hex: '#E06A2C', neutral: false, hue: 22 },
  { id: 'terracotta', label: 'Terracotta', hex: '#B5563A', neutral: false, hue: 15 },
  { id: 'giallo', label: 'Giallo', hex: '#E8C547', neutral: false, hue: 48 },
  { id: 'senape', label: 'Senape', hex: '#C79A2B', neutral: false, hue: 42 },
  { id: 'viola', label: 'Viola', hex: '#5E3A87', neutral: false, hue: 270 },
  { id: 'lilla', label: 'Lilla', hex: '#B9A5D6', neutral: false, hue: 265 },
  { id: 'multicolore', label: 'Fantasia', hex: 'conic-gradient(#B3261E,#E8C547,#2F7A4D,#2D58B8,#5E3A87,#B3261E)', neutral: false },
]
export const colorById = (id?: string) => COLORS.find((c) => c.id === id)

export const OCCASIONS = [
  { id: 'lavoro', label: 'Lavoro', formality: [3, 4] },
  { id: 'serata', label: 'Serata', formality: [3, 5] },
  { id: 'palestra', label: 'Palestra', formality: [1, 1] },
  { id: 'appuntamento', label: 'Appuntamento', formality: [3, 4] },
  { id: 'montagna', label: 'Montagna', formality: [1, 2] },
  { id: 'relax', label: 'Relax', formality: [1, 2] },
] as const
export type Occasion = (typeof OCCASIONS)[number]['id']
export const occasionById = (id: Occasion) => OCCASIONS.find((o) => o.id === id)!
