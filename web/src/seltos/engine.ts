// One shared WebGL renderer draws every feature scene on the page, then copies
// each picture into that scene's own canvas. Browsers (iPhones especially)
// allow only a few WebGL contexts, and this page shows more than 25 scenes.

import * as THREE from 'three'
import { environment } from './light'
import { getPaint } from './paint'
import type { Scene } from './scenes'
import { World, type Light } from './world'

export interface View {
  canvas: HTMLCanvasElement
  id: string
  scene: Scene
  /** Current scene time, 0–1. */
  t: () => number
  dark: () => boolean
  /** Small looping cards run at half rate. */
  small: boolean
  visible: boolean
  /** About to scroll into view: get its world ready ahead of time. */
  near: boolean
}

const phone = () => window.matchMedia('(pointer: coarse)').matches

/** Detail levels, picked once from the device. */
export const quality = () => {
  const p = phone()
  return { phone: p, shadows: true, detail: p ? 0.5 : 0.7, shadowSize: p ? 1024 : 2048, dpr: Math.min(window.devicePixelRatio || 1, 2) }
}

export const webgl = (() => {
  let ok: boolean | null = null
  return () => {
    if (ok === null) {
      try {
        const c = document.createElement('canvas')
        const gl = c.getContext('webgl2')
        ok = !!gl
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
      } catch {
        ok = false
      }
    }
    return ok
  }
})()

class Engine {
  private r: THREE.WebGLRenderer
  private views = new Set<View>()
  private worlds = new Map<string, World>()
  private envs = new Map<Light, THREE.Texture>()
  private raf = 0
  private n = 0
  private q = quality()
  /** Lowered automatically if the device can't keep up. */
  private scale = 1
  private slow = 0
  private last = 0

  constructor() {
    this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.r.setPixelRatio(1)
    this.r.setSize(16, 16, false)
    this.r.toneMapping = THREE.ACESFilmicToneMapping
    this.r.shadowMap.enabled = this.q.shadows
    this.r.shadowMap.type = THREE.PCFShadowMap
    this.r.setScissorTest(true)
  }

  add(v: View) {
    this.views.add(v)
    if (!this.raf) this.raf = requestAnimationFrame(this.loop)
    return () => {
      this.views.delete(v)
      if (!this.views.size) {
        cancelAnimationFrame(this.raf)
        this.raf = 0
      }
    }
  }

  private world(v: View) {
    let w = this.worlds.get(v.id)
    if (w) this.worlds.delete(v.id)
    else w = new World(v.id, v.scene, getPaint(), this.q)
    // Most recently used last; drop the oldest so memory stays flat.
    this.worlds.set(v.id, w)
    if (this.worlds.size > 9) {
      const [k, old] = this.worlds.entries().next().value!
      old.dispose()
      this.worlds.delete(k)
    }
    return w
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    this.n++
    const seen = [...this.views].filter((v) => v.visible)
    // Build one upcoming world at a time, before it is needed, so scrolling doesn't stutter.
    if (this.n % 6 === 0) {
      const next = [...this.views].find((v) => v.near && !v.visible && !this.worlds.has(v.id))
      if (next) this.draw(next, now / 1000)
    }
    if (!seen.length) {
      this.last = 0
      return
    }
    if (this.last) {
      const ms = now - this.last
      this.slow = ms < 200 ? this.slow * 0.95 + ms * 0.05 : this.slow
      if (this.slow > 30 && this.scale > 0.55) {
        this.scale *= 0.85
        this.slow = 18
      }
    }
    this.last = now
    seen.forEach((v, i) => {
      if (v.small && (this.n + i) % 2) return
      this.draw(v, now / 1000)
    })
  }

  draw(v: View, time: number) {
    const k = this.q.dpr * (v.small ? 0.85 : 1) * this.scale
    const w = Math.round(v.canvas.clientWidth * k)
    const h = Math.round(v.canvas.clientHeight * k)
    if (w < 8 || h < 8) return
    if (v.canvas.width !== w || v.canvas.height !== h) {
      v.canvas.width = w
      v.canvas.height = h
    }
    const buf = this.r.domElement
    if (buf.width < w || buf.height < h) this.r.setSize(Math.max(buf.width, w), Math.max(buf.height, h), false)
    const mode: Light = v.scene.night ? 'night' : v.scene.dusk || v.dark() ? 'dusk' : 'day'
    if (!this.envs.has(mode)) {
      this.r.setScissorTest(false)
      this.envs.set(mode, environment(this.r, mode))
      this.r.setScissorTest(true)
    }
    const world = this.world(v)
    world.setLight(mode, this.envs.get(mode)!)
    world.setPaint(getPaint())
    world.update(Math.min(1, Math.max(0, v.t())), time, w / h)
    this.r.toneMappingExposure = mode === 'day' ? 0.92 : 1.1
    this.r.setViewport(0, 0, w, h)
    this.r.setScissor(0, 0, w, h)
    this.r.render(world.scene, world.camera)
    const g = v.canvas.getContext('2d')!
    g.drawImage(buf, 0, buf.height - h, w, h, 0, 0, w, h)

    // Picture-in-picture: what the car's own cameras see.
    const p = world.pip
    if (p?.on) {
      const s = Math.round(Math.min(w, h) * 0.34)
      const m = Math.round(12 * k)
      this.r.setViewport(0, 0, s, s)
      this.r.setScissor(0, 0, s, s)
      this.r.render(world.scene, p.camera)
      const x = w - s - m
      g.save()
      g.beginPath()
      if (p.round) g.arc(x + s / 2, m + s / 2, s / 2, 0, Math.PI * 2)
      else g.roundRect(x, m, s, s, 14 * k)
      g.save()
      g.clip()
      // A mirror camera's picture is flipped, like looking in the mirror.
      if (p.round) {
        g.translate(x + s, m)
        g.scale(-1, 1)
        g.drawImage(buf, 0, buf.height - s, s, s, 0, 0, s, s)
      } else g.drawImage(buf, 0, buf.height - s, s, s, x, m, s, s)
      g.restore()
      g.lineWidth = 2.5 * k
      g.strokeStyle = '#37d4ff'
      g.stroke()
      g.font = `800 ${Math.round(10 * k)}px "Inter Variable", Inter, sans-serif`
      const tw = g.measureText(p.label).width + 14 * k
      const ly = m + s - 9 * k
      g.fillStyle = 'rgba(4,10,18,.85)'
      g.beginPath()
      g.roundRect(x + s / 2 - tw / 2, ly, tw, 18 * k, 9 * k)
      g.fill()
      g.fillStyle = '#37d4ff'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(p.label, x + s / 2, ly + 9.5 * k)
      g.restore()
    }
  }
}

let engine: Engine | null = null
export const getEngine = () => (engine ??= new Engine())
