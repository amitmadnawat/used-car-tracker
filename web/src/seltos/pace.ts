// Keeps the 3D smooth on any machine. It learns the screen's refresh rate,
// skips refreshes evenly on very fast screens, and lowers or raises the number
// of pixels drawn depending on how well the device keeps up.

export class Pace {
  /** Multiplies the drawing resolution. */
  scale = 1
  private min: number
  private refresh = 16.7
  private deltas: number[] = []
  private last = 0
  private n = 0
  private drawn = 0
  private slow = 0
  private count = 0
  private good = 0
  private retry = 6000
  private born = 0

  constructor(min = 0.6) {
    this.min = min
  }

  /** Call once per animation frame: should this one be drawn? */
  tick(now: number) {
    const d = now - this.last
    this.last = now
    if (d > 2 && d < 100) {
      this.deltas.push(d)
      if (this.deltas.length > 60) this.deltas.shift()
      // The quickest frames show the true refresh rate, even when others are late.
      if (this.deltas.length > 20 && this.n % 30 === 0) this.refresh = [...this.deltas].sort((a, b) => a - b)[Math.floor(this.deltas.length * 0.15)]
    }
    this.n++
    // 144 Hz and faster: draw every 2nd (or 3rd) refresh, still 70+ frames a second.
    const every = Math.max(1, Math.floor(17 / this.refresh))
    return this.n % every === 0
  }

  /** Call after drawing. Adjusts the resolution from the time between drawn frames. */
  measure(now: number) {
    const d = now - this.drawn
    this.drawn = now
    this.born ||= now
    // Pauses are not slowness, and the first second is spent loading.
    if (d > 150 || now - this.born < 1500) return
    const want = Math.max(this.refresh * Math.max(1, Math.floor(17 / this.refresh)), 8)
    this.slow += d / want
    if (++this.count < 40) return
    const ratio = this.slow / this.count
    this.slow = this.count = 0
    if (ratio > 1.3 && this.scale > this.min) {
      this.scale = Math.max(this.min, this.scale * (ratio > 1.8 ? 0.75 : 0.87))
      this.good = now
      this.retry = Math.min(60000, this.retry * 2) // don't keep trying a level that was too heavy
    } else if (ratio < 1.1 && this.scale < 1 && now - this.good > this.retry) {
      this.scale = Math.min(1, this.scale * 1.12)
      this.good = now
    }
  }
}

/** Screen pixels per CSS pixel to aim for: a little extra on ordinary monitors keeps edges crisp. */
export function pixelRatio(w: number, h: number, phone: boolean) {
  const screen = window.devicePixelRatio || 1
  const want = phone ? Math.min(screen, 2) : Math.min(2, Math.max(screen, 1.5))
  const budget = phone ? 2.2e6 : 5.2e6
  return Math.min(want, Math.max(1, Math.sqrt(budget / Math.max(1, w * h))))
}
