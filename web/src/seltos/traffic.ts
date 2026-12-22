// Everything else on the road: hatchbacks, SUVs, a BMTC-style bus, a truck, an
// auto-rickshaw, scooters, cyclists and people. Same techniques as the Seltos,
// with fewer triangles because several are on screen at once. All face +x.

import * as THREE from 'three'
import { glowTexture, label, once } from './carModel'
import type { Kind } from './scenes'
import { block, join, lerp, shell, sstep } from './shell'

export interface Vehicle {
  group: THREE.Group
  /** Moves wheels, legs and pedals to match the distance travelled. */
  roll: (metres: number) => void
  setLights: (head: number, brake: number) => void
}

const mat = (color: THREE.ColorRepresentation, roughness = 0.6, metalness = 0, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra })
const shared = () =>
  once('trafficMats', () => ({
    glass: mat(0x0a0e12, 0.05, 0.2, { clearcoat: 1, clearcoatRoughness: 0.02 }),
    black: mat(0x0d0e10, 0.7),
    tyre: mat(0x121315, 0.9),
    rim: mat(0xb4bac0, 0.3, 0.9),
    skin: mat(0x7a5138, 0.7),
    hair: mat(0x15100d, 0.8),
    denim: mat(0x2b3a55, 0.85),
    chrome: mat(0xc5cad0, 0.2, 1),
    yellow: mat(0xf0b90b, 0.45, 0, { clearcoat: 0.6 }),
    canvas: mat(0x17181a, 0.9),
  }))

