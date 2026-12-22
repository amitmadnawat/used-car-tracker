// How the feature scenes play: "auto" loops them by themselves, "scroll" ties
// them to the scroll position. One choice for the whole page, remembered in the
// browser. A link can also set it: /seltos?play=scroll

import { useSyncExternalStore } from 'react'

export type Playback = 'auto' | 'scroll'
const KEY = 'seltos-play'
const valid = (v: string | null): v is Playback => v === 'auto' || v === 'scroll'

const fromLink = new URLSearchParams(window.location.search).get('play')
const saved = localStorage.getItem(KEY)
let mode: Playback = valid(fromLink) ? fromLink : valid(saved) ? saved : 'auto'
const listeners = new Set<() => void>()

export function setPlayback(m: Playback) {
  if (m === mode) return
  // Sections change height with the mode, so remember which one is on screen...
  const middle = window.innerHeight / 2
  const here = [...document.querySelectorAll<HTMLElement>('.seltos section')].find((s) => {
    const r = s.getBoundingClientRect()
    return r.top <= middle && r.bottom > middle
  })
  mode = m
  localStorage.setItem(KEY, m)
  listeners.forEach((fn) => fn())
  // ...and stay on it.
  if (here) requestAnimationFrame(() => window.scrollTo({ top: window.scrollY + here.getBoundingClientRect().top + 1, behavior: 'instant' }))
}

export const usePlayback = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => mode,
  )
