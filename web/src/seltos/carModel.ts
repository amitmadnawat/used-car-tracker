// A stylised 3D Seltos built from simple shapes with three.js, so the page
// needs no downloaded model or photos. Units are metres and the car faces +x
// (y is up, +z is the car's right side, where the driver sits in India).
//
// Proportions follow the 2026 Seltos: about 4.46 m long, 1.83 m wide,
// 1.64 m tall, 2.69 m wheelbase; vertical headlamps joined by a full-width
// "Star Map" LED bar, a tail-lamp bar, roof rails and chunky black cladding.

import * as THREE from 'three'
import type { AnchorId } from './features'

export interface Anchor {
  pos: THREE.Vector3
  /** Which way the spot faces, to fade labels whose sensor is hidden. */
  normal: THREE.Vector3
}

export const ANCHORS: Record<AnchorId, Anchor> = {
  frontRadar: { pos: new THREE.Vector3(2.28, 0.56, 0), normal: new THREE.Vector3(1, 0, 0) },
  frontCam: { pos: new THREE.Vector3(0.55, 1.42, 0), normal: new THREE.Vector3(0.7, 0.7, 0) },
  headlamp: { pos: new THREE.Vector3(2.22, 0.86, -0.72), normal: new THREE.Vector3(0.8, 0, -0.6) },
  cabin: { pos: new THREE.Vector3(0.05, 1.35, 0.4), normal: new THREE.Vector3(0, 1, 0.2) },
  rearRadarR: { pos: new THREE.Vector3(-2.16, 0.6, 0.82), normal: new THREE.Vector3(-0.6, 0, 0.8) },
  rearRadarL: { pos: new THREE.Vector3(-2.16, 0.6, -0.82), normal: new THREE.Vector3(-0.6, 0, -0.8) },
  mirrorCam: { pos: new THREE.Vector3(0.62, 1.08, -1.04), normal: new THREE.Vector3(0, -0.2, -1) },
  door: { pos: new THREE.Vector3(-0.1, 0.85, 0.93), normal: new THREE.Vector3(0, 0, 1) },
  rearSensors: { pos: new THREE.Vector3(-2.27, 0.5, 0.3), normal: new THREE.Vector3(-1, 0, 0) },
  roofCam: { pos: new THREE.Vector3(2.29, 0.74, 0.25), normal: new THREE.Vector3(1, 0, 0.2) },
}

export const PAINTS = [
  { name: 'Pearl white', color: '#e9ebee' },
  { name: 'Midnight black', color: '#14161a' },
  { name: 'Fire red', color: '#9e1b22' },
  { name: 'Graphite grey', color: '#52575f' },
  { name: 'Ocean blue', color: '#1f4e79' },
  { name: 'Matte olive', color: '#5b6247' },
]

const AXLE = 1.345
const WHEEL_R = 0.36

