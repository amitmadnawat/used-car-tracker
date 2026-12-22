// The clock behind each 3D scene. Normally it loops: it plays from 0 to 1, holds
// the last moment, dips to the background colour and starts again. It only runs
// while the scene is on screen, and always starts from the beginning. A clock can
// instead be driven by scrolling: then something else sets its time.

import { useEffect, useState } from 'react'
import { reducedMotion } from './scroll'

const HOLD = 900 // pause on the final moment, in milliseconds
const FADE = 320 // dip between two rounds

export class SceneClock {
  readonly ms: number
  /** Milliseconds played in this round. */
  private at = 0
  private last = 0
  private playing = false
  /** True until the first picture is drawn, so nothing plays before it can be seen. */
  waiting = false
  /** Set while scrolling drives this clock, 0–1. */
  private driven: number | null = null

  constructor(ms: number) {
    this.ms = ms
  }

  private tick(now: number) {
    if (this.playing && !this.waiting) {
      // A long gap means the tab was hidden: carry on where it stopped.
      this.at += Math.min(100, Math.max(0, now - this.last))
      if (this.at >= this.ms + HOLD) this.at = 0
    }
    this.last = now
  }

  /** Scene time, 0–1. */
  t(now = performance.now()) {
    if (this.driven !== null) return this.driven
    this.tick(now)
    return Math.min(1, this.at / this.ms)
  }

  /** How far the picture is dipped to the background, 0–1, to hide the jump back to the start. */
  veil() {
    if (!this.playing || this.driven !== null) return 0
    const end = this.ms + HOLD - this.at
    return Math.max(0, 1 - end / FADE, 1 - this.at / FADE) ** 1.5
  }

  play() {
    if (this.playing) return
    if (reducedMotion()) {
      this.at = this.ms * 0.5 // a still picture from the middle of the scene
      return
    }
    this.at = 0
    this.last = performance.now()
    this.playing = true
  }

  stop() {
    this.playing = false
  }

  /** Hands the clock to the scroll position, or back to looping with null. */
  drive(t: number | null) {
    this.driven = t
  }

  /** Jumps to a moment, past the opening dip. */
  seek(t: number) {
    this.at = Math.max(FADE, t * this.ms)
    this.last = performance.now()
  }
}

/** Re-renders a small component about ten times a second while "active", with the scene time. */
export function useSceneTime(clock: SceneClock, active: boolean) {
  const [t, setT] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setT(clock.t()), 100)
    return () => window.clearInterval(id)
  }, [clock, active])
  return t
}