export function buildTraffic(kind: Exclude<Kind, 'ego'>, color: string, shadows: boolean): Vehicle {
  const group = new THREE.Group()
  const M = shared()
  const paint = mat(color, 0.35, 0.45, { clearcoat: 1, clearcoatRoughness: 0.05 })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = group) => {
    const x = new THREE.Mesh(g, m)
    x.castShadow = shadows
    to.add(x)
    return x
  }
  const wheels: THREE.Object3D[] = []
  const wheel = (x: number, z: number, r: number, w: number) => {
    const g = new THREE.Group()
    g.position.set(x, r, z)
    const t = once(`tw${r}-${w}`, () => {
      const p = [
        [r * 0.62, -w / 2],
        [r * 0.9, -w / 2],
        [r, -w * 0.32],
        [r, w * 0.32],
        [r * 0.9, w / 2],
        [r * 0.62, w / 2],
      ].map(([a, b]) => new THREE.Vector2(a, b))
      return new THREE.LatheGeometry(p, 32).rotateX(Math.PI / 2)
    })
    add(t, M.tyre, g)
    add(
      once(`tr${r}-${w}`, () =>
        join([
          new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 0.9, 16).rotateX(Math.PI / 2),
          ...Array.from({ length: 5 }, (_, i) => new THREE.BoxGeometry(r * 0.16, r * 1.28, w * 0.72).rotateZ((i / 5) * Math.PI)),
          new THREE.TorusGeometry(r * 0.63, r * 0.05, 6, 28),
        ]),
      ),
      M.rim,
      g,
    )
    group.add(g)
    wheels.push(g)
    g.userData.r = r
  }
  const head = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1d0, emissiveIntensity: 1 })
  const tail = new THREE.MeshStandardMaterial({ color: 0x220004, emissive: 0xff1428, emissiveIntensity: 1 })
  const glows: { s: THREE.Sprite; front: boolean }[] = []
  const lamps = (xf: number, xr: number, z: number, yf: number, yr: number, w = 0.3, h = 0.12) => {
    const pair = z ? [-1, 1] : [0]
    for (const s of pair) {
      if (yf) add(once(`lamp${w}-${h}`, () => block(0.05, h, w, 0.02, 0, 0, 0, 5)), head).position.set(xf, yf, s * z)
      add(once(`lamp${w}-${h}`, () => block(0.05, h, w, 0.02, 0, 0, 0, 5)), tail).position.set(xr, yr, s * z)
      for (const front of [true, false]) {
        const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: front ? 0xffe9c0 : 0xff2030, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
        g.position.set(front ? xf + 0.08 : xr - 0.08, front ? yf : yr, s * z)
        g.scale.setScalar(z ? 0.8 : 0.5)
        group.add(g)
        glows.push({ s: g, front })
      }
    }
  }
  const limbs: { o: THREE.Object3D; phase: number; amp: number }[] = []
  let pedal = 0

  if (kind === 'car' || kind === 'suv') {
    const suv = kind === 'suv'
    const L = suv ? 2.2 : 1.98
    const H = suv ? 0.1 : 0
    const ax = suv ? 1.32 : 1.22
    const r = suv ? 0.34 : 0.3
    const arch = (x: number, y: number) => {
      const d = Math.hypot(Math.abs(x) - ax, y - r)
      return d
    }
    add(
      once(`${kind}-body`, () =>
        shell([L, 0.5, 0.87], [0.22, 0.12, 0.16], [84, 22, 24], (p) => {
          const f = sstep(1.2, L, p.x)
          const b = sstep(1.3, L, -p.x)
          const top = (p.x > 0.75 ? lerp(0.98, 0.74, ((p.x - 0.75) / (L - 0.75)) ** 1.5) : 0.98 + 0.02 * b) + H
          p.y = lerp(0.24 + H * 0.5 + 0.06 * (f + b), top, p.y + 0.5)
          p.z *= 1 - 0.08 * f - 0.06 * b - 0.09 * sstep(0.75 + H, 1.0 + H, p.y)
          const w = arch(p.x, p.y)
          p.z += Math.sign(p.z) * 0.02 * sstep(0.5, 0.42, w) * (Math.abs(p.z) > 0.7 ? 1 : 0)
          p.x += (b - f) * 0.12 * (p.z / 0.87) ** 2
        }),
      ),
      paint,
    )
    const cab = (inset: number, y0: number, y1: number) =>
      shell([1, 0.5, 1], [0.1, 0.16, 0.14], [40, 16, 20], (p) => {
        const yn = lerp(y0, y1, p.y + 0.5)
        const xf = lerp(0.98, 0.22, yn)
        const xr = lerp(-L + 0.16, suv ? -L + 0.38 : -1.5, yn)
        const zn = p.z
        p.x = lerp(xr, xf, (p.x + 1) / 2) - 0.08 * zn * zn * Math.sign(p.x)
        p.y = lerp(0.94 + H, (suv ? 1.66 : 1.49) + 0.03 * (1 - zn * zn), yn)
        p.z = zn * (lerp(0.76, 0.59, yn) + inset)
      })
    add(once(`${kind}-glass`, () => cab(0, 0, 0.94)), M.glass)
    add(once(`${kind}-roof`, () => cab(0.012, 0.9, 1)), paint)
    add(
      once(`${kind}-pillars`, () =>
        join(
          [-1, 1].flatMap((s) => {
            const bar = (x0: number, x1: number, w: number) => {
              const len = Math.hypot(x1 - x0, 0.5 + H * 0.4)
              const g = block(w, len, 0.03, 0.012, 0, 0, 0, 4)
              g.rotateZ(Math.atan2(x0 - x1, 0.5 + H * 0.4))
              g.rotateX(-s * 0.33)
              g.translate((x0 + x1) / 2, 1.21 + H * 1.1, s * 0.69)
              return g
            }
            return [bar(0.92, 0.24, 0.05), bar(-0.35, -0.38, 0.06), bar(-L + 0.38, suv ? -L + 0.5 : -1.36, 0.16)]
          }),
        ),
      ),
      paint,
    )
    add(
      once(`${kind}-dark`, () =>
        join([
          block(0.06, 0.16, 1.0, 0.03, L - 0.04, 0.5 + H, 0),
          block(0.06, 0.12, 1.1, 0.03, -L + 0.03, 0.42 + H, 0),
          ...[-ax, ax].flatMap((x) => [-1, 1].map((s) => new THREE.CylinderGeometry(r + 0.07, r + 0.07, 0.12, 32).rotateX(Math.PI / 2).translate(x, r + 0.02, s * 0.805))),
          block(2 * ax - 0.7, 0.1, 1.66, 0.03, 0, 0.27 + H * 0.5, 0),
          ...[-1, 1].map((s) => block(0.12, 0.13, 0.2, 0.05, 0.72, 1.0 + H, s * 0.92)),
        ]),
      ),
      M.black,
    )
    for (const x of [-ax, ax]) for (const s of [-1, 1]) wheel(x, s * 0.79, r, 0.2)
    lamps(L - 0.09, -L + 0.07, 0.6, 0.68 + H, 0.8 + H, 0.32, 0.13)
    const pl = add(new THREE.PlaneGeometry(0.48, 0.11), new THREE.MeshStandardMaterial({ map: once('plateT', () => label('KA 05 MN 4821', 512, 112, '#f4f4ef', '#15171a', '700 64px Arial')) }))
    pl.position.set(-L - 0.012, 0.6 + H, 0)
    pl.rotation.y = -Math.PI / 2
  } else if (kind === 'bus') {
    add(once('bus-body', () => shell([5.5, 1.35, 1.27], [0.25, 0.2, 0.2], [60, 24, 24], (p) => void (p.y += 1.75))), mat('#1c6f8c', 0.4, 0.1, { clearcoat: 0.8 }))
    add(once('bus-band', () => join([block(11.02, 0.22, 2.56, 0.05, 0, 1.15, 0, 10)])), mat('#e9edf0', 0.45))
    add(
      once('bus-glass', () =>
        join([
          ...Array.from({ length: 7 }, (_, i) => block(1.18, 0.82, 2.57, 0.05, -4.3 + i * 1.32, 2.05, 0, 6)),
          block(0.1, 1.15, 2.2, 0.05, 5.47, 2.0, 0, 8),
          block(0.1, 0.75, 1.9, 0.05, -5.47, 2.15, 0, 8),
        ]),
      ),
      M.glass,
    )
    add(once('bus-dark', () => join([block(11.0, 0.3, 2.45, 0.1, 0, 0.5, 0), block(0.12, 0.3, 2.4, 0.05, 5.5, 0.6, 0), block(0.12, 0.3, 2.4, 0.05, -5.5, 0.6, 0), block(1.0, 1.9, 0.03, 0.01, -1.0, 1.4, -1.275)])), M.black)
    const board = once('bus-board', () => label('500D  SILK BOARD', 768, 96, '#120a02', '#ffa62b', '700 66px Arial'))
    for (const s of [1, -1]) {
      const b = add(new THREE.PlaneGeometry(1.9, 0.24), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: board, emissiveIntensity: 1.3 }))
      b.position.set(s * 5.53, 2.78, 0)
      b.rotation.y = (s * Math.PI) / 2
    }
    for (const x of [-3.0, 3.6]) for (const s of [-1, 1]) wheel(x, s * 1.12, 0.48, 0.3)
    lamps(5.52, -5.52, 0.95, 0.85, 1.05, 0.3, 0.18)
  } else if (kind === 'truck') {
    add(once('truck-cab', () => shell([0.95, 1.05, 1.12], [0.2, 0.2, 0.18], [24, 24, 24], (p) => { p.x += 2.7 - 0.12 * sstep(0.1, 1.05, p.y); p.y += 1.55 })), mat('#d9772b', 0.4, 0.1, { clearcoat: 0.8 }))
    add(once('truck-glass', () => join([block(0.12, 0.7, 1.9, 0.06, 3.56, 1.98, 0), block(0.8, 0.55, 2.26, 0.06, 2.85, 1.98, 0)])), M.glass)
    add(once('truck-box', () => join([block(5.0, 1.9, 2.36, 0.05, -1.05, 1.95, 0, 6), ...Array.from({ length: 9 }, (_, i) => block(0.07, 1.8, 2.44, 0.02, -3.35 + i * 0.58, 1.95, 0, 4))])), mat('#c79a1e', 0.55))
    add(once('truck-dark', () => join([block(6.9, 0.3, 1.1, 0.05, -0.1, 0.75, 0), block(0.15, 0.35, 2.2, 0.05, 3.62, 0.65, 0), block(0.1, 0.2, 2.2, 0.04, -3.6, 0.6, 0)])), M.black)
    const horn = add(new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshStandardMaterial({ map: once('horn', () => label('HORN OK PLEASE', 768, 192, '#8d1a1a', '#ffe08a', '800 82px Arial')), roughness: 0.6 }))
    horn.position.set(-3.63, 1.7, 0)
    horn.rotation.y = -Math.PI / 2
    for (const x of [-2.4, 2.6]) for (const s of [-1, 1]) wheel(x, s * 0.98, 0.48, 0.28)
    lamps(3.68, -3.66, 0.85, 0.95, 0.85, 0.28, 0.16)
  } else if (kind === 'auto') {
    add(once('auto-body', () => join([
      shell([1.25, 0.3, 0.62], [0.2, 0.15, 0.16], [30, 14, 16], (p) => { const f = sstep(0.1, 1.25, p.x); p.z *= 1 - 0.62 * f; p.y += 0.6 + 0.12 * f }),
      shell([0.42, 0.32, 0.6], [0.12, 0.12, 0.14], [16, 14, 16], (p) => { p.x -= 0.86; p.y += 0.85 }),
    ])), mat('#1c7d43', 0.4, 0, { clearcoat: 0.7 }))
    add(once('auto-top', () => shell([1.02, 0.12, 0.64], [0.2, 0.1, 0.16], [26, 10, 18], (p) => { p.x -= 0.18; p.y += 1.68 - 0.06 * p.x * p.x })), M.yellow)
    add(once('auto-dark', () => join([
      ...[-1, 1].flatMap((s) => [block(0.045, 0.85, 0.045, 0.015, 0.62, 1.22, s * 0.5, 4), block(0.045, 0.85, 0.045, 0.015, -0.2, 1.22, s * 0.58, 4)]),
      block(0.06, 0.75, 1.16, 0.03, -1.14, 1.3, 0, 6),
      block(0.45, 0.14, 1.0, 0.05, -0.6, 0.92, 0, 6),
      block(0.3, 0.12, 0.4, 0.05, 0.15, 0.9, 0, 6),
    ])), M.canvas)
    add(once('auto-glass', () => { const g = block(0.03, 0.62, 0.86, 0.012, 0, 0, 0, 5); g.rotateZ(0.2); g.translate(0.68, 1.3, 0); return g }), M.glass)
    rider(add, group, M, 0.14, 0.92, '#a7855a', false)
    wheel(0.98, 0, 0.23, 0.11)
    for (const s of [-1, 1]) wheel(-0.86, s * 0.55, 0.23, 0.12)
    lamps(1.24, -1.3, 0.42, 0, 0.7, 0.14, 0.1)
    add(once('auto-lamp', () => new THREE.SphereGeometry(0.09, 16, 12).translate(1.2, 0.72, 0)), head)
  } else if (kind === 'scooter') {
    add(once('sc-body', () => join([
      shell([0.42, 0.17, 0.17], [0.12, 0.1, 0.1], [22, 14, 14], (p) => { const b = sstep(0, 0.42, -p.x); p.x -= 0.42; p.y += 0.62 + 0.08 * b; p.z *= 1 - 0.35 * b }),
      shell([0.09, 0.32, 0.2], [0.06, 0.12, 0.1], [12, 18, 14], (p) => { p.x += 0.5 - (p.y + 0.3) * 0.3; p.z *= 1 - 0.3 * Math.abs(p.y); p.y += 0.7 }),
      block(0.55, 0.05, 0.3, 0.02, 0.18, 0.36, 0, 6),
      shell([0.17, 0.07, 0.07], [0.08, 0.05, 0.05], [12, 8, 8], (p) => { p.x += 0.62; p.y += 0.5 - 1.6 * (p.x - 0.62) ** 2 }),
    ])), paint)
    add(once('sc-dark', () => join([
      block(0.62, 0.08, 0.26, 0.035, -0.38, 0.83, 0, 8),
      block(0.035, 0.035, 0.66, 0.015, 0.36, 1.03, 0, 6),
      ...[-1, 1].map((s) => block(0.05, 0.08, 0.13, 0.03, 0.38, 1.17, s * 0.3, 5)),
      block(0.4, 0.12, 0.12, 0.04, -0.5, 0.36, 0.13, 6),
    ])), M.black)
    rider(add, group, M, -0.28, 0.88, '#2f6fb0', true)
    wheel(0.62, 0, 0.22, 0.1)
    wheel(-0.6, 0, 0.22, 0.11)
    lamps(0.46, -0.86, 0, 0.93, 0.72, 0.14, 0.09)
  } else if (kind === 'cyclist') {
    const tube = (a: number[], b: number[], r = 0.018) => new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, r, 8)
    add(once('cy-frame', () => join([
      tube([-0.52, 0.34, 0], [-0.1, 0.3, 0]), tube([-0.1, 0.3, 0], [-0.22, 0.86, 0]), tube([-0.2, 0.76, 0], [0.36, 0.8, 0]),
      tube([-0.1, 0.3, 0], [0.38, 0.72, 0]), tube([-0.52, 0.34, 0], [-0.2, 0.76, 0]), tube([0.54, 0.34, 0], [0.34, 0.98, 0]), tube([0.36, 0.98, -0.26], [0.36, 0.98, 0.26], 0.014),
    ])), paint)
    add(once('cy-seat', () => block(0.24, 0.05, 0.14, 0.02, -0.23, 0.9, 0, 6)), M.black)
    for (const x of [-0.52, 0.54]) {
      const g = new THREE.Group()
      g.position.set(x, 0.34, 0)
      add(once('cy-tyre', () => new THREE.TorusGeometry(0.32, 0.02, 10, 44)), M.tyre, g)
      add(once('cy-spokes', () => join(Array.from({ length: 9 }, (_, i) => new THREE.BoxGeometry(0.005, 0.62, 0.005).rotateZ((i / 9) * Math.PI)))), M.chrome, g)
      group.add(g)
      g.userData.r = 0.34
      wheels.push(g)
    }
    rider(add, group, M, -0.2, 0.92, color, false, true)
    pedal = 1
    lamps(0.44, -0.6, 0, 0, 0.75, 0.05, 0.05)
  } else {
    // A person walking.
    add(once('p-torso', () => shell([0.12, 0.29, 0.2], [0.09, 0.12, 0.1], [12, 18, 14], (p) => { p.z *= 1 + 0.12 * p.y; p.y += 1.13 })), mat(color, 0.8))
    add(once('p-head', () => new THREE.SphereGeometry(0.105, 24, 18).scale(1, 1.15, 0.92).translate(0.01, 1.6, 0)), M.skin)
    add(once('p-hair', () => new THREE.SphereGeometry(0.112, 24, 14, 0, Math.PI * 2, 0, 1.55).scale(1, 1.12, 0.96).rotateZ(0.35).translate(-0.004, 1.615, 0)), M.hair)
    for (const s of [-1, 1]) {
      const leg = new THREE.Group()
      leg.position.set(0, 0.88, s * 0.085)
      add(once('p-leg', () => join([new THREE.CapsuleGeometry(0.072, 0.68, 6, 14).translate(0, -0.42, 0)])), M.denim, leg)
      add(once('p-shoe', () => block(0.24, 0.08, 0.1, 0.035, 0.05, -0.84, 0, 6)), M.black, leg)
      const arm = new THREE.Group()
      arm.position.set(0, 1.36, s * 0.24)
      add(once('p-arm', () => new THREE.CapsuleGeometry(0.043, 0.5, 6, 12).translate(0, -0.27, 0)), M.skin, arm)
      group.add(leg, arm)
      limbs.push({ o: leg, phase: s > 0 ? 0 : Math.PI, amp: 0.5 }, { o: arm, phase: s > 0 ? Math.PI : 0, amp: 0.42 })
    }
  }

  return {
    group,
    roll: (m) => {
      for (const w of wheels) w.rotation.z = -m / w.userData.r
      for (const l of limbs) l.o.rotation.z = Math.sin(m * 4.2 + l.phase) * l.amp
      if (pedal) {
        const legs = group.userData.legs as THREE.Object3D[] | undefined
        legs?.forEach((o, i) => (o.rotation.z = 0.95 + Math.sin(m * 1.8 + i * Math.PI) * 0.35))
      }
    },
    setLights: (h, b) => {
      head.emissiveIntensity = 0.15 + h * 3.5
      tail.emissiveIntensity = 0.3 + h * 0.8 + b * 3
      for (const g of glows) {
        const v = g.front ? h * 0.6 : h * 0.15 + b * 0.6
        g.s.material.opacity = v
        g.s.visible = v > 0.01
      }
    },
  }
}

