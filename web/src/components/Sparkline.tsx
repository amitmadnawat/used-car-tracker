// A tiny price-history line. Imported prices (from earlier notes) are drawn
// dashed; prices the tracker saw itself are solid.

import type { PricePoint } from '../types'
import { rupees } from '../lib/format'

export function Sparkline({ points, width = 140, height = 36 }: { points: PricePoint[]; width?: number; height?: number }) {
  if (points.length < 2) return null
  const prices = points.map((p) => p.price)
  const lo = Math.min(...prices)
  const hi = Math.max(...prices)
  const span = hi - lo || 1
  const x = (i: number) => 4 + (i / (points.length - 1)) * (width - 8)
  const y = (v: number) => 4 + (1 - (v - lo) / span) * (height - 8)
  const seg = (from: number, to: number) => points.slice(from, to + 1).map((p, k) => `${k ? 'L' : 'M'}${x(from + k)},${y(p.price)}`).join('')
  const firstLive = points.findIndex((p) => p.origin === 'live')
  const title = points.map((p) => `${p.date}: ${rupees(p.price)}${p.origin === 'imported' ? ' (from notes)' : ''}`).join('\n')
  return (
    <svg width={width} height={height} className="spark" role="img" aria-label="Price history">
      <title>{title}</title>
      {firstLive !== 0 && <path d={seg(0, firstLive < 0 ? points.length - 1 : firstLive)} className="spark-imported" />}
      {firstLive >= 0 && <path d={seg(firstLive, points.length - 1)} className="spark-live" />}
      <circle cx={x(points.length - 1)} cy={y(prices[prices.length - 1])} r={2.5} className="spark-dot" />
    </svg>
  )
}
