// Price history of one car since we started tracking it.
//
// Prices change in steps (a seller lowers the price on a given day), so the
// line is drawn as steps and carried on to today. Hover or touch shows the
// price on that day. Prices from the owner's earlier notes are dashed.

import { useEffect, useRef, useState } from 'react'
import type { PricePoint } from '../types'
import { lakh, rupees } from '../lib/format'

const H = 170
const PAD = { top: 14, right: 14, bottom: 26, left: 48 }
const DAY = 86_400_000

const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export function PriceChart({ points, current, until }: { points: PricePoint[]; current: number | null; until?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(480)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = points.map((p) => ({ t: Date.parse(`${p.date}T12:00:00`), price: p.price, imported: p.origin === 'imported' }))
  if (!pts.length && current) pts.push({ t: Date.now(), price: current, imported: false })
  if (!pts.length) return <p className="muted">No price history yet.</p>

  // A sold or delisted car's line stops on the day it was last seen.
  const today = until ? Date.parse(until) : Date.now()
  const t0 = Math.min(pts[0].t, today - DAY)
  const t1 = Math.max(today, pts[pts.length - 1].t)
  const prices = pts.map((p) => p.price)
  let lo = Math.min(...prices)
  let hi = Math.max(...prices)
  const pad = Math.max((hi - lo) * 0.15, hi * 0.02)
  lo -= pad
  hi += pad
  const iw = w - PAD.left - PAD.right
  const ih = H - PAD.top - PAD.bottom
  const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * iw
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * ih

  // Step path: hold each price until the next change, then on to today.
  const seg = (from: number, to: number) => {
    let d = `M${x(pts[from].t)},${y(pts[from].price)}`
    for (let i = from + 1; i <= to; i++) d += `H${x(pts[i].t)}V${y(pts[i].price)}`
    return d
  }
  const firstLive = pts.findIndex((p) => !p.imported)
  const livePath = firstLive >= 0 ? seg(firstLive, pts.length - 1) + `H${x(t1)}` : ''
  const importedPath = firstLive !== 0 ? seg(0, firstLive < 0 ? pts.length - 1 : firstLive) : ''

  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15]
  const dayTicks = [t0, (t0 + t1) / 2, t1]

  // Price in effect at time t.
  const at = (t: number) => {
    let p = pts[0]
    for (const q of pts) if (q.t <= t) p = q
    return p
  }
  const onMove = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    const px = Math.min(Math.max(clientX - r.left, PAD.left), w - PAD.right)
    setHover(t0 + ((px - PAD.left) / iw) * (t1 - t0))
  }
  const hp = hover != null ? at(hover) : null
  const first = pts[0]
  const last = pts[pts.length - 1]
  const change = last.price - first.price

  return (
    <div className="price-chart">
      <div className="chart-summary">
        <span>
          Tracked since <strong>{fmtDay(first.t)}</strong> at {rupees(first.price)}
        </span>
        <span className={change < 0 ? 'down' : change > 0 ? 'up' : ''}>
          {change === 0 ? 'No change yet' : `${change < 0 ? '▼' : '▲'} ${rupees(Math.abs(change))} since then`}
        </span>
      </div>
      <div
        ref={box}
        className="chart-box"
        onMouseMove={(e) => onMove(e.clientX)}
        onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => onMove(e.touches[0].clientX)}
        onTouchMove={(e) => onMove(e.touches[0].clientX)}
        onTouchEnd={() => setHover(null)}
      >
        <svg width={w} height={H} role="img" aria-label={`Price history: ${pts.map((p) => `${fmtDay(p.t)} ${rupees(p.price)}`).join(', ')}`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} className="grid" />
              <text x={PAD.left - 8} y={y(v)} className="axis" textAnchor="end" dominantBaseline="middle">
                {lakh(v)}
              </text>
            </g>
          ))}
          {dayTicks.map((t, i) => (
            <text key={t} x={x(t)} y={H - 6} className="axis" textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>
              {i === 2 && !until ? 'Today' : fmtDay(t)}
            </text>
          ))}
          {importedPath && <path d={importedPath} className="line imported" />}
          {livePath && <path d={livePath} className="line" />}
          {pts.map((p, i) => (
            <circle key={i} cx={x(p.t)} cy={y(p.price)} r={4} className="dot" />
          ))}
          {hp && hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
              <circle cx={x(hover)} cy={y(hp.price)} r={5} className="dot active" />
            </g>
          )}
        </svg>
        {hp && hover != null && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), 70), w - 70) }}>
            <strong>{rupees(hp.price)}</strong>
            <span>{fmtDay(hover)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
