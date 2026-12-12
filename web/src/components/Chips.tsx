// A multi-select shown as tappable chips. Nothing selected means "any".

interface Option {
  value: string
  label: string
}

interface Props {
  options: (string | Option)[]
  selected: string[]
  onChange: (next: string[]) => void
  anyLabel?: string
  /** Options that clash with choices made elsewhere are greyed out (still clickable). */
  isAvailable?: (value: string) => boolean
  /** Called instead of a plain toggle when a greyed-out option is clicked. */
  onPickUnavailable?: (value: string) => void
}

export const UNAVAILABLE = 'Not available with this selection'

export function Chips({ options, selected, onChange, anyLabel = 'Any', isAvailable, onPickUnavailable }: Props) {
  const opts: Option[] = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  return (
    <div className="chips">
      <button type="button" className={`chip ${selected.length === 0 ? 'on' : ''}`} onClick={() => onChange([])}>
        {anyLabel}
      </button>
      {opts.map((o) => {
        const on = selected.includes(o.value)
        const off = !on && isAvailable !== undefined && !isAvailable(o.value)
        return (
          <button
            type="button"
            key={o.value}
            className={`chip ${on ? 'on' : ''} ${off ? 'unavail' : ''}`}
            data-tip={off ? UNAVAILABLE : undefined}
            aria-label={off ? `${o.label} (${UNAVAILABLE.toLowerCase()})` : undefined}
            onClick={() => (off && onPickUnavailable ? onPickUnavailable(o.value) : toggle(o.value))}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