/** Builds the car. Returns the group and a function to change its paint. */
export function buildSeltos(paint = PAINTS[0].color) {
  const car = new THREE.Group()

  const body = new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 })
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x07090c, metalness: 0.85, roughness: 0.06, clearcoat: 1 })
  const black = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.65, metalness: 0.2 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.18 })
  const satin = new THREE.MeshStandardMaterial({ color: 0x8c939c, metalness: 0.9, roughness: 0.35 })
  const led = new THREE.MeshBasicMaterial({ color: 0xe9fbff })
  const amberLed = new THREE.MeshBasicMaterial({ color: 0xffb347 })
  const red = new THREE.MeshBasicMaterial({ color: 0xff1f3a })
  const tyre = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.9 })

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    car.add(m)
    return m
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)

  // --- Lower body: a side silhouette with wheel arches, extruded across the width.
  const side = new THREE.Shape()
  side.moveTo(-2.15, 0.33)
  side.lineTo(-AXLE - 0.45, 0.33)
  side.absarc(-AXLE, 0.36, 0.45, Math.PI, 0, true)
  side.lineTo(AXLE - 0.45, 0.33)
  side.absarc(AXLE, 0.36, 0.45, Math.PI, 0, true)
  side.lineTo(2.1, 0.33)
  side.lineTo(2.22, 0.46)
  side.lineTo(2.25, 0.8)
  side.quadraticCurveTo(2.24, 0.99, 2.02, 1.01)
  side.lineTo(0.95, 1.08)
  side.lineTo(-2.0, 1.2) // the window line rises towards the back
  side.quadraticCurveTo(-2.22, 1.18, -2.24, 0.92)
  side.lineTo(-2.23, 0.5)
  side.lineTo(-2.15, 0.33)
  const bodyDepth = 1.6
  const bodyGeo = new THREE.ExtrudeGeometry(side, { depth: bodyDepth, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.06, bevelSegments: 5, curveSegments: 24 })
  bodyGeo.translate(0, 0, -bodyDepth / 2)
  add(bodyGeo, body)

  // --- Glasshouse: windscreen, side windows and rear glass in dark glass.
  const cabin = new THREE.Shape()
  cabin.moveTo(0.95, 1.08)
  cabin.lineTo(0.12, 1.57)
  cabin.lineTo(-1.62, 1.6)
  cabin.lineTo(-2.06, 1.19)
  cabin.lineTo(0.95, 1.08)
  const cabinDepth = 1.42
  const cabinGeo = new THREE.ExtrudeGeometry(cabin, { depth: cabinDepth, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.04, bevelSegments: 4 })
  cabinGeo.translate(0, 0, -cabinDepth / 2)
  add(cabinGeo, glass)

  // Body-coloured C-pillar (a Seltos signature) and black A/B pillars.
  const cp = new THREE.Shape()
  cp.moveTo(-1.15, 1.17)
  cp.lineTo(-2.03, 1.2)
  cp.lineTo(-1.66, 1.59)
  cp.lineTo(-1.3, 1.6)
  cp.lineTo(-1.15, 1.17)
  const cpGeo = new THREE.ExtrudeGeometry(cp, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 })
  cpGeo.translate(0, 0, -0.75)
  add(cpGeo, body)
  add(box(0.09, 0.46, 1.5), black, -0.32, 1.36, 0)
  // Chrome strip that sweeps along the window line.
  add(box(2.2, 0.025, 1.52), chrome, -0.1, 1.135, 0)

  // Roof panel, in black, plus roof rails.
  add(box(1.78, 0.05, 1.46), black, -0.74, 1.625, 0)
  for (const z of [-0.62, 0.62]) {
    add(box(1.7, 0.04, 0.05), satin, -0.74, 1.7, z)
    add(box(0.06, 0.08, 0.05), satin, 0.06, 1.66, z)
    add(box(0.06, 0.08, 0.05), satin, -1.55, 1.66, z)
  }
  // Shark-fin antenna.
  add(new THREE.ConeGeometry(0.05, 0.12, 4), black, -1.45, 1.71, 0)

  // --- Front: grille, Star Map LED bar, vertical headlamps, skid plate.
  add(box(0.06, 0.34, 1.12), black, 2.26, 0.7, 0)
  for (let i = 0; i < 9; i++) add(box(0.065, 0.012, 1.05), satin, 2.265, 0.56 + i * 0.033, 0)
  add(box(0.03, 0.022, 1.58), led, 2.24, 0.95, 0) // Star Map LED bar
  for (const z of [-0.74, 0.74]) {
    add(box(0.04, 0.32, 0.09), led, 2.25, 0.77, z) // vertical LED headlamp
    add(box(0.04, 0.08, 0.2), led, 2.24, 0.6, z * 0.92) // fog lamp
  }
  add(box(0.05, 0.08, 1.1), satin, 2.24, 0.42, 0) // skid plate
  add(box(0.04, 0.05, 0.12), black, 2.29, 0.55, 0) // radar under the badge

  // --- Rear: tail-lamp bar, vertical lamps, skid plate.
  add(box(0.03, 0.03, 1.6), red, -2.27, 1.02, 0)
  for (const z of [-0.74, 0.74]) add(box(0.04, 0.24, 0.12), red, -2.26, 0.9, z)
  add(box(0.05, 0.08, 1.0), satin, -2.24, 0.42, 0)
  add(box(0.04, 0.24, 0.6), black, -2.26, 0.73, 0) // number plate area

  // Indicators in the mirrors.
  for (const z of [-1, 1]) {
    add(box(0.22, 0.12, 0.16), body, 0.62, 1.12, z * 0.98)
    add(box(0.12, 0.02, 0.05), amberLed, 0.67, 1.1, z * 1.065)
  }

  // --- Black cladding over the arches and along the sills.
  for (const x of [-AXLE, AXLE]) {
    for (const z of [-0.88, 0.88]) {
      const arch = new THREE.TorusGeometry(0.47, 0.055, 8, 28, Math.PI)
      add(arch, black, x, 0.36, z)
    }
  }
  for (const z of [-0.9, 0.9]) add(box(1.7, 0.1, 0.06), black, 0, 0.38, z)
  // Door handles.
  for (const z of [-0.915, 0.915]) {
    add(box(0.16, 0.03, 0.02), chrome, 0.15, 1.0, z)
    add(box(0.16, 0.03, 0.02), chrome, -0.75, 1.02, z)
  }

  // --- Wheels: 18-inch style, crystal-cut look.
  const wheels: THREE.Group[] = []
  for (const x of [-AXLE, AXLE]) {
    for (const z of [-0.78, 0.78]) {
      const w = new THREE.Group()
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.24, 36), tyre)
      tr.rotation.x = Math.PI / 2
      w.add(tr)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.25, 30), satin)
      rim.rotation.x = Math.PI / 2
      w.add(rim)
      for (let i = 0; i < 5; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.02), chrome)
        spoke.position.z = z > 0 ? 0.13 : -0.13
        spoke.rotation.z = (i / 5) * Math.PI * 2
        spoke.position.x = Math.sin(spoke.rotation.z) * -0.1
        spoke.position.y = Math.cos(spoke.rotation.z) * 0.1
        w.add(spoke)
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 16), black)
      cap.rotation.x = Math.PI / 2
      w.add(cap)
      w.position.set(x, WHEEL_R, z)
      car.add(w)
      wheels.push(w)
    }
  }

  return {
    car,
    wheels,
    setPaint: (c: string) => body.color.set(c),
  }
}

