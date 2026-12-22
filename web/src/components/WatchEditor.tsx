// Create or edit a watch. Every dropdown comes from the catalogue, which is
// built from the marketplaces' own filter menus (see tracker/catalogue_build.py).

import { useMemo, useState } from 'react'
import { IconBack } from './Icons'
import type { Catalogue, Priority, Transmission, Watch } from '../types'
import { BudgetSlider } from './BudgetSlider'
import { Chips } from './Chips'
import { VariantPicker } from './VariantPicker'
import { PRIORITY_LABEL, km } from '../lib/format'
import { newId } from '../lib/store'
import { CITIES, nearbyOf } from '../lib/cities'
import { fuelFits, offeredFuels, offeredGearboxes, pickFuel, pickTransmission, pickVariant, transmissionFits, variantFits } from '../lib/compat'

interface Props {
  catalogue: Catalogue
  initial?: Watch
  defaults?: Partial<Watch> // the user's default profile
  onSave: (w: Watch) => void
  onCancel: () => void
  onDelete?: () => void
}

export function blankWatch(catalogue: Catalogue, defaults: Partial<Watch> = {}): Watch {
  const [yMin, yMax] = catalogue.filters.year_range
  return {
    id: newId(),
    name: '',
    active: true,
    priority: 'normal',
    city: 'Bangalore',
    includeNearby: true,
    make: '',
    model: '',
    variants: [],
    yearFrom: Math.max(yMin, yMax - 6),
    yearTo: yMax,
    fuels: [],
    transmissions: [],
    bodyTypes: [],
    kmMax: null,
    ownersMax: null,
    sellerTypes: [],
    colours: [],
    mustHave: [],
    priceMin: 500_000,
    priceMax: 1_500_000,
    alertPrice: 1_000_000,
    closeBandPct: 5,
    createdAt: new Date().toISOString(),
    ...defaults,
  }
}

