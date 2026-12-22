// Turns the keyframes in scenes.ts into positions, headings and speeds at a
// given time. Shared by the 3D scenes and the SVG fallback.

import type { Actor, Key, Kind } from './scenes'

/** Smooth curve through the keyframes for one coordinate (monotone cubic, no overshoot). */
export function smooth(ts: number[], vs: number[], t: number): number {
  const n = ts.length
  if (n === 1 || t <= ts[0]) return vs[0]
  if (t >= ts[n - 1]) return vs[n - 1]
  // Slopes between keys, then tangents at each key (Fritsch–Carlson).
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i] || 1e-6))
  const m: number[] = [d[0]]
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  m.push(d[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
    } else {
      const a = m[i] / d[i]
      const b = m[i + 1] / d[i]
      const s = a * a + b * b
      if (s > 9) {
        const k = 3 / Math.sqrt(s)
        m[i] = k * a * d[i]
        m[i + 1] = k * b * d[i]
      }
    }
  }
  let i = 0
  while (t > ts[i + 1]) i++
  const h = ts[i + 1] - ts[i]
  const u = (t - ts[i]) / h
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h * m[i + 1]
}

const xy = (keys: Key[], t: number) => ({
  x: smooth(keys.map((k) => k[0]), keys.map((k) => k[1]), t),
  y: smooth(keys.map((k) => k[0]), keys.map((k) => k[2]), t),
})

/** Position and heading of an actor at time t. */
export function pose(a: Actor, t: number): { x: number; y: number; rot: number } {
  const p = xy(a.keys, t)
  if (a.keys.some((k) => k[3] !== undefined)) {
    // Explicit rotations: blend between keys (used for reversing).
    const rots = a.keys.map((k, i) => k[3] ?? a.keys.slice(0, i).reverse().find((q) => q[3] !== undefined)?.[3] ?? 0)
    return { ...p, rot: smooth(a.keys.map((k) => k[0]), rots, t) }
  }
  // Otherwise face the direction of travel (look back/ahead if standing still).
  for (const e of [0.01, 0.04, 0.12, 0.3, 1]) {
    const a0 = xy(a.keys, Math.max(0, t - e))
    const a1 = xy(a.keys, Math.min(1, t + e))
    const dx = a1.x - a0.x
    const dy = a1.y - a0.y
    if (Math.hypot(dx, dy) > 0.05) return { ...p, rot: (Math.atan2(dx, -dy) * 180) / Math.PI }
  }
  return { ...p, rot: 0 }
}

/** Speed in metres per unit of t. */
export function speed(a: Actor, t: number) {
  const e = 0.006
  const p0 = xy(a.keys, Math.max(0, t - e))
  const p1 = xy(a.keys, Math.min(1, t + e))
  return Math.hypot(p1.x - p0.x, p1.y - p0.y) / (Math.min(1, t + e) - Math.max(0, t - e))
}

export const on = (t: number, t0: number, t1: number) => t >= t0 && t <= t1
/** 0 → 1 → 0 envelope for fading effects in and out. */
export const fade = (t: number, t0: number, t1: number, edge = 0.03) =>
  t < t0 || t > t1 ? 0 : Math.min(1, (t - t0) / edge, (t1 - t) / edge)

/** Width and length of each road user, in metres. */
export const SIZE: Record<Kind, [number, number]> = {
  ego: [1.8, 4.4],
  car: [1.75, 4.0],
  suv: [1.85, 4.5],
  truck: [2.4, 7.4],
  bus: [2.6, 11],
  auto: [1.35, 2.7],
  scooter: [0.7, 1.8],
  cyclist: [0.55, 1.7],
  ped: [0.6, 0.4],
}
