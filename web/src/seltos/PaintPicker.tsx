// Colour choice for the car. Every picker on the page changes the same shared
// paint, so the hero car and all the scenes always match.

import { PAINTS, setPaint, usePaint } from './paint'

/** Colours with their name on the button; the rest are plain dots. */
const NAMED = 2

export function PaintPicker({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const paint = usePaint()
  // Feature scenes have little room: the two main colours, plus the current one if it is another.
  const list = compact ? PAINTS.filter((p, i) => i < NAMED || p === paint) : PAINTS
  return (
    <div className={`paints ${compact ? 'compact' : ''} ${className}`} role="radiogroup" aria-label="Car colour">
      {list.map((p) => {
        const on = p === paint
        const named = !compact && (PAINTS.indexOf(p) < NAMED || on)
        return (
          <button key={p.id} role="radio" aria-checked={on} aria-label={p.name} title={p.name} className={named ? 'named' : ''} onClick={() => setPaint(p)}>
            <i style={{ background: `radial-gradient(circle at 32% 28%, #ffffffb0, transparent 42%), linear-gradient(145deg, ${p.swatch}, ${p.flop})` }} />
            {named && <span>{p.name}</span>}
          </button>
        )
      })}
    </div>
  )
}