export function WatchEditor({ catalogue, initial, defaults, onSave, onCancel, onDelete }: Props) {
  const [w, setW] = useState<Watch>(initial ?? blankWatch(catalogue, defaults))
  const set = (patch: Partial<Watch>) => setW((prev) => ({ ...prev, ...patch }))
  // After picking a greyed-out option, say what was cleared to make room for it.
  const [cleared, setCleared] = useState<{ picked: string; removed: string[]; where: 'variant' | 'fuel' | 'gear' } | null>(null)

  const brand = catalogue.brands.find((b) => b.name === w.make)
  const model = brand?.models.find((m) => m.name === w.model)
  const [yMin, yMax] = catalogue.filters.year_range
  const years = useMemo(() => Array.from({ length: yMax - yMin + 1 }, (_, i) => yMax - i), [yMin, yMax])
  const [pMin, pMax] = catalogue.filters.price_range
  const gearLabel = (t: string) => catalogue.filters.transmission.find((o) => o.value === t)?.label ?? t
  const applyPick = (where: 'variant' | 'fuel' | 'gear', picked: string, r: { sel: { variants: string[]; fuels: string[]; transmissions: string[] }; cleared: string[] }) => {
    set({ ...r.sel, transmissions: r.sel.transmissions as Transmission[] })
    setCleared(r.cleared.length ? { picked, removed: r.cleared.map(gearLabel), where } : null)
  }
  const note = (where: 'variant' | 'fuel' | 'gear') =>
    cleared?.where === where && (
      <p className="cleared-note" role="status">
        Picked {cleared.picked}, so cleared {cleared.removed.join(', ')}: {cleared.removed.length > 1 ? "they don't" : "it doesn't"} come with it.
      </p>
    )
  const canSave = !!w.make && !!w.model && w.yearFrom <= w.yearTo

  const save = () => {
    if (!canSave) return
    onSave({ ...w, name: w.name.trim() || `${w.make} ${w.model} ${w.yearFrom}–${w.yearTo}` })
  }

  return (
    <div className="editor">
      <div className="page-head">
        <div>
          <button type="button" className="back" onClick={onCancel}>
            <IconBack width={18} height={18} /> Back
          </button>
          <h1>{initial ? 'Edit watch' : 'New watch'}</h1>
          <p className="muted">Pick the car, set your price, and choose how often to check.</p>
        </div>
      </div>

      <section>
        <h3>Car</h3>
        <div className="grid2">
          <div className="field-stack">
            <label>
              City
              <select value={w.city} onChange={(e) => set({ city: e.target.value })}>
                {Object.keys(CITIES).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {nearbyOf(w.city).length > 0 && (
              <label className="inline-check">
                <input type="checkbox" checked={w.includeNearby} onChange={(e) => set({ includeNearby: e.target.checked })} />
                <span>Also nearby: {nearbyOf(w.city).join(', ')}</span>
              </label>
            )}
          </div>
          <label>
            Brand
            <select value={w.make} onChange={(e) => set({ make: e.target.value, model: '', variants: [] })}>
              <option value="">Choose a brand</option>
              {catalogue.brands.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model
            <select value={w.model} disabled={!brand} onChange={(e) => set({ model: e.target.value, variants: [] })}>
              <option value="">{brand ? 'Choose a model' : 'Choose a brand first'}</option>
              {brand?.models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Years
            <span className="pair">
              <select value={w.yearFrom} onChange={(e) => set({ yearFrom: Number(e.target.value) })}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
              <span>to</span>
              <select value={w.yearTo} onChange={(e) => set({ yearTo: Number(e.target.value) })}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </span>
          </label>
        </div>
        {model && model.variants.length > 0 && (
          <>
            <div className="label">Variant</div>
            <VariantPicker
              model={model}
              selected={w.variants}
              onChange={(v) => {
                set({ variants: v })
                setCleared(null)
              }}
              isAvailable={(v) => variantFits(model, v, w.fuels, w.transmissions)}
              onPickUnavailable={(v) => applyPick('variant', v, pickVariant(model, w, v))}
            />
            {note('variant')}
          </>
        )}
        {model && !model.slugs.cars24 && !model.slugs.carwale && <p className="warn">No marketplace lists this model in Bangalore right now.</p>}
      </section>

      <section>
        <h3>Budget</h3>
        <BudgetSlider
          min={pMin}
          max={pMax}
          low={w.priceMin}
          high={w.priceMax}
          alert={w.alertPrice}
          closeBandPct={w.closeBandPct}
          onChange={({ low, high, alert }) => set({ priceMin: low, priceMax: high, alertPrice: alert })}
        />
        <label className="inline">
          Close band
          <input
            type="range"
            min={0}
            max={20}
            value={w.closeBandPct}
            onChange={(e) => set({ closeBandPct: Number(e.target.value) })}
          />
          <span>{w.closeBandPct}% above the alert price</span>
        </label>
      </section>

      <section>
        <h3>Filters</h3>
        <div className="label">Fuel</div>
        <Chips
          options={onlyOffered(catalogue.filters.fuel, model && offeredFuels(model), w.fuels)}
          selected={w.fuels}
          onChange={(v) => {
            set({ fuels: v })
            setCleared(null)
          }}
          isAvailable={model ? (f) => fuelFits(model, w, f) : undefined}
          onPickUnavailable={(f) => model && applyPick('fuel', f, pickFuel(model, w, f))}
        />
        {note('fuel')}
        <div className="label">Transmission</div>
        <Chips
          options={onlyOffered(catalogue.filters.transmission, model && offeredGearboxes(model), w.transmissions)}
          selected={w.transmissions}
          onChange={(v) => {
            set({ transmissions: v as Transmission[] })
            setCleared(null)
          }}
          isAvailable={model ? (t) => transmissionFits(model, w, t) : undefined}
          onPickUnavailable={(t) => model && applyPick('gear', gearLabel(t), pickTransmission(model, w, t))}
        />
        {note('gear')}
        <div className="label">Body type</div>
        <Chips options={catalogue.filters.body_type} selected={w.bodyTypes} onChange={(v) => set({ bodyTypes: v })} />
        <div className="grid2">
          <label>
            Kilometres driven
            <select value={w.kmMax ?? ''} onChange={(e) => set({ kmMax: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Any</option>
              {catalogue.filters.km_max.map((k) => (
                <option key={k} value={k}>
                  Under {km(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Owners
            <select
              value={w.ownersMax ?? ''}
              onChange={(e) => set({ ownersMax: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Any</option>
              <option value={1}>1st owner only</option>
              <option value={2}>Up to 2nd owner</option>
              <option value={3}>Up to 3rd owner</option>
            </select>
          </label>
        </div>
        <div className="label">Seller</div>
        <Chips options={catalogue.filters.seller_type} selected={w.sellerTypes} onChange={(v) => set({ sellerTypes: v })} />
        <div className="label">Colour</div>
        <Chips options={catalogue.filters.colour} selected={w.colours} onChange={(v) => set({ colours: v })} />
        <div className="label">Must-have features</div>
        <Chips options={catalogue.filters.features} selected={w.mustHave} onChange={(v) => set({ mustHave: v })} anyLabel="None required" />
        <p className="hint">Listings rarely state every feature, so must-haves are checked against each variant's known equipment and marked "verify on the car".</p>
      </section>

      <section>
        <h3>Checking</h3>
        <div className="priority">
          {(['high', 'normal', 'low'] as Priority[]).map((p) => (
            <label key={p} className={`radio ${w.priority === p ? 'on' : ''}`}>
              <input type="radio" name="priority" checked={w.priority === p} onChange={() => set({ priority: p })} />
              {PRIORITY_LABEL[p]}
            </label>
          ))}
        </div>
        <label>
          Name (optional)
          <input value={w.name} placeholder={w.make && w.model ? `${w.make} ${w.model} ${w.yearFrom}–${w.yearTo}` : 'e.g. Sonet for me'} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="inline">
          <input type="checkbox" checked={w.active} onChange={(e) => set({ active: e.target.checked })} /> Active
        </label>
      </section>

      <div className="actions sticky">
        {onDelete && (
          <button type="button" className="ghost danger" onClick={onDelete}>
            Delete
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!canSave} onClick={save}>
          Save watch
        </button>
      </div>
    </div>
  )
}

/**
 * Hide filter options the chosen model was never sold with (no CVT on a
 * Kia Sonet, say). Options already picked stay visible so they can be
 * unticked. With no model or no data, every option is shown.
 */
function onlyOffered<T extends string | { value: string }>(options: T[], offered: Set<string> | null | undefined, picked: string[]): T[] {
  if (!offered) return options
  return options.filter((o) => {
    const value = typeof o === 'string' ? o : o.value
    return offered.has(value) || picked.includes(value)
  })
}
