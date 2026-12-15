// Which variant / fuel / gearbox choices fit together, for one model.
//
// Each current trim carries the [fuel, gearbox] pairs it is sold with
// (from CarWale's new-car page). Older trims have no such data, so they
// are assumed to come with any fuel and any gearbox the model is known for.
// Fuels and gearboxes the model was never sold with are hidden altogether
// (see offeredFuels / offeredGearboxes). A model with no data at all is
// treated as "could be anything" and nothing is greyed out.
//
// The three groups are multi-select, and an empty group means "any":
// - a variant fits if it is sold with a selected fuel AND a selected gearbox;
// - a fuel fits if some selected variant (or any variant) has it with a selected gearbox;
// - a gearbox fits if some selected variant (or any variant) has it with a selected fuel.
// Choices inside one group never rule each other out.

import type { CatalogueModel } from '../types'

export interface Selection {
  variants: string[]
  fuels: string[]
  transmissions: string[]
}

type Combo = [string, string]

/** Every [fuel, gearbox] pair known for any trim of the model. */
function modelCombos(model: CatalogueModel): Combo[] {
  return Object.values(model.variant_info ?? {}).flatMap((info) => (info?.combos ?? []) as Combo[])
}

/** Fuels the model is known to be sold with, or null when there is no data. */
export function offeredFuels(model: CatalogueModel): Set<string> | null {
  const all = modelCombos(model)
  return all.length ? new Set(all.map(([f]) => f)) : null
}

/** Gearboxes the model is known to be sold with, or null when there is no data. */
export function offeredGearboxes(model: CatalogueModel): Set<string> | null {
  const all = modelCombos(model)
  return all.length ? new Set(all.map(([, t]) => t)) : null
}

/**
 * Known [fuel, gearbox] pairs for a variant. An older trim without data
 * gets every pairing of the model's fuels and gearboxes. Null when the
 * model has no data at all.
 */
function combos(model: CatalogueModel, variant: string): Combo[] | null {
  const c = model.variant_info?.[variant]?.combos
  if (c && c.length) return c as Combo[]
  const fuels = offeredFuels(model)
  const gears = offeredGearboxes(model)
  if (!fuels || !gears) return null
  return [...fuels].flatMap((f) => [...gears].map((t): Combo => [f, t]))
}

const fits = (list: string[], value: string) => list.length === 0 || list.includes(value)

/** Does this variant come with any of the selected fuel + gearbox pairs? */
export function variantFits(model: CatalogueModel, variant: string, fuels: string[], transmissions: string[]): boolean {
  const c = combos(model, variant)
  return c === null || c.some(([f, t]) => fits(fuels, f) && fits(transmissions, t))
}

function pool(model: CatalogueModel, variants: string[]) {
  return variants.length ? variants : model.variants
}

export function fuelFits(model: CatalogueModel, sel: Selection, fuel: string): boolean {
  return pool(model, sel.variants).some((v) => variantFits(model, v, [fuel], sel.transmissions))
}

export function transmissionFits(model: CatalogueModel, sel: Selection, gearbox: string): boolean {
  return pool(model, sel.variants).some((v) => variantFits(model, v, sel.fuels, [gearbox]))
}

/**
 * Pick a choice the current selection rules out, Amazon style: it is selected,
 * and whatever clashes with it in the other two groups is cleared.
 * Returns the new selection and a short note on what was cleared.
 */
export function pickVariant(model: CatalogueModel, sel: Selection, variant: string): { sel: Selection; cleared: string[] } {
  const c = combos(model, variant) ?? []
  let fuels = sel.fuels.filter((f) => c.some(([cf]) => cf === f))
  let transmissions = sel.transmissions.filter((t) => c.some(([cf, ct]) => ct === t && fits(fuels, cf)))
  if (!variantFits(model, variant, fuels, transmissions)) transmissions = []
  if (!variantFits(model, variant, fuels, transmissions)) fuels = []
  const cleared = [...sel.fuels.filter((f) => !fuels.includes(f)), ...sel.transmissions.filter((t) => !transmissions.includes(t))]
  // The other picked variants only stay if they still fit.
  const variants = [...sel.variants.filter((v) => variantFits(model, v, fuels, transmissions)), variant]
  cleared.push(...sel.variants.filter((v) => !variants.includes(v)))
  return { sel: { variants, fuels, transmissions }, cleared }
}

export function pickFuel(model: CatalogueModel, sel: Selection, fuel: string): { sel: Selection; cleared: string[] } {
  const fuels = [...sel.fuels, fuel]
  // Keep gearboxes that some variant pairs with this fuel; then drop variants that don't fit.
  let transmissions = sel.transmissions.filter((t) => pool(model, sel.variants).some((v) => variantFits(model, v, [fuel], [t])))
  let variants = sel.variants.filter((v) => variantFits(model, v, [fuel], transmissions))
  if (!model.variants.some((v) => variantFits(model, v, [fuel], transmissions))) transmissions = []
  variants = variants.filter((v) => variantFits(model, v, [fuel], transmissions))
  const cleared = [...sel.transmissions.filter((t) => !transmissions.includes(t)), ...sel.variants.filter((v) => !variants.includes(v))]
  return { sel: { variants, fuels, transmissions }, cleared }
}

export function pickTransmission(model: CatalogueModel, sel: Selection, gearbox: string): { sel: Selection; cleared: string[] } {
  const transmissions = [...sel.transmissions, gearbox]
  let fuels = sel.fuels.filter((f) => pool(model, sel.variants).some((v) => variantFits(model, v, [f], [gearbox])))
  let variants = sel.variants.filter((v) => variantFits(model, v, fuels, [gearbox]))
  if (!model.variants.some((v) => variantFits(model, v, fuels, [gearbox]))) fuels = []
  variants = variants.filter((v) => variantFits(model, v, fuels, [gearbox]))
  const cleared = [...sel.fuels.filter((f) => !fuels.includes(f)), ...sel.variants.filter((v) => !variants.includes(v))]
  return { sel: { variants, fuels, transmissions }, cleared }
}
