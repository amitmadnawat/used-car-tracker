// Builds smooth, dense car-body surfaces. A finely divided box gets rounded
// edges and is then bent into shape by a "warp" function, which gives clean
// high-resolution panels without a downloaded model.

import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const sstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Sample points along one axis, packed closer together where the edge is rounded. */
function samples(h: number, r: number, n: number) {
  const c = Math.max(2, Math.round(n * 0.18))
  const m = Math.max(1, n - 2 * c)
  const out: number[] = []
  for (let i = 0; i < c; i++) out.push(-h + (r * i) / c)
  for (let i = 0; i <= m; i++) out.push(-h + r + ((2 * h - 2 * r) * i) / m)
  for (let i = 1; i <= c; i++) out.push(h - r + (r * i) / c)
  return out
}

/**
 * Half sizes, edge radius per axis, segments per axis, and a warp that moves each
 * point in place. The point's rounded-box position (each axis scaled to -1..1)
 * is kept in the "aBox" attribute so shaders can draw windows and gaps with it.
 */
export function shell(half: number[], radius: number[], seg: number[], warp?: (p: THREE.Vector3) => void) {
  const pos: number[] = []
  const box: number[] = []
  const idx: number[] = []
  const ax = [0, 1, 2].map((i) => samples(half[i], radius[i], seg[i]))
  const p = [0, 0, 0]
  const v = new THREE.Vector3()
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3
    const w = (a + 2) % 3
    for (const s of [-1, 1]) {
      const base = pos.length / 3
      const nu = ax[u].length
      const nw = ax[w].length
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nw; j++) {
          p[a] = s * half[a]
          p[u] = ax[u][i]
          p[w] = ax[w][j]
          // Round the edges: clamp to the inner box, then push out by the radius.
          const q = p.map((c, k) => Math.max(-(half[k] - radius[k]), Math.min(half[k] - radius[k], c)))
          const d = p.map((c, k) => (c - q[k]) / radius[k])
          const len = Math.hypot(d[0], d[1], d[2]) || 1
          v.set(q[0] + (d[0] / len) * radius[0], q[1] + (d[1] / len) * radius[1], q[2] + (d[2] / len) * radius[2])
          box.push(v.x / half[0], v.y / half[1], v.z / half[2])
          warp?.(v)
          pos.push(v.x, v.y, v.z)
        }
      for (let i = 0; i < nu - 1; i++)
        for (let j = 0; j < nw - 1; j++) {
          const A = base + i * nw + j
          const B = A + nw
          if (s > 0) idx.push(A, B, A + 1, B, B + 1, A + 1)
          else idx.push(A, A + 1, B, B, A + 1, B + 1)
        }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aBox', new THREE.Float32BufferAttribute(box, 3))
  g.setIndex(idx)
  const m = mergeVertices(g, 1e-4)
  m.computeVertexNormals()
  return m
}

/** A small rounded block, already moved into place. */
export function block(w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0, seg = 8) {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)
  const g = shell([w / 2, h / 2, d / 2], [rr, rr, rr], [seg, seg, seg])
  g.translate(x, y, z)
  return g
}

/** Joins shapes that share a material into one, so each is a single draw call. */
export function join(list: THREE.BufferGeometry[]) {
  const clean = list.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone()
    for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k)
    return c
  })
  return mergeGeometries(clean)
}
