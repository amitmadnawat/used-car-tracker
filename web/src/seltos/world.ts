// Turns a scene from scenes.ts into a small 3D world: a Bangalore street or car
// park, the Seltos, the traffic around it and the ADAS effects. update(t) puts
// everything where it belongs at time t, so scrolling can play it both ways.
//
// Scene coordinates map straight to 3D: x stays x (right), the scene's y becomes
// z (negative = forward), and 3D y is height.

import * as THREE from 'three'
import { buildSeltos, glowTexture, label, once, type Seltos } from './carModel'
import { C, Tag, brackets, clock, contact, fan, glowMat, setFan } from './fx'
import { SKY } from './light'
import { SIZE, fade, on, pose, smooth, speed } from './motion'
import type { Paint } from './paint'
import { curveOffset, type Actor, type Fx, type Scene } from './scenes'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { block, join } from './shell'
import { buildTraffic, type Vehicle } from './traffic'

export type Light = 'day' | 'dusk' | 'night'

/** Camera around the Seltos: angle from directly behind (+ = right side), height angle, distance, look-ahead. */
interface Shot {
  az: [number, number]
  el: number
  dist: number
  fwd?: number
  /** Watch a fixed spot instead of following the car. */
  at?: [number, number]
}
const SHOTS: Record<string, Shot> = {
  scc: { az: [-34, 30], el: 17, dist: 13.5, fwd: 5 },
  fcw: { az: [30, -22], el: 16, dist: 13, fwd: 5 },
  'fca-car': { az: [-26, -10], el: 16, dist: 13, fwd: 4.5 },
  'fca-ped': { az: [38, 16], el: 20, dist: 14, fwd: 5 },
  'fca-cyc': { az: [30, 8], el: 18, dist: 12, fwd: 4.5 },
  bcw: { az: [-16, 24], el: 27, dist: 14, fwd: -0.5 },
  bca: { az: [20, -18], el: 29, dist: 14, fwd: -0.5 },
  bvm: { az: [16, -26], el: 25, dist: 13, fwd: -1 },
  cam360: { az: [54, 24], el: 40, dist: 17, at: [-4.2, -8] },
  pcar: { az: [62, 38], el: 24, dist: 12, at: [0.2, 4.6] },
  rccw: { az: [28, -14], el: 32, dist: 18, at: [0, 2] },
  rcca: { az: [-22, 22], el: 31, dist: 18, at: [0, 2] },
  sew: { az: [58, 30], el: 21, dist: 11, fwd: -1 },
  lvda: { az: [30, 12], el: 17, dist: 13, fwd: 4 },
  'fca-jt': { az: [-16, 18], el: 34, dist: 22, at: [1, -29] },
  'fca-do': { az: [-24, -8], el: 15, dist: 14, fwd: 8 },
  lfa: { az: [-26, 22], el: 23, dist: 16, fwd: 7 },
  hba: { az: [-22, 14], el: 17, dist: 15, fwd: 9 },
  daw: { az: [26, -20], el: 27, dist: 17, fwd: 1 },
  ldw: { az: [28, 4], el: 27, dist: 13, fwd: 3 },
  lka: { az: [-20, 20], el: 27, dist: 13, fwd: 3 },
  side: { az: [-50, -28], el: 25, dist: 11, fwd: 1 },
}
/** Open highway instead of city buildings. */
const RURAL = new Set(['lfa', 'hba', 'fca-do', 'daw'])

const rand = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Speckled texture for tarmac, concrete and grass. */
function noise(key: string, base: number[], vary: number, tile = 0) {
  return once(`noise-${key}`, () => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    const d = g.createImageData(256, 256)
    for (let i = 0; i < 65536; i++) {
      const v = (Math.random() - 0.5) * vary + (Math.random() > 0.985 ? vary * 0.8 : 0)
      for (let k = 0; k < 3; k++) d.data[i * 4 + k] = base[k] + v
      d.data[i * 4 + 3] = 255
    }
    g.putImageData(d, 0, 0)
    if (tile) {
      g.strokeStyle = 'rgba(0,0,0,.28)'
      g.lineWidth = 3
      for (let i = 0; i <= 256; i += 256 / tile) {
        g.strokeRect(-2, i, 260, 0.1)
        g.strokeRect(i, -2, 0.1, 260)
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  })
}

/** Building fronts: rows of windows, and a matching map of which ones are lit. */
const facade = (lit: boolean) =>
  once(`facade-${lit}`, () => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = lit ? '#000' : '#ffffff'
    g.fillRect(0, 0, 256, 256)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) {
        const v = rand(r * 9 + k * 3.7)
        g.fillStyle = lit ? (v > 0.45 ? (v > 0.75 ? '#ffd9a0' : '#ffb35c') : '#05070a') : '#3b4956'
        g.fillRect(k * 64 + 12, r * 64 + 12, 40, 38)
        if (!lit) {
          g.fillStyle = '#c4c4bd'
          g.fillRect(k * 64 + 8, r * 64 + 50, 48, 5)
        }
      }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })

/** Soft 3D noise that reads as clumps of leaves. */
const LEAF = /* glsl */ `
  varying vec3 vLeaf;
  float h3(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
  float leaves(vec3 p){
    vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);
  }`

/** Dissolves anything that comes between the camera and the car (trees, lamp posts). */
function seeThrough<T extends THREE.Material>(m: T): T {
  const leafy = !!m.userData.leafy
  m.onBeforeCompile = (s) => {
    if (leafy) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf=position+vec3(instanceMatrix[3].x,0.,instanceMatrix[3].z);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LEAF).replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float far_=smoothstep(60.,18.,length(vViewPosition));
        float leaf=leaves(vLeaf*7.)*.6+leaves(vLeaf*17.)*.4*far_+.2*(1.-far_);
        diffuseColor.rgb*=.35+1.35*leaf; diffuseColor.rgb+=vec3(.05,.06,.0)*smoothstep(.6,.9,leaf);`,
      )
    }
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      ${
        leafy
          ? // Crowns thin out leaf clump by leaf clump. The pattern sticks to the tree, so it doesn't flicker.
            'if(length(vViewPosition)<mix(9.5,13.,smoothstep(.2,.8,leaves(vLeaf*6.)))) discard;'
          : 'if(length(vViewPosition)<11.) discard;'
      }`,
    )
  }
  m.customProgramCacheKey = () => (leafy ? 'see-through-leafy' : 'see-through')
  return m
}

/** Leaves: the smooth crown gets its leafy light and dark from the shader. */
const leafMat = () => {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 })
  m.userData.leafy = true
  return m
}

