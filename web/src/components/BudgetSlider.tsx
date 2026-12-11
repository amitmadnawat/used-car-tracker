// A price range slider with a third, draggable "alert" marker.
//
//   ₹8 L ●━━━━━━━━━━━━━▲━━━━━━● ₹14 L
//                     alert at ₹11 L  (close band shaded to its right)
//
// Built from three native range inputs layered on one track, so it works
// with touch, mouse and keyboard without extra libraries.

import { rupees } from '../lib/format'

interface Props {
  min: number // the slider's full scale
  max: number
  step?: number
  low: number
  high: number
  alert: number
  closeBandPct: number
  onChange: (v: { low: number; high: number; alert: number }) => void
}

export function BudgetSlider({ min, max, step = 10_000, low, high, alert, closeBandPct, onChange }: Props) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100
  const closeEnd = Math.min(high, Math.round(alert * (1 + closeBandPct / 100)))

  const set = (patch: Partial<{ low: number; high: number; alert: number }>) => {
    let next = { low, high, alert, ...patch }
    // Keep low ≤ alert ≤ high whichever handle moved.
    if (next.low > next.high) next = patch.low != null ? { ...next, high: next.low } : { ...next, low: next.high }
    next.alert = Math.min(Math.max(next.alert, next.low), next.high)
    onChange(next)
  }

  return (
    <div className="budget">
      <div className="budget-labels">
        <span>{rupees(low)}</span>
        <span className="budget-alert-label">Alert at {rupees(alert)}</span>
        <span>{rupees(high)}</span>
      </div>
      <div className="budget-track">
        <div className="budget-range" style={{ left: `${pct(low)}%`, width: `${pct(high) - pct(low)}%` }} />
        <div className="budget-inrange" style={{ left: `${pct(low)}%`, width: `${pct(alert) - pct(low)}%` }} />
        <div className="budget-close" style={{ left: `${pct(alert)}%`, width: `${Math.max(0, pct(closeEnd) - pct(alert))}%` }} />
        <input
          aria-label="Lowest price"
          type="range"
          min={min}
          max={max}
          step={step}
          value={low}
          onChange={(e) => set({ low: Number(e.target.value) })}
          className="thumb thumb-end"
        />
        <input
          aria-label="Highest price"
          type="range"
          min={min}
          max={max}
          step={step}
          value={high}
          onChange={(e) => set({ high: Number(e.target.value) })}
          className="thumb thumb-end"
        />
        <input
          aria-label="Alert price"
          type="range"
          min={min}
          max={max}
          step={step}
          value={alert}
          onChange={(e) => set({ alert: Number(e.target.value) })}
          className="thumb thumb-alert"
        />
      </div>
      <div className="budget-legend">
        <span className="dot dot-inrange" /> In range: up to {rupees(alert)}
        <span className="dot dot-close" /> Close: up to {rupees(closeEnd)}
      </div>
    </div>
  )
}
