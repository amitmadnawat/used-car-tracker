// One shared WebGL renderer draws every feature scene on the page, then copies
// each picture into that scene's own canvas. Browsers (iPhones especially)
// allow only a few WebGL contexts, and this page shows more than 25 scenes.

import * as THREE from 'three'
import type { SceneClock } from './clock'
import { EXPOSURE, TONE, environment, photos } from './light'
import { Pace, pixelRatio, sharpRatio } from './pace'
import { getPaint } from './paint'
import type { Scene } from './scenes'
import { World, type Light } from './world'

export interface View {
  canvas: HTMLCanvasElement
  id: string
  scene: Scene
  clock: SceneClock
  dark: () => boolean
  /** Looping cards share their turns when several are on screen. */
  small: boolean
  visible: boolean
  /** How much of it is on screen, 0–1. */
  share: number
  /** Coming up soon: get its world ready ahead of time. */
  near: boolean
  /** Size on the page, in CSS pixels. */
  w: number
  h: number
}

const phone = () => window.matchMedia('(pointer: coarse)').matches

/** Detail levels, picked once from the device. */
export const quality = () => {
  const p = phone()
  return { phone: p, shadows: true, detail: p ? 0.5 : 0.7, shadowSize: p ? 1024 : 2048 }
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

/** How many built worlds to keep, so going back up the page is instant. */
const KEEP = 12

interface Slot {
  world: World
  /** Shaders compiled and models uploaded: drawing it no longer stalls. */
  ready: boolean
}

class Engine {
  private r: THREE.WebGLRenderer
  private views = new Set<View>()
  private slots = new Map<string, Slot>()
  private envs = new Map<Light, THREE.Texture>()
  private raf = 0
  private n = 0
  private q = quality()
  private pace = new Pace()
  private building = false
  /** Every world borrows this one shadow picture; it is redrawn each time anyway. */
  private shadow: THREE.WebGLRenderTarget | null = null

  constructor() {
    this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false })
    this.r.setPixelRatio(1)
    this.r.setSize(16, 16, false)
    this.r.toneMapping = TONE
    this.r.shadowMap.enabled = this.q.shadows
    this.r.shadowMap.type = THREE.PCFShadowMap
    this.r.setScissorTest(true)
    // Checking every shader for errors makes the browser wait for each one.
    this.r.debug.checkShaderErrors = import.meta.env.DEV
  }

  add(v: View) {
    v.clock.waiting = !v.canvas.classList.contains('live')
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

  /** The world this view needs next: one on screen first, then the closest below or above. */
  private upcoming() {
    const all = [...this.views]
    const missing = (v: View) => !this.slots.has(v.id)
    const now = all.find((v) => v.visible && missing(v))
    if (now) return now
    const here = all.findIndex((v) => v.visible)
    return all
      .map((v, i) => ({ v, far: i >= here ? i - here : (here - i) * 1.5 }))
      .filter(({ v }) => v.near && missing(v))
      .sort((a, b) => a.far - b.far)[0]?.v
  }

  private mode = (v: View): Light => (v.scene.night ? 'night' : v.scene.dusk || v.dark() ? 'dusk' : 'day')

  private light(world: World, mode: Light) {
    if (!this.envs.has(mode)) {
      this.r.setScissorTest(false)
      this.envs.set(mode, environment(this.r, mode))
      this.r.setScissorTest(true)
    }
    world.setLight(mode, this.envs.get(mode)!)
  }

  /** Builds a world and compiles its shaders in the background, before it is needed. */
  private async build(v: View) {
    this.building = true
    try {
      await photos // the lighting pictures
      const world = new World(v.id, v.scene, getPaint(), this.q)
      const slot = { world, ready: false }
      this.slots.set(v.id, slot)
      this.trim()
      this.light(world, this.mode(v))
      world.shareShadow(this.shadow)
      world.update(0, 0, 1.4)
      await this.r.compileAsync(world.scene, world.camera)
      // One tiny drawing uploads the models and textures.
      this.r.setViewport(0, 0, 8, 8)
      this.r.setScissor(0, 0, 8, 8)
      this.r.render(world.scene, world.camera)
      this.shadow = world.shadowMap() ?? this.shadow
      slot.ready = true
    } finally {
      this.building = false
    }
  }

  /** Drops the worlds unused for longest, so memory stays flat. */
  private trim() {
    const inUse = new Set([...this.views].filter((v) => v.visible).map((v) => v.id))
    for (const [k, s] of this.slots) {
      if (this.slots.size <= KEEP) return
      if (inUse.has(k) || !s.ready) continue
      s.world.dispose()
      this.slots.delete(k)
    }
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    if (!this.pace.tick(now)) return
    this.n++
    if (!this.building) {
      const next = this.upcoming()
      if (next) void this.build(next)
    }
    const seen = [...this.views].filter((v) => v.visible && this.slots.get(v.id)?.ready).sort((a, b) => b.share - a.share)
    if (!seen.length) return
    // The main picture every time; anything else on screen takes turns.
    if (seen[0].small) {
      this.draw(seen[(this.n * 2) % seen.length], now)
      if (seen.length > 1) this.draw(seen[(this.n * 2 + 1) % seen.length], now)
    } else {
      this.draw(seen[0], now)
      if (seen.length > 1) this.draw(seen[1 + (this.n % (seen.length - 1))], now)
    }
    this.pace.measure(now)
  }

  draw(v: View, now: number) {
    const slot = this.slots.get(v.id)
    if (!slot?.ready) return
    // Most recently used last.
    this.slots.delete(v.id)
    this.slots.set(v.id, slot)
    const world = slot.world
    const k = Math.max(pixelRatio(v.w, v.h, this.q.phone) * this.pace.scale, this.q.phone ? 1.3 : sharpRatio(v.w, v.h, false))
    const w = Math.round(v.w * k)
    const h = Math.round(v.h * k)
    if (w < 8 || h < 8) return
    if (v.canvas.width !== w || v.canvas.height !== h) {
      v.canvas.width = w
      v.canvas.height = h
    }
    const buf = this.r.domElement
    if (buf.width < w || buf.height < h) this.r.setSize(Math.max(buf.width, w), Math.max(buf.height, h), false)
    const mode = this.mode(v)
    this.light(world, mode)
    world.setPaint(getPaint())
    world.update(v.clock.t(now), now / 1000, w / h)
    this.r.toneMappingExposure = EXPOSURE[mode]
    this.r.setViewport(0, 0, w, h)
    this.r.setScissor(0, 0, w, h)
    this.r.render(world.scene, world.camera)
    const g = v.canvas.getContext('2d')!
    g.drawImage(buf, 0, buf.height - h, w, h, 0, 0, w, h)
    v.canvas.classList.add('live')
    v.clock.waiting = false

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
    const veil = v.clock.veil()
    if (veil > 0) {
      g.globalAlpha = veil
      g.fillStyle = v.dark() ? '#070a10' : '#e9eef6'
      g.fillRect(0, 0, w, h)
      g.globalAlpha = 1
    }
  }
}

let engine: Engine | null = null
export const getEngine = () => (engine ??= new Engine())
