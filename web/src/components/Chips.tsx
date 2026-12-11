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
}

export function Chips({ options, selected, onChange, anyLabel = 'Any' }: Props) {
  const opts: Option[] = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  return (
    <div className="chips">
      <button type="button" className={`chip ${selected.length === 0 ? 'on' : ''}`} onClick={() => onChange([])}>
        {anyLabel}
      </button>
      {opts.map((o) => (
        <button
          type="button"
          key={o.value}
          className={`chip ${selected.includes(o.value) ? 'on' : ''}`}
          onClick={() => toggle(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
