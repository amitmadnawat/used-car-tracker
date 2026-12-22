// Scroll helpers for the showcase.
//
// Some sections are "sticky stages": a tall section whose inner box sticks to
// the screen while you scroll through it. Progress says how far through the
// section you are, from 0 (its top just reached the top of the screen) to 1
// (its bottom is about to leave).
//
// Two things keep this fast. Section positions are measured once and only again
// when the layout changes, because asking the browser on every frame forces it
// to redo the layout. And effects write straight to the elements they move
// instead of going through React.

import { useEffect, useRef, type RefObject } from 'react'

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Tracked {
  el: HTMLElement
  top: number
  height: number
  /** Eased progress; -1 until first shown. */
  value: number
  near: boolean
  fn: (p: number) => void
}

const tracked = new Set<Tracked>()
const onScroll = new Set<(page: number) => void>()
let viewH = 0
let pageH = 0
let raf = 0
let last = 0
let lastY = -1
let stale = true

function measure() {
  const y = window.scrollY
  viewH = window.innerHeight
  pageH = document.documentElement.scrollHeight
  for (const t of tracked) {
    const r = t.el.getBoundingClientRect()
    t.top = r.top + y
    t.height = r.height
  }
  stale = false
}

function frame(now: number) {
  raf = 0
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (stale) measure()
  const y = window.scrollY
  let moving = false
  if (y !== lastY) {
    lastY = y
    const page = pageH > viewH ? clamp(y / (pageH - viewH)) : 0
    onScroll.forEach((fn) => fn(page))
  }
  // Glide towards the real position, so a clicky mouse wheel still looks smooth.
  const ease = reducedMotion() ? 1 : 1 - Math.exp(-dt * 14)
  for (const t of tracked) {
    const travel = Math.max(1, t.height - viewH)
    const goal = clamp((y - t.top) / travel)
    const near = y + viewH * 1.5 > t.top && y - viewH * 0.5 < t.top + t.height
    if (!near && t.value >= 0 && t.value === goal) continue
    let v = t.value < 0 || !near ? goal : t.value + (goal - t.value) * ease
    if (Math.abs(goal - v) < 0.0004) v = goal
    if (v !== goal) moving = true
    if (v !== t.value) {
      t.value = v
      t.fn(v)
    }
  }
  if (moving) wake()
}

/** Asks for one more frame; the loop sleeps when nothing moves. */
function wake() {
  if (!raf) {
    if (performance.now() - last > 60) last = performance.now() - 16
    raf = requestAnimationFrame(frame)
  }
}

let watching = false
function watch() {
  if (watching) return
  watching = true
  window.addEventListener('scroll', wake, { passive: true })
  const relayout = () => {
    stale = true
    lastY = -1
    wake()
  }
  window.addEventListener('resize', relayout)
  // Fonts, pictures and accordions can all change the page's height later.
  new ResizeObserver(relayout).observe(document.body)
}

/** Calls fn with a section's eased progress (0–1) whenever it changes. */
export function useScrollFrame(ref: RefObject<HTMLElement | null>, fn: (p: number) => void) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const t: Tracked = { el, top: 0, height: 1, value: -1, near: false, fn: (p) => latest.current(p) }
    tracked.add(t)
    watch()
    stale = true
    wake()
    return () => {
      tracked.delete(t)
    }
  }, [ref])
}

/** Calls fn with the position on the whole page (0–1) while scrolling. */
export function usePageScroll(fn: (page: number) => void) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => {
    const run = (p: number) => latest.current(p)
    onScroll.add(run)
    watch()
    lastY = -1
    wake()
    return () => {
      onScroll.delete(run)
    }
  }, [])
}

/** Adds the class "in" to every .rv element once it scrolls into view (for entrance animations). */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.classList.add('in')
          io.unobserve(e.target)
        }),
      { threshold: 0.12 },
    )
    el.querySelectorAll('.rv').forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [root])
}

/** Smoothly scrolls to a section; "into" is how far through a sticky one to stop. */
export function scrollToId(id: string, into = 0) {
  const el = document.getElementById(id)
  if (!el) return
  const r = el.getBoundingClientRect()
  const travel = Math.max(0, r.height - window.innerHeight)
  window.scrollTo({ top: window.scrollY + r.top + travel * into, behavior: reducedMotion() ? 'auto' : 'smooth' })
}