const treeGeo = () =>
  once('tree', () => {
    const blob = (r: number, x: number, y: number, z: number, n: number) => {
      // Shared corners give smooth shading instead of flat facets.
      const raw = new THREE.IcosahedronGeometry(r, 3)
      raw.deleteAttribute('normal')
      raw.deleteAttribute('uv')
      const g = mergeVertices(raw)
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        // The same bump for the same point keeps the surface closed.
        const k = 1 + 0.2 * (rand(Math.round(p.getX(i) * 40) + Math.round(p.getY(i) * 40) * 7 + Math.round(p.getZ(i) * 40) * 13 + n) - 0.5) + 0.07 * Math.sin(p.getX(i) * 5 + n) * Math.sin(p.getY(i) * 6) * Math.cos(p.getZ(i) * 5)
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k)
      }
      g.computeVertexNormals()
      return g.translate(x, y, z)
    }
    return {
      leaves: join([blob(1.7, 0, 5.3, 0, 1), blob(1.25, 1.2, 4.6, 0.5, 2), blob(1.3, -1.1, 4.7, -0.4, 3), blob(1.1, 0.1, 4.5, 1.2, 4), blob(1.05, 0.1, 6.3, -0.3, 5), blob(1.0, -0.2, 4.4, -1.3, 6)]),
      // A few rough balls and a stick are enough for the shadow on the ground.
      caster: join([...([[1.75, 0, 5.3, 0], [1.3, 1.2, 4.6, 0.5], [1.3, -1.1, 4.7, -0.4], [1.1, 0.1, 4.5, 1.2]] as const).map(([r, x, y, z]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z)), new THREE.CylinderGeometry(0.16, 0.22, 4, 5).translate(0, 2, 0)]),
      trunk: join([
        new THREE.CylinderGeometry(0.14, 0.24, 3.8, 12).translate(0, 1.9, 0),
        new THREE.CylinderGeometry(0.06, 0.1, 1.7, 8).rotateZ(-0.7).translate(0.55, 4.0, 0),
        new THREE.CylinderGeometry(0.06, 0.1, 1.7, 8).rotateZ(0.7).translate(-0.55, 4.0, 0),
      ]),
    }
  })

/** Kerb stone with a sloping top edge. */
function kerbStone() {
  const s = new THREE.Shape([new THREE.Vector2(-0.31, 0), new THREE.Vector2(0.31, 0), new THREE.Vector2(0.31, 0.26), new THREE.Vector2(0.25, 0.32), new THREE.Vector2(-0.25, 0.32), new THREE.Vector2(-0.31, 0.26)])
  return new THREE.ExtrudeGeometry(s, { depth: 0.96, bevelEnabled: false }).translate(0, 0, -0.48)
}

/** One metre of clipped hedge; the leafy bumps repeat, so pieces join up. */
function hedgeGeo() {
  const g = new THREE.BoxGeometry(0.44, 0.5, 1.02, 4, 4, 11).translate(0, 0.5, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = ((Math.round((p.getZ(i) + 0.51) * 10.78) % 11) + 11) % 11
    const j = (k: number) => rand(Math.round(p.getX(i) * 50) * 3 + Math.round(p.getY(i) * 50) * 11 + z * 17 + k) - 0.5
    p.setXYZ(i, p.getX(i) + j(1) * 0.07, p.getY(i) + j(2) * 0.08, p.getZ(i))
  }
  g.computeVertexNormals()
  return g
}

/** Things that only exist to cast a shadow live on this layer, hidden from the camera. */
export const SHADOW_LAYER = 2

/**
 * Many copies of one shape along the road, in groups by distance so the parts
 * outside the picture are skipped. "caster" is a simpler shape for the shadow.
 */
function scatter(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, places: { m: THREE.Matrix4; color?: THREE.Color }[], shadow?: { caster: THREE.BufferGeometry; receive?: boolean }) {
  const groups = new Map<number, typeof places>()
  for (const p of places) {
    const k = Math.floor(p.m.elements[14] / 32)
    groups.set(k, [...(groups.get(k) ?? []), p])
  }
  const make = (g: THREE.BufferGeometry, m: THREE.Material, list: typeof places) => {
    const x = new THREE.InstancedMesh(g, m, list.length)
    list.forEach((p, i) => {
      x.setMatrixAt(i, p.m)
      if (p.color) x.setColorAt(i, p.color)
    })
    x.computeBoundingSphere()
    scene.add(x)
    return x
  }
  const meshes: THREE.InstancedMesh[] = []
  for (const list of groups.values()) {
    const x = make(geo, mat, list)
    x.receiveShadow = !!shadow?.receive
    meshes.push(x)
    if (shadow) {
      const c = make(shadow.caster, casterMat(), list)
      c.castShadow = true
      c.layers.set(SHADOW_LAYER)
    }
  }
  return meshes
}
const casterMat = () => once('caster', () => new THREE.MeshBasicMaterial())

const lampGeo = () =>
  once('lamp', () => ({
    pole: join([new THREE.CylinderGeometry(0.06, 0.1, 7.6, 12).translate(0, 3.8, 0), new THREE.CylinderGeometry(0.045, 0.05, 2.4, 10).rotateZ(Math.PI / 2 - 0.12).translate(1.15, 7.7, 0)]),
    head: block(0.75, 0.09, 0.24, 0.035, 2.4, 7.82, 0),
  }))

