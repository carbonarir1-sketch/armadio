import type { WeatherSnapshot } from '../db/db'

// Open-Meteo: gratuito e senza chiave. https://open-meteo.com

export interface Place {
  lat: number
  lon: number
  name?: string
}

export function getPosition(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Geolocalizzazione non disponibile'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Permesso posizione negato' : 'Posizione non disponibile')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 30 * 60 * 1000 },
    )
  })
}

export async function searchCity(q: string): Promise<Place[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=it&format=json`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Ricerca città non riuscita')
  const j = await res.json()
  return (j.results ?? []).map((r: { latitude: number; longitude: number; name: string; admin1?: string; country_code?: string }) => ({
    lat: r.latitude,
    lon: r.longitude,
    name: [r.name, r.admin1].filter(Boolean).join(', '),
  }))
}

// ————— Previsioni orarie —————
// Scarico le previsioni ora per ora (oggi e domani) e le riassumo per la fascia oraria in cui sarò fuori.
// L'ultima previsione resta salvata: senza rete si usa quella, con la sua data.

export type DayWindow = 'giornata' | 'mattina' | 'pomeriggio' | 'sera'
export const WINDOWS: { id: DayWindow; label: string; from: number; to: number }[] = [
  { id: 'giornata', label: 'Tutto il giorno', from: 8, to: 22 },
  { id: 'mattina', label: 'Mattina', from: 7, to: 13 },
  { id: 'pomeriggio', label: 'Pomeriggio', from: 12, to: 19 },
  { id: 'sera', label: 'Sera', from: 18, to: 24 },
]
/** La fascia più probabile in base all'ora attuale */
export const defaultWindow = (h = new Date().getHours()): DayWindow => (h < 11 ? 'giornata' : h < 17 ? 'pomeriggio' : 'sera')

export interface Forecast {
  fetchedAt: number
  place?: string
  hourly: { time: string[]; temp: number[]; feel: number[]; prob: number[]; precip: number[]; wind: number[]; hum: number[]; code: number[] }
}

const FORECAST_KEY = 'atelier.forecast'

export async function fetchForecast(place: Place): Promise<Forecast> {
  const params = new URLSearchParams({
    latitude: place.lat.toFixed(3),
    longitude: place.lon.toFixed(3),
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,relative_humidity_2m,weather_code',
    timezone: 'auto',
    forecast_days: '2',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
  if (!res.ok) throw new Error('Meteo non disponibile')
  const h = (await res.json()).hourly
  const f: Forecast = {
    fetchedAt: Date.now(),
    place: place.name,
    hourly: {
      time: h.time,
      temp: h.temperature_2m,
      feel: h.apparent_temperature,
      prob: h.precipitation_probability ?? h.time.map(() => 0),
      precip: h.precipitation ?? h.time.map(() => 0),
      wind: h.wind_speed_10m,
      hum: h.relative_humidity_2m ?? h.time.map(() => 60),
      code: h.weather_code ?? h.time.map(() => 0),
    },
  }
  localStorage.setItem(FORECAST_KEY, JSON.stringify(f))
  return f
}

/** Ultima previsione salvata, di qualunque età (la data si mostra all'utente) */
export function cachedForecast(): Forecast | null {
  try {
    const raw = localStorage.getItem(FORECAST_KEY)
    return raw ? (JSON.parse(raw) as Forecast) : null
  } catch {
    return null
  }
}

const localDate = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

/** Riassume la previsione per la fascia oraria scelta (oggi; se la previsione è vecchia, il primo giorno disponibile) */
export function snapshotFor(f: Forecast, win: DayWindow, source: 'live' | 'cache' = 'live', today = localDate()): WeatherSnapshot {
  const w = WINDOWS.find((x) => x.id === win)!
  const days = [...new Set(f.hourly.time.map((t) => t.slice(0, 10)))]
  const day = days.includes(today) ? today : days[days.length - 1]
  const idx = f.hourly.time
    .map((t, i) => [t, i] as const)
    .filter(([t]) => {
      const d = t.slice(0, 10)
      const hr = Number(t.slice(11, 13))
      return (d === day && hr >= w.from && hr < Math.min(w.to, 24)) || (w.to > 24 && d > day && hr < w.to - 24)
    })
    .map(([, i]) => i)
  const pick = (a: number[]) => (idx.length ? idx.map((i) => a[i]) : a.slice(0, 24))
  const temp = pick(f.hourly.temp), feel = pick(f.hourly.feel)
  const r = (x: number) => Math.round(x)
  return {
    tMin: r(Math.min(...temp)),
    tMax: r(Math.max(...temp)),
    feelMin: r(Math.min(...feel)),
    feelMax: r(Math.max(...feel)),
    precipProb: Math.max(...pick(f.hourly.prob)),
    precipSum: Math.round(pick(f.hourly.precip).reduce((a, b) => a + b, 0) * 10) / 10,
    wind: r(Math.max(...pick(f.hourly.wind))),
    humidity: r(pick(f.hourly.hum).reduce((a, b) => a + b, 0) / Math.max(1, idx.length || 24)),
    code: Math.max(...pick(f.hourly.code)),
    place: f.place,
    window: win,
    source,
    fetchedAt: f.fetchedAt,
  }
}

/** Meteo inserito a mano (senza rete o per un altro giorno) */
export function manualSnapshot(temp: number, rain: boolean, wind: boolean): WeatherSnapshot {
  return {
    tMin: temp - 3, tMax: temp + 3, feelMin: temp - 3 - (wind ? 2 : 0), feelMax: temp + 3 - (wind ? 2 : 0),
    precipProb: rain ? 80 : 0, precipSum: rain ? 3 : 0, wind: wind ? 35 : 5, code: rain ? 61 : 2, source: 'manuale',
  }
}

/** Temperatura percepita di riferimento: usa quella oraria del modello quando c'è */
export const feelOf = (w: WeatherSnapshot) =>
  w.feelMin != null && w.feelMax != null ? (w.feelMin + w.feelMax) / 2 : (w.tMin + w.tMax) / 2 - (isWindy(w) ? 2 : 0)

export const isRainy = (w: WeatherSnapshot) => w.precipProb >= 50 || w.precipSum >= 1.5
export const isWindy = (w: WeatherSnapshot) => w.wind >= 30

export function weatherLabel(code: number): string {
  if (code === 0) return 'Sereno'
  if (code <= 2) return 'Poco nuvoloso'
  if (code === 3) return 'Coperto'
  if (code <= 48) return 'Nebbia'
  if (code <= 57) return 'Pioviggine'
  if (code <= 67) return 'Pioggia'
  if (code <= 77) return 'Neve'
  if (code <= 82) return 'Rovesci'
  if (code <= 86) return 'Neve a tratti'
  return 'Temporale'
}
