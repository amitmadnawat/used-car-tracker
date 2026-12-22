// Stock pictures for listings without a photo of their own.
//
// The tracker saves CarWale's picture of each watched model in every paint
// colour. When a listing's photo is missing or won't load, we show the one
// closest to the car's reported colour, labelled "Stock photo". With no
// colour reported, a plain white or silver one is used.

import type { Listing, StockColour } from '../types'

export interface StockPhoto {
  image: string
  /** The paint colour shown. */
  colour: string
  /** True when it matches the colour the listing reports. */
  matched: boolean
}

// Everyday colour words, and words in paint names that mean them.
const FAMILIES: Record<string, string[]> = {
  white: ['white', 'pearl white', 'snow', 'ivory'],
  black: ['black', 'onyx', 'ebony', 'midnight'],
  grey: ['grey', 'gray', 'graphite', 'gunmetal', 'titanium', 'steel', 'pewter', 'smoke'],
  silver: ['silver', 'sleek silver', 'platinum', 'metallic silver'],
  red: ['red', 'maroon', 'wine', 'burgundy', 'magma', 'crimson', 'ruby'],
  blue: ['blue', 'navy', 'azure', 'marine', 'sapphire'],
  brown: ['brown', 'bronze', 'copper', 'mocha', 'chocolate'],
  beige: ['beige', 'champagne', 'sand', 'gold', 'golden'],
  green: ['green', 'olive', 'teal', 'jade'],
  orange: ['orange', 'amber', 'sunset'],
  yellow: ['yellow'],
}

function family(text: string): string | null {
  const t = text.toLowerCase()
  for (const [name, words] of Object.entries(FAMILIES)) if (words.some((w) => t.includes(w))) return name
  return null
}

/** The listing's reported paint colour, if any. */
export function listingColour(l: Listing): string | null {
  const c = l.details.facts?.Colour ?? l.details.facts?.Color
  return c && !/not available/i.test(c) ? c.trim() : null
}

export function stockPhoto(l: Listing, colours: StockColour[] | undefined): StockPhoto | null {
  if (!colours?.length) return null
  // Prefer single-colour paints over two-tone ones ("X with Y roof").
  const ordered = [...colours].sort((a, b) => Number(/ with |dual|roof/i.test(a.name)) - Number(/ with |dual|roof/i.test(b.name)))
  const wanted = listingColour(l)
  if (wanted) {
    const exact = ordered.find((c) => c.name.toLowerCase() === wanted.toLowerCase())
    if (exact) return { image: exact.image, colour: exact.name, matched: true }
    const fam = family(wanted)
    const near = fam && ordered.find((c) => family(c.name) === fam)
    if (near) return { image: near.image, colour: near.name, matched: true }
  }
  const plain = ordered.find((c) => family(c.name) === 'white') ?? ordered.find((c) => family(c.name) === 'silver') ?? ordered[0]
  return { image: plain.image, colour: plain.name, matched: false }
}

/** Text for the label's tooltip. */
export function stockNote(s: StockPhoto): string {
  return `No photo was available for this listing, so this is the maker's picture of the model in ${s.colour}${s.matched ? ', the nearest to the car\u2019s colour' : ''}. The actual car, its year and trim may look different.`
}