/** Soft round shadow under the car, drawn once on a canvas. */
export function contactShadow() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128)
  grad.addColorStop(0, 'rgba(0,0,0,0.75)')
  grad.addColorStop(0.55, 'rgba(0,0,0,0.35)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.005
  return m
}

/**
 * Sensor coverage shapes for the "How it sees" section. Each set can be faded
 * in on its own: front camera, front radar, corner radars, 360° cameras, sonar.
 */
export function buildSensors() {
  const groups: Record<'camera' | 'radar' | 'corners' | 'surround' | 'sonar', THREE.Group> = {
    camera: new THREE.Group(),
    radar: new THREE.Group(),
    corners: new THREE.Group(),
    surround: new THREE.Group(),
    sonar: new THREE.Group(),
  }
  const mat = (color: number) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })

  // Flat fan (a pie slice) lying on the road. rotation.z turns it: 0 = forward (+x),
  // +π/2 = towards the left side (-z), -π/2 = towards the right side (+z).
  const fan = (radius: number, spread: number, color: number) => {
    const g = new THREE.CircleGeometry(radius, 48, -spread / 2, spread)
    const m = new THREE.Mesh(g, mat(color))
    m.rotation.x = -Math.PI / 2
    return m
  }
  // Front camera: wide, medium range, tilted cone from the windscreen.
  const cam = fan(26, (52 * Math.PI) / 180, 0x37d4ff)
  cam.position.set(0.6, 0.05, 0)
  groups.camera.add(cam)
  // Front radar: narrow, long range.
  const rad = fan(60, (18 * Math.PI) / 180, 0x7c5cff)
  rad.position.set(2.3, 0.06, 0)
  groups.radar.add(rad)
  // Rear corner radars: wide fans to the sides and behind.
  for (const s of [-1, 1]) {
    const f = fan(11, (110 * Math.PI) / 180, 0xffb020)
    f.position.set(-2.1, 0.07, s * 0.85)
    f.rotation.z = Math.PI + s * 0.7
    groups.corners.add(f)
  }
  // 360° cameras: four very wide, short fans.
  const sv: [number, number, number][] = [
    [2.3, 0, 0],
    [-2.3, 0, Math.PI],
    [0.6, -1.05, Math.PI / 2],
    [0.6, 1.05, -Math.PI / 2],
  ]
  for (const [x, z, r] of sv) {
    const f = fan(5, (170 * Math.PI) / 180, 0x22e0a0)
    f.position.set(x, 0.08, z)
    f.rotation.z = r
    groups.surround.add(f)
  }
  // Ultrasonic sensors: short rings around the bumpers and sides.
  for (const [x, z, r] of [
    [2.3, 0, 0],
    [-2.3, 0, Math.PI],
    [1.6, 0.95, -Math.PI / 2],
    [1.6, -0.95, Math.PI / 2],
    [-1.6, 0.95, -Math.PI / 2],
    [-1.6, -0.95, Math.PI / 2],
  ] as [number, number, number][]) {
    for (let i = 1; i <= 3; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(i * 0.45, i * 0.45 + 0.06, 40, 1, -0.9, 1.8), mat(0xff4d6d))
      ring.rotation.x = -Math.PI / 2
      ring.rotation.z = r
      ring.position.set(x, 0.09, z)
      groups.sonar.add(ring)
    }
  }
  const all = new THREE.Group()
  Object.values(groups).forEach((g) => all.add(g))
  /** Fades a set in (1) or out (0). */
  const setLevel = (key: keyof typeof groups, v: number, peak = 0.32) =>
    groups[key].traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.MeshBasicMaterial).opacity = v * peak
    })
  return { all, groups, setLevel }
}
