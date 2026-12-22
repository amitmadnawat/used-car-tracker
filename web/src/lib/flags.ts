// Matching and scoring rules, shared by the website's demo mode.
// The tracker (tracker/flags.py) applies the same rules on the server; keep
// the two in step when changing either.

import type { Flag, Listing, Watch } from '../types'
import { watchCities } from './cities'
import { rupees } from './format'

/** Does this listing satisfy the watch's filters (ignoring price)? */
export function matchesFilters(w: Watch, l: Listing): boolean {
  if (l.make.toLowerCase() !== w.make.toLowerCase()) return false
  if (l.model.toLowerCase() !== w.model.toLowerCase()) return false
  if (l.city && !watchCities(w).some((c) => c.toLowerCase() === l.city.toLowerCase())) return false
  if (l.year != null && (l.year < w.yearFrom || l.year > w.yearTo)) return false
  if (w.variants.length && !w.variants.some((v) => l.variant.toLowerCase().includes(v.toLowerCase()))) return false
  if (w.fuels.length && (!l.fuel || !w.fuels.includes(l.fuel))) return false
  if (w.transmissions.length && !w.transmissions.includes(l.transmission)) return false
  if (w.kmMax != null && l.km != null && l.km > w.kmMax) return false
  if (w.ownersMax != null && l.owners != null && l.owners > w.ownersMax) return false
  if (w.sellerTypes.length && l.sellerType && !w.sellerTypes.includes(l.sellerType)) return false
  return true
}

/** The highest price that still counts as "close" for this watch. */
export function closeLimit(w: Watch): number {
  return Math.round(w.alertPrice * (1 + w.closeBandPct / 100))
}

/** Build the flag (or null) for one listing against one watch. */
export function flagFor(w: Watch, l: Listing): Flag | null {
  // Sold and delisted cars still match a watch's filters (so they can be
  // shown as history) but are never flagged.
  if (!matchesFilters(w, l) || l.price == null || l.status === 'sold' || l.status === 'removed') return null
  const limit = closeLimit(w)
  if (l.price > limit) return null
  const kind = l.price <= w.alertPrice ? 'in_range' : 'close'
  const reasons: string[] = []
  const { score, notes } = scoreListing(w, l)

  const live = l.history.filter((p) => p.price !== l.price)
  const previous = live.length ? live[live.length - 1].price : null
  if (l.history.length <= 1) reasons.push('New listing')
  if (previous != null && previous > l.price) reasons.push(`Price dropped ${rupees(previous - l.price)}`)
  reasons.push(
    kind === 'in_range'
      ? `${rupees(w.alertPrice - l.price)} under your alert price`
      : `${rupees(l.price - w.alertPrice)} above your alert price`,
  )
  if (l.status === 'reserved') reasons.push('Reserved by another buyer right now')
  return { watchId: w.id, listingId: l.id, kind, reasons: [...reasons, ...notes], score, createdAt: l.lastSeen }
}

/**
 * Score from 0 to 100: higher is a better deal for this watch.
 * Starts at 50 and moves with price, kilometres, owners and seller.
 */
export function scoreListing(w: Watch, l: Listing): { score: number; notes: string[] } {
  let score = 50
  const notes: string[] = []
  if (l.price != null) {
    // Up to +25 for being well under the alert price.
    score += Math.max(-15, Math.min(25, ((w.alertPrice - l.price) / w.alertPrice) * 100))
  }
  if (l.marketPrice && l.price) {
    const diff = (l.marketPrice - l.price) / l.marketPrice
    if (diff > 0.03) {
      score += 8
      notes.push(`${rupees(l.marketPrice - l.price)} below the site's market price`)
    } else if (diff < -0.05) {
      score -= 8
      notes.push(`${rupees(l.price - l.marketPrice)} above the site's market price`)
    }
  }
  if (l.year && l.km != null) {
    const age = Math.max(1, new Date().getFullYear() - l.year)
    const perYear = l.km / age
    if (perYear > 15000) {
      score -= 8
      notes.push('High kilometres for its age')
    } else if (perYear < 8000) score += 5
  }
  if (l.owners === 1) score += 5
  else if (l.owners != null && l.owners >= 2) {
    score -= 5 * (l.owners - 1)
    notes.push(`${l.owners === 2 ? '2nd' : `${l.owners}th`} owner`)
  }
  if (l.sellerType === 'platform') score += 3
  if (l.status === 'reserved') score -= 10
  return { score: Math.max(0, Math.min(100, Math.round(score))), notes }
}
