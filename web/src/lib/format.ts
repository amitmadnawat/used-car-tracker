// Small formatting helpers for Indian prices and distances.

/** 1076768 -> "₹10.77 L"; 25000000 -> "₹2.5 Cr"; 45000 -> "₹45,000" */
export function rupees(value: number | null | undefined): string {
  if (value == null) return '—'
  if (value >= 10_000_000) return `₹${trim(value / 10_000_000)} Cr`
  if (value >= 100_000) return `₹${trim(value / 100_000)} L`
  return `₹${value.toLocaleString('en-IN')}`
}

function trim(n: number): string {
  return n.toFixed(2).replace(/\.?0+$/, '')
}

export function km(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${value.toLocaleString('en-IN')} km`
}

export function ordinal(n: number | null | undefined): string {
  if (n == null) return '—'
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

export function daysAgo(isoDate: string): string {
  // Compare calendar days in the viewer's time zone, so a car first seen this
  // morning reads "today" rather than "yesterday".
  const then = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate)
  const today = new Date()
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(today) - startOf(then)) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

export const TRANSMISSION_SHORT: Record<string, string> = {
  TC_AT: 'Torque-converter AT',
  DCT: 'DCT',
  CVT: 'CVT',
  AMT: 'AMT',
  EV: 'Electric',
  AT_UNKNOWN: 'Automatic',
  IMT: 'iMT',
  MT: 'Manual',
}

export const PRIORITY_LABEL = {
  high: 'High · every 4 hours',
  normal: 'Normal · twice a day',
  low: 'Low · once a day',
} as const

/** Compact lakh form for headline numbers: 1076768 -> "₹10.8L". */
export function lakh(value: number): string {
  if (value >= 10_000_000) return `₹${(value / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`
  return `₹${(value / 100_000).toFixed(1).replace(/\.0$/, '')}L`
}

export const SOURCE_NAME: Record<string, string> = { cars24: 'Cars24', carwale: 'CarWale', cardekho: 'CarDekho', olx: 'OLX', manual: 'Added by hand' }

/** "Kokar, Ranchi": the area, with the city added when the area doesn't already name it. */
export function place(l: { area: string | null; city: string }): string {
  const city = l.city || 'Bangalore'
  if (!l.area) return city
  return l.area.toLowerCase().includes(city.toLowerCase()) ? l.area : `${l.area}, ${city}`
}