export class World {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(38, 1, 0.3, 420)
  /** Second camera for scenes that show what the car's own cameras see. */
  pip: { camera: THREE.Camera; label: string; round: boolean; on: boolean } | null = null
  lightMode: Light | null = null
  private ego: Seltos
  private frame = new THREE.Group() // sits on the Seltos, -z forward
  private tilt = new THREE.Group()
  private movers = new Map<string, { a: Actor; g: THREE.Group; v?: Vehicle; path: number[] }>()
  private fx: ((t: number, time: number) => void)[] = []
  private sun = new THREE.DirectionalLight(0xffffff, 2)
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6)
  private sky: THREE.Mesh | null = null
  private themed: ((m: Light) => void)[] = []
  private E = { x: 0, y: 0, rot: 0 }
  private poses = new Map<string, { x: number; y: number; rot: number }>()
  private blinkL = false
  private blinkR = false
  private braking = false
  private sceneLit = false
  private paint: Paint | null = null
  private def: Scene
  private id: string

  constructor(id: string, def: Scene, paint: Paint, quality: { shadows: boolean; detail: number; shadowSize: number }) {
    this.id = id
    this.def = def
    const S = this.scene
    const { shadows } = quality
    S.add(this.hemi, this.sun, this.sun.target)
    this.sun.castShadow = shadows
    this.sun.shadow.mapSize.setScalar(quality.shadowSize)
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 })
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.03
    // Shadows are cast only by what is on the shadow layer (see SHADOW_LAYER).
    this.sun.shadow.camera.layers.set(SHADOW_LAYER)

    this.ego = buildSeltos(paint, { detail: quality.detail, shadows, door: def.fx.some((f) => f.type === 'door') })
    this.ego.car.rotation.y = Math.PI / 2
    this.tilt.add(this.ego.car)
    this.frame.add(this.tilt, contact(2.7, 5.4))
    S.add(this.frame)

    for (const a of def.actors) {
      const path = [0]
      // Distance rolled so far, sampled along the scene; negative while reversing.
      for (let i = 1; i <= 120; i++) {
        const p0 = pose(a, (i - 1) / 120)
        const p1 = pose(a, i / 120)
        const h = (p1.rot * Math.PI) / 180
        path.push(path[i - 1] + (p1.x - p0.x) * Math.sin(h) - (p1.y - p0.y) * Math.cos(h))
      }
      if (a.id === 'ego') {
        this.movers.set('ego', { a, g: this.frame, path })
        continue
      }
      const v = buildTraffic(a.kind as Exclude<Actor['kind'], 'ego'>, a.color ?? '#8a93a3', shadows)
      v.group.rotation.y = Math.PI / 2
      const g = new THREE.Group()
      const [w, l] = SIZE[a.kind]
      g.add(v.group, contact(w * 1.5, l * 1.22))
      S.add(g)
      this.movers.set(a.id, { a, g, v, path })
    }
    this.buildPlace(shadows)
    for (const f of def.fx) this.buildFx(f)
    S.traverse((o) => o.castShadow && o.layers.enable(SHADOW_LAYER))

    if (def.feed) this.pip = { camera: new THREE.PerspectiveCamera(62, 1, 0.1, 420), label: 'LEFT CAMERA', round: true, on: false }
    if (id === 'cam360') this.pip = { camera: new THREE.OrthographicCamera(-4.6, 4.6, 4.6, -4.6, 0.1, 60), label: '360° VIEW', round: false, on: true }
  }

  // --------------------------------------------------------------- the place

  private buildPlace(shadows: boolean) {
    const { road } = this.def
    const S = this.scene
    const ys = this.def.actors.find((a) => a.id === 'ego')!.keys.map((k) => k[2])
    const z0 = Math.min(...ys) - 130
    const z1 = Math.max(...ys) + 45
    const off = (z: number) => (road.curve ? curveOffset(z, road.curve) : 0)
    const surf = (map: THREE.Texture, rough: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ map, roughness: rough, ...extra })
    const put = (g: THREE.BufferGeometry, m: THREE.Material, y = 0) => {
      const x = new THREE.Mesh(g, m)
      x.position.y = y
      x.receiveShadow = shadows
      S.add(x)
      return x
    }
    // Strip of ground between two sideways positions, following any bends.
    const strip = (xa: number, xb: number, from = z0, to = z1, ya = 0, yb = ya) => {
      const n = road.curve ? Math.max(1, Math.ceil((to - from) / 3)) : 1
      const p: number[] = []
      const uv: number[] = []
      const ix: number[] = []
      for (let i = 0; i <= n; i++) {
        const z = from + ((to - from) * i) / n
        const o = off(z)
        p.push(xa + o, ya, z, xb + o, yb, z)
        uv.push((xa + ya) / 4, z / 4, (xb + yb) / 4, z / 4)
        if (i < n) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setIndex(ix)
      g.computeVertexNormals()
      return g
    }
    const rural = RURAL.has(this.id)
    const lot = road.left === undefined
    const tar = surf(noise('tar', [74, 76, 80], 34), 0.88)
    const paintM = new THREE.MeshStandardMaterial({ color: 0xe8e9e6, roughness: 0.6, side: THREE.DoubleSide })
    this.themed.push((m) => {
      // Slightly damp tarmac after dark picks up the lights.
      tar.roughness = m === 'day' ? 0.9 : 0.5
      tar.color.set(m === 'day' ? 0xffffff : m === 'dusk' ? 0xb4b8c6 : 0x9aa0b4)
    })
    const flat = new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)
    const uvs = flat.attributes.uv
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * 100, uvs.getY(i) * 100)
    const midZ = (z0 + z1) / 2
    if (lot) {
      put(flat, road.floor === 'concrete' ? surf(noise('con', [142, 144, 146], 16), 0.45) : tar)
    } else {
      put(flat, surf(rural ? noise('grass', [92, 112, 62], 46) : noise('dirt', [128, 122, 108], 30), 1), -0.03).position.z = midZ
      const L = road.left!
      const R = road.right!
      put(strip(L, R), tar)
      const spans: [number, number][] = road.cross
        ? [
            [z0, road.cross.y - road.cross.half],
            [road.cross.y + road.cross.half, z1],
          ]
        : [[z0, z1]]
      if (road.cross) {
        const g = new THREE.PlaneGeometry(260, road.cross.half * 2).rotateX(-Math.PI / 2)
        const u = g.attributes.uv
        for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 65, u.getY(i) * 2)
        put(g, tar, 0.004).position.z = road.cross.y
        const d: THREE.BufferGeometry[] = []
        for (let x = -120; x < 120; x += 8) if (Math.abs(x) > 8) d.push(new THREE.PlaneGeometry(3, 0.14).rotateX(-Math.PI / 2).translate(x, 0.012, road.cross.y))
        put(join(d), paintM)
      }
      // Raised footpaths with painted kerbs in town, a gravel edge on the highway.
      if (!rural) {
        const walk = surf(noise('walk', [158, 153, 145], 18, 8), 0.9)
        const kerb = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.85, side: THREE.DoubleSide })
        for (const [a, b] of spans) {
          put(strip(L - 3, L, a, b, 0.14), walk)
          put(strip(R, R + 3, a, b, 0.14), walk)
          put(strip(L, L + 0.01, a, b, 0.14, 0), kerb)
          put(strip(R - 0.01, R, a, b, 0, 0.14), kerb)
        }
      } else {
        const gravel = surf(noise('gravel', [132, 118, 96], 50), 1)
        put(strip(L - 1.6, L, z0, z1, -0.005), gravel)
        put(strip(R, R + 1.6, z0, z1, -0.005), gravel)
      }
      const lines: THREE.BufferGeometry[] = []
      for (const [a, b] of spans) {
        lines.push(strip(L + 0.2, L + 0.33, a, b, 0.012), strip(R - 0.33, R - 0.2, a, b, 0.012))
        for (const ln of road.lines ?? []) {
          if (ln.kind === 'solid') lines.push(strip(ln.x - 0.07, ln.x + 0.07, a, b, 0.012))
          if (ln.kind === 'dash') for (let z = Math.ceil(a / 8) * 8; z + 3 < b; z += 8) lines.push(strip(ln.x - 0.07, ln.x + 0.07, z, z + 3, 0.012))
        }
      }
      put(join(lines), paintM)
      // Divider: yellow and black kerb stones with a hedge on top.
      const med = road.lines?.find((l) => l.kind === 'median')
      if (med) {
        const n = Math.floor(z1 - z0)
        const at = Array.from({ length: n }, (_, i) => {
          const z = z0 + i + 0.5
          return { m: new THREE.Matrix4().makeTranslation(med.x + off(z), 0, z), color: new THREE.Color(Math.floor(i / 2) % 2 ? 0xd6a91c : 0x1d1e20) }
        })
        const box = once('median-caster', () => new THREE.BoxGeometry(0.55, 0.74, 1).translate(0, 0.37, 0))
        const cast = { caster: box, receive: shadows }
        scatter(S, once('stone', kerbStone), new THREE.MeshStandardMaterial({ roughness: 0.75 }), at, shadows ? cast : undefined)
        scatter(S, once('hedge', hedgeGeo), new THREE.MeshStandardMaterial({ color: 0x4a6e3a, roughness: 1 }), at.map(({ m }) => ({ m }))).forEach((x) => (x.receiveShadow = shadows))
      }
      for (const z of road.zebra ?? []) {
        const s: THREE.BufferGeometry[] = []
        for (let x = L + 0.6; x < R - 0.3; x += 1.15) s.push(new THREE.PlaneGeometry(0.58, 3).rotateX(-Math.PI / 2).translate(x, 0.014, z))
        put(join(s), paintM)
      }
      if (road.stopLine) put(new THREE.PlaneGeometry(road.stopLine.x1 - road.stopLine.x0, 0.4).rotateX(-Math.PI / 2).translate((road.stopLine.x0 + road.stopLine.x1) / 2, 0.014, road.stopLine.y), paintM)
      this.streetside(L, R, z0, z1, off, rural, shadows)
    }
    if (road.bays) {
      const g: THREE.BufferGeometry[] = []
      const bar = (x0: number, x1: number, y0: number, y1: number) => g.push(new THREE.PlaneGeometry(Math.max(0.1, x1 - x0), Math.max(0.1, y1 - y0)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.012, (y0 + y1) / 2))
      for (const b of road.bays) {
        bar(b.x0 - b.w / 2, b.x1 + b.w / 2, b.y0, b.y0)
        for (let x = b.x0 - b.w / 2; x <= b.x1 + b.w / 2 + 0.01; x += b.w) bar(x, x, b.y0, b.y1)
      }
      put(join(g), paintM)
      this.lotWalls(shadows)
    }
    for (const [x, y] of road.pillars ?? []) {
      const col = new THREE.Mesh(block(0.8, 3.2, 0.8, 0.05, 0, 1.6, 0, 6), new THREE.MeshStandardMaterial({ color: 0xb8babb, roughness: 0.8 }))
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.83, 1.1, 0.83), new THREE.MeshStandardMaterial({ map: hazard(), roughness: 0.6 }))
      band.position.y = 0.65
      col.add(band)
      col.position.set(x, 0, y)
      col.castShadow = band.castShadow = shadows
      S.add(col)
    }
    if (road.signal) {
      const s = road.signal
      const g = new THREE.Group()
      g.position.set(s.x, 0, s.y)
      const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 })
      const pole = new THREE.Mesh(join([new THREE.CylinderGeometry(0.08, 0.1, 4.6, 14).translate(0, 2.3, 0), new THREE.CylinderGeometry(0.06, 0.06, 4.4, 10).rotateZ(Math.PI / 2).translate(2.2, 4.5, 0), block(0.42, 1.25, 0.3, 0.06, 4.2, 4.2, 0), block(0.42, 1.25, 0.3, 0.06, 0, 3.0, 0.1)]), dark)
      pole.castShadow = shadows
      g.add(pole)
      const bulbs = [0, 1].map((k) => {
        const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: k ? 0x18ff7a : 0xff2030 })
        const y = k ? -0.38 : 0.38
        g.add(new THREE.Mesh(join([new THREE.SphereGeometry(0.14, 20, 14).translate(4.2, 4.2 + y, 0.12), new THREE.SphereGeometry(0.14, 20, 14).translate(0, 3.0 + y, 0.22)]), m))
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: k ? 0x18ff7a : 0xff2030, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
        glow.position.set(4.2, 4.2 + y, 0.3)
        glow.scale.setScalar(1.6)
        g.add(glow)
        return { m, glow }
      })
      S.add(g)
      this.fx.push((t) => {
        const green = t >= s.greenAt
        bulbs[0].m.emissiveIntensity = green ? 0.05 : 5
        bulbs[1].m.emissiveIntensity = green ? 5 : 0.05
        bulbs[0].glow.visible = !green
        bulbs[1].glow.visible = green
      })
    }
  }

  private streetside(L: number, R: number, z0: number, z1: number, off: (z: number) => number, rural: boolean, shadows: boolean) {
    const S = this.scene
    const cross = this.def.road.cross
    const clear = (z: number, m = 7) => !cross || Math.abs(z - cross.y) > cross.half + m
    const Q = new THREE.Quaternion()
    const V = new THREE.Vector3()
    const K = new THREE.Vector3()
    const UP = new THREE.Vector3(0, 1, 0)
    // Trees.
    const spots: [number, number, number][] = []
    for (let z = z0, i = 0; z < z1; z += rural ? 7 : 12, i++)
      for (const s of [-1, 1]) {
        const x = s < 0 ? L - (rural ? 5 + rand(i) * 22 : 2.2) : R + (rural ? 5 + rand(i + 50) * 22 : 2.2)
        const zz = z + rand(i * 3 + s) * 3
        if (clear(zz, cross ? 16 : 0)) spots.push([x + off(zz), zz, 0.75 + rand(i * 7 + s * 2) * 0.5])
      }
    const T = treeGeo()
    const trees = spots.map(([x, z, s], i) => ({
      m: new THREE.Matrix4().compose(V.set(x, 0, z), Q.setFromAxisAngle(UP, i * 2.4), K.setScalar(s)),
      color: new THREE.Color().setHSL(0.27 + rand(i) * 0.06, 0.42, 0.24 + rand(i + 9) * 0.1),
    }))
    scatter(S, T.leaves, seeThrough(leafMat()), trees, shadows ? { caster: T.caster } : undefined)
    scatter(S, T.trunk, seeThrough(new THREE.MeshStandardMaterial({ color: 0x5b4634, roughness: 1 })), trees.map(({ m }) => ({ m })))

    if (rural) return
    // Buildings.
    const list: { x: number; z: number; w: number; d: number; h: number }[] = []
    for (const s of [-1, 1])
      for (let z = z0, i = 0; z < z1; i++) {
        const d = 9 + rand(i * 5 + s) * 7
        const w = 10
        const h = 7 + Math.floor(rand(i * 11 + s * 3) * 5) * 3.2
        if (clear(z + d / 2, d / 2 + 4)) list.push({ x: s < 0 ? L - 4.6 - w / 2 : R + 4.6 + w / 2, z: z + d / 2, w, d, h })
        z += d + 1.2
      }
    const wall = new THREE.MeshStandardMaterial({ map: facade(false), emissiveMap: facade(true), emissive: 0xffffff, roughness: 0.9 })
    const tones = [0xd9cdb8, 0xc9a98a, 0xb7c4c9, 0xd8d8d2, 0xbf9a86, 0xa9b79f]
    const geos = new Map<number, THREE.BufferGeometry[]>()
    list.forEach((b, i) => {
      const g = new THREE.BoxGeometry(b.w, b.h, b.d)
      const uv = g.attributes.uv
      const n = g.attributes.normal
      for (let k = 0; k < uv.count; k++) {
        const across = Math.abs(n.getX(k)) > 0.5 ? b.d : b.w
        if (Math.abs(n.getY(k)) > 0.5) uv.setXY(k, 0.02, 0.02)
        else uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(across / 3)) * 0.25, uv.getY(k) * Math.round(b.h / 3.2) * 0.25)
      }
      g.translate(b.x, b.h / 2, b.z)
      const tone = i % tones.length
      geos.set(tone, [...(geos.get(tone) ?? []), g])
    })
    for (const [tone, gs] of geos) {
      const m = wall.clone()
      m.color.set(tones[tone])
      S.add(new THREE.Mesh(mergeGeometries(gs), m))
      this.themed.push((mode) => (m.emissiveIntensity = mode === 'day' ? 0 : 0.85))
    }
    // Shop signs at street level.
    const names = ['FILTER COFFEE', 'SRI SAGAR', 'MEDICALS', 'BAKERY', 'MOBILE WORLD', 'DARSHINI']
    const cols = ['#b3261e', '#0f6b3c', '#1b4fa0', '#a85a00', '#5b2a86', '#0d6b75']
    names.forEach((text, k) => {
      const mine = list.filter((_, i) => i % names.length === k)
      if (!mine.length) return
      const tex = once(`shop${k}`, () => label(text, 512, 96, cols[k], '#fff6df', '800 58px Arial'))
      const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, roughness: 0.6 })
      this.themed.push((mode) => (m.emissiveIntensity = mode === 'day' ? 0.05 : 1.1))
      const signs = mine.map((b) => {
        const left = b.x < 0
        return new THREE.PlaneGeometry(5.2, 0.98).rotateY(left ? Math.PI / 2 : -Math.PI / 2).translate(b.x + (left ? 1 : -1) * (b.w / 2 + 0.06), 3, b.z)
      })
      S.add(new THREE.Mesh(mergeGeometries(signs), m))
    })
    // Street lamps, with pools of light on the road after dark.
    const posts: [number, number, number][] = []
    for (let z = z0 + 6; z < z1; z += 24) for (const s of [-1, 1]) if (clear(z, 3)) posts.push([s < 0 ? L - 0.7 : R + 0.7, z + (s > 0 ? 12 : 0), s])
    const G = lampGeo()
    const hm = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, emissive: 0xffd9a0 })
    const pm = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffb45e, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.34 })
    const at = posts.map(([x, z, s]) => ({ m: new THREE.Matrix4().compose(V.set(x, 0, z), Q.setFromAxisAngle(UP, s < 0 ? 0 : Math.PI), K.setScalar(1)) }))
    scatter(S, G.pole, seeThrough(new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.7 })), at)
    scatter(S, G.head, hm, at)
    const pools = scatter(
      S,
      once('pool', () => new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2)),
      pm,
      posts.map(([x, z, s]) => ({ m: new THREE.Matrix4().makeTranslation(x - s * 2.4, 0.02, z) })),
    )
    this.themed.push((m) => {
      hm.emissiveIntensity = m === 'day' ? 0 : 6
      pools.forEach((p) => (p.visible = m !== 'day'))
    })
  }

  private lotWalls(shadows: boolean) {
    const S = this.scene
    const b = this.def.road.bays![0]
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(g, m)
      x.receiveShadow = x.castShadow = shadows
      S.add(x)
    }
    if (this.def.road.floor === 'concrete') {
      // Basement: walls with a yellow band, a row of columns and tube lights.
      const side = this.id === 'side'
      const wall = new THREE.MeshStandardMaterial({ color: 0xc3c7ca, roughness: 0.9 })
      const band = new THREE.MeshStandardMaterial({ color: 0xe0a800, roughness: 0.7 })
      for (const z of side ? [-48] : [-15, 12]) {
        add(new THREE.BoxGeometry(80, 4.4, 0.3).translate(0, 2.2, z), wall)
        add(new THREE.BoxGeometry(80.1, 0.5, 0.36).translate(0, 0.9, z), band)
      }
      add(new THREE.BoxGeometry(0.3, 4.4, 80).translate(side ? -9 : -20, 2.2, -10), wall)
      add(new THREE.BoxGeometry(0.36, 0.5, 80).translate(side ? -9 : -20, 0.9, -10), band)
      const tubes = join([-14, -7, 0, 7, 14].map((x) => new THREE.BoxGeometry(2.6, 0.08, 0.14).translate(x, 3.7, side ? -47.7 : -14.7)))
      add(tubes, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f8ff, emissiveIntensity: 4 }))
      return
    }
    // Outdoor parking in front of a row of shops.
    add(new THREE.BoxGeometry(70, 0.16, 3).translate(0, 0.08, b.y0 - 2), new THREE.MeshStandardMaterial({ color: 0xb3aea4, roughness: 0.9 }))
    this.streetside(-60, 200, b.y0 - 8, b.y0 - 7, () => 0, false, shadows)
    const wall = new THREE.MeshStandardMaterial({ map: facade(false), emissiveMap: facade(true), emissive: 0xffffff, roughness: 0.9, color: 0xd6c8b2 })
    this.themed.push((m) => (wall.emissiveIntensity = m === 'day' ? 0 : 0.8))
    const g = new THREE.BoxGeometry(70, 9.6, 6)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 0.75)
    add(g.translate(0, 4.8, b.y0 - 6.6), wall)
  }

  // --------------------------------------------------------------- effects

  private buildFx(f: Fx) {
    const { frame, scene: S } = this
    const add = <T extends THREE.Object3D>(o: T, to: THREE.Object3D = frame, y = 0.05) => {
      o.position.y += y
      to.add(o)
      return o
    }
    switch (f.type) {
      case 'radar': {
        const far = add(fan(32, 19, C.sensor))
        const wide = add(fan(17, 54, C.violet), frame, 0.04)
        far.position.z = -2.2
        wide.position.z = -1
        this.fx.push((t) => {
          const o = fade(t, f.t0, f.t1)
          setFan(far, o * 0.95)
          setFan(wide, o * 0.5)
        })
        break
      }
      case 'lock': {
        const a = this.def.actors.find((x) => x.id === f.target)!
        const [w, l] = SIZE[a.kind]
        const h = { car: 1.5, suv: 1.7, ego: 1.7, bus: 3.1, truck: 3.0, auto: 1.8, scooter: 1.7, cyclist: 1.7, ped: 1.75 }[a.kind]
        const b = brackets(Math.max(1, w * 1.15), h + 0.15, Math.max(1, l * 1.08), C.sensor)
        S.add(b)
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 1).rotateX(-Math.PI / 2), glowMat(C.sensor, 0.9))
        line.renderOrder = 6
        const tag = new Tag(0.62)
        if (f.gap) S.add(line, tag.sprite)
        this.fx.push((t) => {
          const p = this.poses.get(f.target)!
          const o = fade(t, f.t0, f.t1)
          b.visible = o > 0.01
          b.position.set(p.x, 0, p.y)
          b.rotation.y = (-p.rot * Math.PI) / 180
          ;(b.material as THREE.MeshBasicMaterial).opacity = o * 0.95
          const near = this.E.y - 2.3
          const end = p.y + l / 2
          const show = !!f.gap && o > 0.5 && near - end > 0.3 && Math.abs(p.x - this.E.x) < 1.2
          line.visible = tag.sprite.visible = show
          if (show) {
            line.scale.z = near - end
            line.position.set(this.E.x + 1.25, 0.05, (near + end) / 2)
            tag.sprite.position.set(this.E.x + 2.4, 0.75, (near + end) / 2)
            tag.set(`${(near - end).toFixed(1)} m`, 'rgba(4,14,22,.82)', C.sensor)
          }
        })
        break
      }
      case 'warn': {
        const col = f.level === 'red' ? C.red : C.amber
        const g = new THREE.Group()
        const disc = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2), glowMat(col, 0.22))
        const rings = [0, 1].map(() => new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2), glowMat(col)))
        const tag = new Tag(0.95)
        tag.set('!', col, f.level === 'red' ? '#fff' : '#1a1000')
        g.add(disc, ...rings, tag.sprite)
        g.position.y = 0.06
        S.add(g)
        this.fx.push((t, time) => {
          const o = fade(t, f.t0, f.t1)
          g.visible = o > 0.01
          if (!g.visible) return
          const p = f.target ? this.poses.get(f.target)! : this.E
          g.position.set(p.x, 0.06, p.y)
          rings.forEach((r, i) => {
            const k = (time * 1.1 + i * 0.5) % 1
            r.scale.setScalar(1.4 + k * 2.6)
            ;(r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * o
          })
          tag.sprite.visible = !!f.target
          tag.sprite.position.y = (SIZE[this.def.actors.find((a) => a.id === f.target)?.kind ?? 'car'][1] > 6 ? 3.8 : 2.5) + Math.sin(time * 6) * 0.08
        })
        break
      }
      case 'brake': {
        const tag = new Tag(0.85)
        tag.set('BRAKING', C.red)
        tag.sprite.position.set(0, 2.55, 0)
        frame.add(tag.sprite)
        this.fx.push((t, time) => {
          const v = on(t, f.t0, f.t1)
          tag.sprite.visible = v
          tag.sprite.material.opacity = 0.75 + Math.sin(time * 14) * 0.25
          if (v) this.braking = true
        })
        break
      }
      case 'zone': {
        const s = f.side === 'R' ? 1 : -1
        const sh = new THREE.Shape([new THREE.Vector2(s * 1.1, 0.5), new THREE.Vector2(s * 4.5, 0.5), new THREE.Vector2(s * 4.5, -8), new THREE.Vector2(s * 1.1, -4)])
        const floor = add(new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), glowMat(C.sensor, 0.3)))
        const wall = add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: false }).rotateX(-Math.PI / 2), glowMat(C.sensor, 0.08)))
        floor.renderOrder = wall.renderOrder = 5
        this.fx.push((t, time) => {
          const o = fade(t, f.t0, f.t1)
          const hot = !!f.hot && on(t, f.hot[0], f.hot[1])
          for (const [m, k] of [
            [floor, hot ? 0.42 + Math.sin(time * 9) * 0.14 : 0.2],
            [wall, hot ? 0.16 : 0.06],
          ] as const) {
            const x = m.material as THREE.MeshBasicMaterial
            x.color.set(hot ? C.amber : C.sensor)
            x.opacity = k * o
            m.visible = o > 0.01
          }
        })
        break
      }
      case 'cross': {
        const fans = [-1, 1].map((s) => {
          const m = add(fan(20, 84, C.sensor))
          m.position.set(s * 0.8, 0.05, 2.1)
          m.rotation.y = -s * ((133 * Math.PI) / 180)
          return m
        })
        this.fx.push((t) => {
          const o = fade(t, f.t0, f.t1)
          const hot = !!f.hot && on(t, f.hot[0], f.hot[1])
          setFan(fans[0], o * (hot ? 1.2 : 0.8), hot ? C.amber : C.sensor)
          setFan(fans[1], o * 0.7)
        })
        break
      }
      case 'sonar': {
        const g = new THREE.Group()
        const side = f.where === 'side'
        const arcs = [0, 1, 2].map((i) => {
          const r = 0.55 + i * 0.5
          const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.24, 48, 1, -Math.PI / 2 - 0.95, 1.9).rotateX(-Math.PI / 2), glowMat(C.good))
          m.renderOrder = 6
          g.add(m)
          return m
        })
        if (side) {
          g.position.set(-0.75, 0.1, 0)
          g.rotation.y = -Math.PI / 2
        } else g.position.set(0, 0.1, 2.05)
        frame.add(g)
        const cols = [C.red, C.amber, C.good]
        this.fx.push((t, time) => {
          const level = [...f.levels].reverse().find((l) => t >= l[0])?.[1] ?? 0
          g.visible = on(t, f.t0, f.t1)
          arcs.forEach((m, i) => {
            const x = m.material as THREE.MeshBasicMaterial
            const lit = level >= 3 - i
            x.color.set(lit ? cols[i] : '#8fa0b5')
            x.opacity = lit ? 0.65 + Math.sin(time * (6 + level * 5)) * 0.3 : 0.18
          })
        })
        break
      }
      case 'lane':
      case 'center':
      case 'trail': {
        this.buildStrip(f)
        break
      }
      case 'nudge': {
        const s = f.dir === 'L' ? -1 : 1
        const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-s * 1.7, 0.4, 0.8), new THREE.Vector3(-s * 1.7, 0.4, -4.4), new THREE.Vector3(s * 1.1, 0.4, -5.2))
        const tip = new THREE.ConeGeometry(0.36, 0.8, 24).rotateZ((-s * Math.PI) / 2)
        tip.rotateY(s * 0.28)
        tip.translate(s * 1.35, 0.4, -5.28)
        const m = new THREE.Mesh(join([new THREE.TubeGeometry(path, 40, 0.11, 12), tip]), glowMat(C.good, 0.95))
        m.renderOrder = 6
        frame.add(m)
        this.fx.push((t, time) => {
          const o = fade(t, f.t0, f.t1)
          m.visible = o > 0.01
          ;(m.material as THREE.MeshBasicMaterial).opacity = o * (0.8 + Math.sin(time * 8) * 0.2)
        })
        break
      }
      case 'beam': {
        this.sceneLit = true
        const beam = (len: number, w: number) => {
          const m = add(fan(len, w, '#ffe9b8'))
          m.position.z = -2.2
          return m
        }
        const high = beam(58, 26)
        const low = beam(19, 46)
        const spot = new THREE.SpotLight(0xffedc8, 900, 120, 0.3, 0.7, 1.6)
        spot.position.set(0, 0.9, -2.2)
        spot.target.position.set(0, 0.4, -20)
        frame.add(spot, spot.target)
        this.fx.push((t) => {
          const i = f.keys.findLastIndex((k) => t >= k[0])
          const mode = f.keys[Math.max(0, i)][1]
          const k = Math.min(1, (t - f.keys[Math.max(0, i)][0]) / 0.03)
          const h = mode === 'high' ? k : 1 - k
          setFan(high, i === 0 && mode === 'high' ? 0.8 : h * 0.8)
          setFan(low, 0.9 - h * 0.35)
          spot.intensity = 260 + 900 * h
          spot.target.position.set(0, 0.2 + h * 0.6, -9 - h * 22)
        })
        break
      }
      case 'door': {
        const person = buildTraffic('ped', '#c2553d', this.sun.castShadow)
        person.group.position.set(1.75, 0, 0.1)
        frame.add(person.group)
        this.fx.push((t) => {
          const open = smooth(
            f.keys.map((k) => k[0]),
            f.keys.map((k) => k[1]),
            t,
          )
          this.ego.setDoor(open)
          person.group.visible = open > 0.75
        })
        break
      }
      case 'cams': {
        const fans = (
          [
            [0, -2.2, 0],
            [0, 2.2, Math.PI],
            [-1, -0.7, Math.PI / 2],
            [1, -0.7, -Math.PI / 2],
          ] as const
        ).map(([x, z, r], i) => {
          const m = add(fan(6.5, 128, i % 2 ? C.sensor : C.good))
          m.position.set(x, 0.05 + i * 0.004, z)
          m.rotation.y = r
          return m
        })
        this.fx.push((t) => fans.forEach((m, i) => setFan(m, fade(t, f.t0 + i * 0.05, f.t1 + 1, 0.05) * 0.6)))
        break
      }
      case 'blink':
        this.fx.push((t, time) => {
          if (!on(t, f.t0, f.t1) || Math.floor(time * 2.8) % 2) return
          if (f.side === 'L') this.blinkL = true
          else this.blinkR = true
        })
        break
    }
  }

  /** Glowing strips along the road: a crossed lane line, the lane guide, or the path driven. */
  private buildStrip(f: Extract<Fx, { type: 'lane' | 'center' | 'trail' }>) {
    const ego = this.def.actors.find((a) => a.id === 'ego')!
    const off = (z: number) => (this.def.road.curve ? curveOffset(z, this.def.road.curve) : 0)
    const line = (at: (i: number) => [number, number], n: number, w: number, color: string, dashed: boolean) => {
      const p: number[] = []
      const ix: number[] = []
      for (let i = 0; i <= n; i++) {
        const [x, z] = at(i / n)
        p.push(x - w / 2, 0.03, z, x + w / 2, 0.03, z)
        if (i < n) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.setIndex(ix)
      const m = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { c: { value: new THREE.Color(color) }, o: { value: 1 }, z: { value: 0 }, a: { value: 0 }, b: { value: 0 }, d: { value: dashed ? 1 : 0 }, time: clock },
        vertexShader: 'varying float vz; void main(){ vz=position.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `
          varying float vz; uniform vec3 c; uniform float o,z,a,b,d,time;
          void main(){
            float k=vz-z; // negative is ahead of the car
            float v=smoothstep(-a,-a*.5,k)*(1.-smoothstep(b*.5,b,k));
            if(d>.5) v*=step(.45,fract(vz*.6));
            v*=.75+.25*sin(vz*.8+time*7.);
            gl_FragColor=vec4(c,v*o);
            #include <colorspace_fragment>
          }`,
      })
      const mesh = new THREE.Mesh(g, m)
      mesh.renderOrder = 5
      mesh.frustumCulled = false
      this.scene.add(mesh)
      return m.uniforms
    }
    const zs = ego.keys.map((k) => k[2])
    const from = Math.max(...zs) + 20
    const to = Math.min(...zs) - 60
    const straight = (x: number) => (u: number): [number, number] => {
      const z = from + (to - from) * u
      return [x + off(z), z]
    }
    if (f.type === 'lane') {
      const u = line(straight(f.x), 90, 0.42, C.amber, false)
      this.fx.push((t, time) => {
        u.z.value = this.E.y
        u.a.value = 16
        u.b.value = 9
        u.o.value = fade(t, f.t0, f.t1) * (0.7 + Math.sin(time * 14) * 0.3)
      })
    } else if (f.type === 'center') {
      const us = [line(straight(-6.85), 90, 0.26, C.good, false), line(straight(-3.65), 90, 0.26, C.good, false), line(straight(-5.25), 90, 0.12, C.good, true)]
      this.fx.push((t) =>
        us.forEach((u) => {
          u.z.value = this.E.y
          u.a.value = 34
          u.b.value = 7
          u.o.value = fade(t, f.t0, f.t1 + 1)
        }),
      )
    } else {
      const at = (u: number): [number, number] => {
        const p = pose(ego, f.t0 + (1 - f.t0) * u)
        return [p.x, p.y]
      }
      const u = line(at, 140, 0.34, C.amber, false)
      this.fx.push((t) => {
        u.z.value = this.E.y + 2.2
        u.a.value = 0.01
        u.b.value = 60
        u.o.value = t > f.t0 ? 0.85 : 0
      })
    }
  }

  // --------------------------------------------------------------- per frame

  setLight(m: Light, env: THREE.Texture) {
    if (this.lightMode === m) return
    this.lightMode = m
    const S = this.scene
    S.environment = env
    S.environmentIntensity = m === 'day' ? 0.75 : m === 'dusk' ? 0.95 : 1.1
    if (this.sky) S.remove(this.sky)
    this.sky = SKY[m]()
    this.sky.scale.setScalar(300)
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    S.add(this.sky)
    S.fog = new THREE.Fog(m === 'day' ? 0xd3e2ee : m === 'dusk' ? 0x4f587a : 0x080c16, m === 'night' ? 30 : 45, m === 'night' ? 120 : 170)
    this.hemi.intensity = m === 'day' ? 0.7 : m === 'dusk' ? 1.25 : 0.7
    this.hemi.color.set(m === 'day' ? 0xdcecff : 0x93a6e6)
    this.hemi.groundColor.set(m === 'day' ? 0x8a8478 : 0x2b2c36)
    this.sun.color.set(m === 'day' ? 0xfff0d8 : m === 'dusk' ? 0xffdcc8 : 0x8fa6ff)
    this.sun.intensity = m === 'day' ? 2.9 : m === 'dusk' ? 1.2 : 0.7
    this.sun.userData.dir = m === 'day' ? new THREE.Vector3(-14, 26, 10) : m === 'dusk' ? new THREE.Vector3(-20, 15, 14) : new THREE.Vector3(10, 24, 8)
    if (this.def.road.floor === 'concrete') {
      // Basements have no sky: even white light from above, dimmer in dark mode.
      const k = m === 'day' ? 1 : 0.55
      S.environmentIntensity = m === 'day' ? 0.55 : 1
      this.sky.visible = false
      S.background = new THREE.Color(0x9aa0a6).multiplyScalar(k * k)
      S.fog = null
      this.hemi.color.set(0xf1f5fa)
      this.hemi.groundColor.set(0x6d7074)
      this.hemi.intensity = 0.9 * k
      this.sun.color.set(0xf4f8ff)
      this.sun.intensity = 1.9 * k
      this.sun.userData.dir = new THREE.Vector3(-4, 24, 7)
    }
    this.themed.forEach((fn) => fn(m))
  }

  setPaint(p: Paint) {
    if (this.paint === p) return
    this.paint = p
    this.ego.setPaint(p)
  }

  update(t: number, time: number, aspect: number) {
    clock.value = time
    const lit = this.lightMode === 'day' ? 0.12 : 0.85
    this.poses.clear()
    this.blinkL = this.blinkR = this.braking = false
    for (const [id, m] of this.movers) {
      const p = pose(m.a, t)
      this.poses.set(id, p)
      m.g.position.set(p.x, 0, p.y)
      m.g.rotation.y = (-p.rot * Math.PI) / 180
      const i = Math.min(119, Math.floor(t * 120))
      const dist = m.path[i] + (m.path[i + 1] - m.path[i]) * (t * 120 - i)
      if (id === 'ego') {
        this.E = p
        let turn = pose(m.a, Math.min(1, t + 0.02)).rot - pose(m.a, Math.max(0, t - 0.02)).rot
        if (Math.abs(turn) > 180) turn = 0
        this.ego.roll(dist, Math.max(-0.5, Math.min(0.5, turn * 0.05)))
      } else if (m.v) {
        m.v.roll(dist)
        const v0 = speed(m.a, Math.max(0, t - 0.03))
        const v1 = speed(m.a, t)
        m.v.setLights(m.a.lights ? 1 : lit * 0.7, v1 < v0 - 3 || v1 < 0.5 ? 1 : 0)
      }
    }
    this.fx.forEach((fn) => fn(t, time))
    const ego = this.movers.get('ego')!.a
    const v0 = speed(ego, Math.max(0, t - 0.02))
    const v1 = speed(ego, t)
    const slowing = v0 - v1
    this.ego.setLights({ head: this.sceneLit ? 1 : lit, brake: this.braking || slowing > 3 || v1 < 0.5 ? 1 : 0, left: this.blinkL, right: this.blinkR })
    // The nose dips under hard braking.
    this.tilt.rotation.x = -Math.max(-0.012, Math.min(0.03, slowing * 0.0011))

    const E = this.E
    const dir = this.sun.userData.dir as THREE.Vector3
    this.sun.position.set(E.x + dir.x, dir.y, E.y - 5 + dir.z)
    this.sun.target.position.set(E.x, 0, E.y - 5)
    if (this.sky) this.sky.position.set(E.x, 0, E.y)

    // Camera: slow orbit around the car as the scene plays.
    const s = SHOTS[this.id] ?? SHOTS.scc
    const az = ((s.az[0] + (s.az[1] - s.az[0]) * t) * Math.PI) / 180
    const el = (s.el * Math.PI) / 180
    // Pull back on narrow pictures so the action still fits across.
    const dist = s.dist * Math.max(1, Math.min(1.5, 1.12 / aspect))
    const tx = s.at ? s.at[0] * 0.75 + E.x * 0.25 : E.x * 0.85
    const tz = s.at ? s.at[1] * 0.75 + E.y * 0.25 : E.y - (s.fwd ?? 4)
    this.camera.aspect = aspect
    this.camera.position.set(tx + Math.sin(az) * Math.cos(el) * dist, 0.8 + Math.sin(el) * dist, tz + Math.cos(az) * Math.cos(el) * dist + (s.at ? 0 : (s.fwd ?? 4) * 0.55))
    this.camera.lookAt(tx, 0.9, tz)
    this.camera.updateProjectionMatrix()

    if (this.pip) {
      const c = this.pip.camera
      const h = (E.rot * Math.PI) / 180
      if (this.def.feed) {
        this.pip.on = on(t, this.def.feed[0], this.def.feed[1])
        // On the left mirror, looking back and slightly out.
        const x = E.x - Math.cos(h) * 1.12 - Math.sin(h) * -0.75
        const z = E.y - Math.sin(h) * 1.12 - Math.cos(h) * 0.75
        c.position.set(x, 1.12, z)
        c.lookAt(x - 1.3 - Math.sin(h) * 6, 0.75, z + 6)
      } else {
        c.position.set(E.x, 20, E.y)
        c.up.set(Math.sin(h), 0, -Math.cos(h))
        c.lookAt(E.x, 0, E.y)
      }
    }
  }

  /** All worlds draw into one shared shadow picture instead of keeping one each. */
  shareShadow(map: THREE.WebGLRenderTarget | null) {
    if (map) this.sun.shadow.map = map
  }
  shadowMap = () => this.sun.shadow.map as THREE.WebGLRenderTarget | null

  dispose() {
    this.sun.shadow.map = null // shared, so it must survive
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      if (o instanceof THREE.Mesh && !o.geometry.userData.shared) o.geometry.dispose()
      if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) [o.material].flat().forEach((m: THREE.Material) => m.dispose())
    })
  }
}

/** Yellow and black warning stripes for pillars. */
const hazard = () =>
  once('hazard', () => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#f2c21a'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = '#16171a'
    for (let i = -2; i < 4; i++) {
      g.beginPath()
      g.moveTo(i * 64, 128)
      g.lineTo(i * 64 + 32, 128)
      g.lineTo(i * 64 + 160, 0)
      g.lineTo(i * 64 + 128, 0)
      g.fill()
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })
