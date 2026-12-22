// The chosen paint, shared by every model on the page and remembered in this
// browser. Names are Kia India's 2026 Seltos colours; the values are tuned by
// eye for this renderer (metallic paint looks darker than its flat swatch).

import { useSyncExternalStore } from 'react'

export interface Paint {
  id: string
  name: string
  /** Flat colour for the picker dot. */
  swatch: string
  /** Base coat colour used by the 3D paint. */
  base: string
  /** Colour the paint shifts to at glancing angles. */
  flop: string
  metalness: number
  /** How strongly the metal flakes sparkle, 0–1. */
  flake: number
}

export const PAINTS: Paint[] = [
  { id: 'morning-haze', name: 'Morning Haze', swatch: '#a4b1ae', base: '#a9b6b1', flop: '#6c7d78', metalness: 0.5, flake: 0.55 },
  { id: 'gravity-gray', name: 'Gravity Gray', swatch: '#42474c', base: '#555b60', flop: '#1f2428', metalness: 0.62, flake: 0.8 },
  { id: 'glacier-white', name: 'Glacier White Pearl', swatch: '#eceded', base: '#eef0f0', flop: '#c9d2d8', metalness: 0.12, flake: 0.35 },
  { id: 'aurora-black', name: 'Aurora Black Pearl', swatch: '#141517', base: '#0c0d10', flop: '#050609', metalness: 0.5, flake: 0.7 },
  { id: 'magma-red', name: 'Magma Red', swatch: '#7c1d22', base: '#8d1319', flop: '#3a0407', metalness: 0.55, flake: 0.6 },
  { id: 'frost-blue', name: 'Frost Blue', swatch: '#4f6c80', base: '#55768d', flop: '#263b4b', metalness: 0.6, flake: 0.65 },
  { id: 'imperial-blue', name: 'Imperial Blue', swatch: '#1c2850', base: '#17255a', flop: '#070c22', metalness: 0.55, flake: 0.6 },
  { id: 'pewter-olive', name: 'Pewter Olive', swatch: '#3f4a3c', base: '#465241', flop: '#1c231a', metalness: 0.55, flake: 0.6 },
  { id: 'ivory-silver', name: 'Ivory Silver Gloss', swatch: '#a5a5a1', base: '#b4b4af', flop: '#6f6f6b', metalness: 0.75, flake: 0.75 },
]

const KEY = 'seltos-paint'
let current: Paint = PAINTS[0]
try {
  current = PAINTS.find((p) => p.id === localStorage.getItem(KEY)) ?? PAINTS[0]
} catch {
  // Storage blocked: keep the default.
}
const listeners = new Set<() => void>()

export const getPaint = () => current
export function setPaint(p: Paint) {
  current = p
  try {
    localStorage.setItem(KEY, p.id)
  } catch {
    // Not remembered next time, but still applied now.
  }
  listeners.forEach((fn) => fn())
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const usePaint = () => useSyncExternalStore(subscribe, getPaint)
