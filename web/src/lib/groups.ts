// Copies of the same car: listed on two sites, or relisted on one.
// The tracker decides which listings are the same car (tracker/dedupe.py)
// and gives them a shared groupId. Here we just show one card per car.

import type { Listing } from '../types'
import { SOURCE_NAME } from './format'

const STILL_FOR_SALE = new Set(['available', 'reserved'])

/** The id that stands for the car: its group, or itself when listed once. */
export const carKey = (l: Listing) => l.groupId ?? l.id

/** All listings of each car, keyed by carKey. */
export function copiesByCar(listings: Listing[]): Map<string, Listing[]> {
  const out = new Map<string, Listing[]>()
  for (const l of listings) {
    const key = carKey(l)
    const list = out.get(key)
    if (list) list.push(l)
    else out.set(key, [l])
  }
  return out
}

/**
 * Order copies best first: still for sale before gone, available before
 * booked, then cheapest, then most recently seen.
 */
export function bestFirst(a: Listing, b: Listing): number {
  const rank = (l: Listing) => (l.status === 'available' ? 0 : STILL_FOR_SALE.has(l.status) ? 1 : 2)
  return rank(a) - rank(b) || (a.price ?? Infinity) - (b.price ?? Infinity) || b.lastSeen.localeCompare(a.lastSeen)
}

/** Keep one item per car: the one whose listing comes first by bestFirst. */
export function onePerCar<T>(items: T[], listingOf: (item: T) => Listing | undefined): T[] {
  const best = new Map<string, { item: T; l: Listing }>()
  const order: string[] = []
  for (const item of items) {
    const l = listingOf(item)
    if (!l) continue
    const key = carKey(l)
    const cur = best.get(key)
    if (!cur) order.push(key)
    if (!cur || bestFirst(l, cur.l) < 0) best.set(key, { item, l })
  }
  return order.map((k) => best.get(k)!.item)
}

/** "Also on CarWale", or "Listed 2 times" when the copies are on the same site. */
export function copiesNote(l: Listing, copies: Listing[] | undefined): string | null {
  const others = (copies ?? []).filter((c) => c.id !== l.id)
  if (!others.length) return null
  const sites = [...new Set(others.map((c) => c.source))].filter((s) => s !== l.source)
  if (sites.length) return `Also on ${sites.map((s) => SOURCE_NAME[s] ?? s).join(' and ')}`
  return `Listed ${others.length + 1} times`
}
