// Variant (trim) picker, ordered from the entry trim to the top trim.
// Each tile shows the trim's starting new-car price when known, so the ladder
// reads like a price list. Older and special editions follow in their own row.

import type { CatalogueModel } from '../types'
import { lakh } from '../lib/format'

interface Props {
  model: CatalogueModel
  selected: string[]
  onChange: (next: string[]) => void
}

export function VariantPicker({ model, selected, onChange }: Props) {
  const info = model.variant_info ?? {}
  const ladder = model.variants.filter((v) => !info[v]?.other)
  const others = model.variants.filter((v) => info[v]?.other)
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])

  return (
    <div className="variants">
      <div className="variant-scale">
        <span>Entry</span>
        <span className="scale-line" />
        <span>Top</span>
      </div>
      <div className="variant-grid">
        <button type="button" className={`variant-tile any ${selected.length === 0 ? 'on' : ''}`} onClick={() => onChange([])}>
          <span className="v-name">Any variant</span>
          <span className="v-sub">All trims</span>
        </button>
        {ladder.map((v, i) => (
          <button type="button" key={v} className={`variant-tile ${selected.includes(v) ? 'on' : ''}`} onClick={() => toggle(v)}>
            <span className="v-step" style={{ ['--step' as string]: ladder.length > 1 ? i / (ladder.length - 1) : 0 }} />
            <span className="v-name">{v}</span>
            <span className="v-sub">{info[v]?.from ? `New from ${lakh(info[v]!.from!)}` : info[v]?.current === false ? 'Earlier model years' : ' '}</span>
          </button>
        ))}
      </div>
      {others.length > 0 && (
        <>
          <div className="label">Older and special editions</div>
          <div className="chips">
            {others.map((v) => (
              <button type="button" key={v} className={`chip ${selected.includes(v) ? 'on' : ''}`} onClick={() => toggle(v)}>
                {v}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
