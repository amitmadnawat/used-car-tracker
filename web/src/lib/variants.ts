// "What does this variant get?" helpers for the listing view.
//
// A listing's variant text ("Gtx Plus 1.5 At", "HTK Plus 1.2") is matched to
// a current trim ("GTX Plus"), then to the closest version (same fuel and
// gearbox). Its equipment is compared with the trims just below and above it
// on the ladder, like the "what you get over the lower variant" boxes on car
// websites.

import type { CatalogueModel, Listing, ModelVersion } from '../types'

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The current trim this listing's variant belongs to, or null. */
export function matchTrim(variant: string, trims: string[]): string | null {
  const v = ` ${norm(variant)} `
  let best: string | null = null
  for (const t of trims) {
    const n = norm(t)
    if (n && v.startsWith(` ${n} `) && (!best || n.length > norm(best).length)) best = t
  }
  return best
}

/** The version of a trim closest to this car: same fuel and gearbox if possible. */
function pickVersion(versions: ModelVersion[], trim: string, fuel: string | null, gearbox: string | null): ModelVersion | undefined {
  const of = versions.filter((v) => v.trim === trim)
  return (
    of.find((v) => v.fuel === fuel && v.gearbox === gearbox) ??
    of.find((v) => v.fuel === fuel) ??
    of.find((v) => v.gearbox === gearbox) ??
    of[0]
  )
}

const absent = (value: string | undefined) => !value || /^(no|0|not available|-)$/i.test(value)

/** Drop bracketed detail and cap the length, so lists stay short. */
export function tidy(text: string, max = 44): string {
  let t = text.replace(/\s*\([^()]*\)/g, '').replace(/\s+/g, ' ').trim()
  // "Sunroof: Electrically Adjustable Sunroof" → "Electrically Adjustable Sunroof"
  const m = t.match(/^([^:]+):\s*(.+)$/)
  if (m) {
    const nameWord = m[1].trim().split(' ')[0].toLowerCase()
    if (m[2].toLowerCase().includes(nameWord)) t = m[2]
  }
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** "Cruise Control" + "Yes" → "Cruise Control"; "Speakers" + "6" → "6 speakers". */
export function describe(name: string, value: string): string {
  if (/^(yes|1)$/i.test(value)) return tidy(name)
  if (/^\d+$/.test(value)) return `${value} ${name.toLowerCase()}`
  return tidy(`${name}: ${value}`)
}

export interface VariantStory {
  trim: string
  /** Equipment this trim adds over the one below. */
  below?: { trim: string; gains: string[] }
  /** Equipment the trim above adds that this one lacks. */
  above?: { trim: string; misses: string[] }
}

function differences(a: ModelVersion, b: ModelVersion): string[] {
  // What b has (or has better) that a doesn't.
  const out: string[] = []
  for (const [name, value] of Object.entries(b.features)) {
    const mine = a.features[name]
    if (absent(value) || value === mine) continue
    out.push(absent(mine) ? describe(name, value) : `${describe(name, value)}, not ${tidy(mine, 24)}`)
  }
  return out
}

export function variantStory(listing: Listing, model: CatalogueModel | undefined, versions: ModelVersion[]): VariantStory | null {
  if (!versions.length) return null
  // Current trims in ladder order (the catalogue is already ordered entry → top).
  const withData = new Set(versions.map((v) => v.trim))
  const ladder = (model?.variants ?? []).filter((t) => withData.has(t))
  for (const t of withData) if (!ladder.includes(t)) ladder.push(t)
  const trim = matchTrim(listing.variant, ladder)
  if (!trim) return null
  const fuel = listing.fuel
  const gear = listing.transmission
  const me = pickVersion(versions, trim, fuel, gear)
  if (!me) return null
  const i = ladder.indexOf(trim)
  const story: VariantStory = { trim }
  const lower = i > 0 ? pickVersion(versions, ladder[i - 1], fuel, gear) : undefined
  const upper = i < ladder.length - 1 ? pickVersion(versions, ladder[i + 1], fuel, gear) : undefined
  if (lower) story.below = { trim: lower.trim, gains: differences(lower, me) }
  if (upper) story.above = { trim: upper.trim, misses: differences(me, upper) }
  return story
}

// Equipment worth calling out first when listing what a car has.
const NOTABLE = [
  /sunroof/i, /360|camera/i, /ventilated/i, /cruise/i, /climate|automatic.*a\/?c/i, /wireless/i, /android auto|apple carplay|carplay/i,
  /airbag/i, /adas|lane|collision/i, /led/i, /alloy/i, /push|keyless|button start/i, /connected/i, /speaker|bose|harman/i,
  /parking sensor/i, /rain|auto.*wiper/i, /tyre pressure|tpms/i, /esc|electronic stability/i, /hill/i, /leather/i,
]

/** Up to `max` notable features from a car's own feature list. */
export function highlights(features: string[], max = 8): string[] {
  const picked: string[] = []
  for (const re of NOTABLE) {
    const hit = features.find((f) => re.test(f) && !picked.includes(tidy(f)))
    if (hit) picked.push(tidy(hit))
    if (picked.length >= max) break
  }
  return picked
}