/** Someone sitting on a scooter, bicycle or auto seat. */
function rider(
  add: (g: THREE.BufferGeometry, m: THREE.Material, to?: THREE.Object3D) => THREE.Mesh,
  group: THREE.Group,
  M: ReturnType<typeof shared>,
  x: number,
  y: number,
  shirt: string,
  helmet: boolean,
  pedals = false,
) {
  const r = new THREE.Group()
  r.position.set(x, y, 0)
  const torso = add(once('r-torso', () => shell([0.13, 0.28, 0.2], [0.09, 0.12, 0.1], [12, 16, 14], (p) => { p.x += 0.16 * (p.y + 0.28); p.y += 0.28 })), mat(shirt, 0.8), r)
  torso.position.y = -0.02
  add(once('r-head', () => new THREE.SphereGeometry(0.1, 22, 16).scale(1, 1.14, 0.94).translate(0.13, 0.7, 0)), M.skin, r)
  if (helmet) {
    add(once('r-helmet', () => new THREE.SphereGeometry(0.145, 28, 20, 0, Math.PI * 2, 0, 2.0).rotateZ(0.25).translate(0.12, 0.72, 0)), mat('#e8eaec', 0.2, 0, { clearcoat: 1, side: THREE.DoubleSide }), r)
    add(once('r-visor', () => new THREE.SphereGeometry(0.149, 20, 10, -0.9, 1.8, 1.15, 0.55).rotateY(Math.PI).translate(0.125, 0.72, 0)), M.glass, r)
  } else add(once('r-hair', () => new THREE.SphereGeometry(0.108, 22, 12, 0, Math.PI * 2, 0, 1.5).rotateZ(0.35).translate(0.12, 0.72, 0)), M.hair, r)
  const legs: THREE.Object3D[] = []
  for (const s of [-1, 1]) {
    const leg = new THREE.Group()
    leg.position.set(0.02, 0.02, s * 0.11)
    add(once(`r-leg${pedals}`, () => {
      const thigh = new THREE.CapsuleGeometry(0.068, 0.34, 6, 12).translate(0, -0.2, 0)
      const shin = new THREE.CapsuleGeometry(0.052, 0.36, 6, 12).translate(0, -0.2, 0)
      if (pedals) { shin.rotateZ(-0.75); shin.translate(0, -0.4, 0) } else { thigh.rotateZ(1.35); shin.translate(0.4, -0.06, 0) }
      return join([thigh, shin, block(0.22, 0.07, 0.09, 0.03, pedals ? -0.24 : 0.45, pedals ? -0.72 : -0.48, 0, 5)])
    }), M.denim, leg)
    r.add(leg)
    legs.push(leg)
    const arm = add(once(`r-arm`, () => new THREE.CapsuleGeometry(0.042, 0.46, 6, 10).translate(0, -0.25, 0)), M.skin, r)
    arm.position.set(0.13, 0.48, s * 0.2)
    arm.rotation.z = 0.95
  }
  if (pedals) group.userData.legs = legs
  group.add(r)
}
