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

const CACHE_KEY = 'atelier.weather'

export async function fetchWeather(place: Place): Promise<WeatherSnapshot> {
  const params = new URLSearchParams({
    latitude: place.lat.toFixed(3),
    longitude: place.lon.toFixed(3),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,weather_code',
    timezone: 'auto',
    forecast_days: '1',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
  if (!res.ok) throw new Error('Meteo non disponibile')
  const j = await res.json()
  const d = j.daily
  const w: WeatherSnapshot = {
    tMin: Math.round(d.temperature_2m_min[0]),
    tMax: Math.round(d.temperature_2m_max[0]),
    precipProb: d.precipitation_probability_max?.[0] ?? 0,
    precipSum: d.precipitation_sum?.[0] ?? 0,
    wind: Math.round(d.wind_speed_10m_max?.[0] ?? 0),
    code: d.weather_code?.[0] ?? 0,
    place: place.name,
  }
  localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), w }))
  return w
}

/** Ultimo meteo salvato (utile offline) */
export function cachedWeather(): WeatherSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const { at, w } = JSON.parse(raw)
    return Date.now() - at < 12 * 3600 * 1000 ? w : null
  } catch {
    return null
  }
}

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
