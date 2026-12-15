// Scroll helpers for the showcase.
//
// Most sections are "sticky stages": a tall section whose inner box sticks to
// the screen while you scroll through it. progress() says how far through the
// section you are, from 0 (its top just reached the top of the screen) to 1
// (its bottom is about to leave).

import { useEffect, useRef, useState, type RefObject } from 'react'

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export function progressOf(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const travel = r.height - window.innerHeight
  return travel > 0 ? clamp(-r.top / travel) : clamp(1 - r.bottom / (window.innerHeight + r.height))
}

// One shared animation-frame loop for every subscriber, so scrolling stays smooth.
const subs = new Set<() => void>()
let looping = false
function tick() {
  subs.forEach((fn) => fn())
  if (subs.size) requestAnimationFrame(tick)
  else looping = false
}
export function subscribe(fn: () => void) {
  subs.add(fn)
  if (!looping) {
    looping = true
    requestAnimationFrame(tick)
  }
  return () => {
    subs.delete(fn)
  }
}

/** Progress (0–1) of a sticky section, as React state. Only updates while near the screen. */
export function useProgress(ref: RefObject<HTMLElement | null>, step = 0.0015) {
  const [p, setP] = useState(0)
  const last = useRef(-1)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let near = false
    const io = new IntersectionObserver(([e]) => (near = e.isIntersecting), { rootMargin: '50% 0px' })
    io.observe(el)
    const off = subscribe(() => {
      if (!near) return
      const v = progressOf(el)
      if (Math.abs(v - last.current) >= step || (v === 0 && last.current !== 0) || (v === 1 && last.current !== 1)) {
        last.current = v
        setP(v)
      }
    })
    return () => {
      io.disconnect()
      off()
    }
  }, [ref, step])
  return p
}

/** Live progress without re-rendering (for three.js loops). */
export function useProgressRef(ref: RefObject<HTMLElement | null>) {
  const p = useRef(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return subscribe(() => (p.current = progressOf(el)))
  }, [ref])
  return p
}

/** Adds the class "in" to every .rv element once it scrolls into view (for entrance animations). */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add('in')
        }),
      { threshold: 0.15 },
    )
    el.querySelectorAll('.rv').forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [root])
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Smoothly scrolls so a feature's animation is just starting. */
export function scrollToId(id: string, into = 0.08) {
  const el = document.getElementById(id)
  if (!el) return
  const r = el.getBoundingClientRect()
  const travel = Math.max(0, r.height - window.innerHeight)
  window.scrollTo({ top: window.scrollY + r.top + travel * into, behavior: reducedMotion() ? 'auto' : 'smooth' })
}
