// The recorded performance: a list of events sorted by time.
//   { timestamp: 1.25, lane: 3, type: 'rimshot', velocity: 110 }
// The virtual kit creates these today. A MIDI importer only has to produce the
// same events and everything downstream (highway, sound, export) will work.

import { LANES } from './config.js'

export function isEvent(e) {
  return !!e && Number.isFinite(e.timestamp) && e.timestamp >= 0 &&
    Number.isFinite(e.velocity) &&
    !!LANES[e.lane - 1]?.articulations.some((a) => a.type === e.type)
}

export class Sequence {
  constructor(events = []) {
    this.events = events.filter(isEvent).sort((a, b) => a.timestamp - b.timestamp)
  }

  get empty() { return this.events.length === 0 }
  get first() { return this.events[0]?.timestamp ?? 0 }
  get last() { return this.events.at(-1)?.timestamp ?? 0 }

  add(events) {
    this.events = [...this.events, ...events].sort((a, b) => a.timestamp - b.timestamp)
  }

  remove(events) {
    const gone = new Set(events)
    this.events = this.events.filter((e) => !gone.has(e))
  }

  // Index of the first event at or after `time`.
  indexAt(time) {
    let lo = 0, hi = this.events.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.events[mid].timestamp < time) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  // Events with from <= timestamp < to.
  between(from, to) { return this.events.slice(this.indexAt(from), this.indexAt(to)) }
}
