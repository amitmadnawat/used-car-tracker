// The opening section: a 3D Seltos turning on a neon stage, with every ADAS
// feature labelled by a line to the sensor that powers it. Click a label to
// jump to that feature's section. Drag the car to spin it yourself.

import { memo, useCallback, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { ANCHORS, buildSeltos } from './carModel'
import { quality, webgl } from './engine'
import { CATEGORIES, numbered, type AnchorId } from './features'
import { contact } from './fx'
import { getPaint, usePaint, type Paint } from './paint'
import { PaintPicker } from './PaintPicker'
import { makeStage } from './stage'
import { reducedMotion, scrollToId, useScrollFrame } from './scroll'

const LEFT = numbered.filter((f) => f.category === 'daily')
const RIGHT = numbered.filter((f) => f.category !== 'daily')

export const Hero = memo(function Hero({ dark }: { dark: boolean }) {
  const section = useRef<HTMLElement>(null)
  const stageEl = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const progress = useRef(0)
  const paint = usePaint()
  const api = useRef<{ setPaint: (p: Paint) => void; setTheme: (d: boolean) => void } | null>(null)
  const hover = useRef<string | null>(null)
  const setHover = useCallback((id: string | null) => {
    hover.current = id
  }, [])

  // The words, labels and numbers slide and fade as you scroll.
  useScrollFrame(section, (p) => {
    progress.current = p
    const box = stageEl.current
    if (!box) return
    const intro = Math.min(1, p / 0.35)
    const outro = Math.max(0, (p - 0.45) / 0.4)
    const set = (cls: string, opacity: number, transform?: string) =>
      box.querySelectorAll<HTMLElement>(cls).forEach((el) => {
        el.style.opacity = String(Math.max(0, Math.min(1, opacity)))
        if (transform !== undefined) el.style.transform = transform
        el.style.visibility = opacity <= 0 ? 'hidden' : ''
      })
    set('.hero-word', 1, `translate3d(${-p * 18}%, ${p * 30}vh, 0) scale(${1 + p * 0.4})`)
    set('.hero-copy', 1 - intro * 1.4, `translate3d(0, ${-intro * 60}px, 0)`)
    set('.hero-lines', 1 - outro * 1.6)
    set('.hero-col', 1 - outro * 1.6)
    set('.hero-stats', outro, `translate3d(0, ${(1 - Math.min(1, outro)) * 60}px, 0)`)
    set('.scroll-hint', 1 - intro * 2)
  })

  useEffect(() => {
    if (!webgl()) return // very old browser: the page still works, without the 3D car
    const stage = makeStage(canvas.current!, { fov: 28, mirror: true })
    const seltos = buildSeltos(getPaint(), { detail: quality().phone ? 0.9 : 1.6, selfShadow: true })
    const { car, setPaint: paintCar } = seltos
    const shadow = contact(3.1, 5.9)
    shadow.rotation.y = Math.PI / 2
    const holder = new THREE.Group()
    holder.add(car)
    holder.add(shadow)
    stage.scene.add(holder)
    // A lighter copy of the car is what the floor mirrors.
    const twin = buildSeltos(getPaint(), { detail: 0.35 })
    stage.mirrorOnly(twin.car)
    holder.add(twin.car)
    const setTheme = (d: boolean) => {
      stage.setTheme(d)
      for (const c of [seltos, twin]) c.setLights({ head: d ? 0.9 : 0.35 })
    }
    const setPaint = (p: Paint) => {
      paintCar(p)
      twin.setPaint(p)
    }
    api.current = { setPaint, setTheme }
    setTheme(dark)

    // Where each label's line starts. Noted once and after a resize, not on every frame.
    let W = 1
    let H = 1
    const starts = new Map<string, { x: number; y: number; left: boolean } | null>()
    const note = () => {
      const box = stageEl.current
      if (!box) return
      const b = box.getBoundingClientRect()
      W = b.width
      H = b.height
      for (const f of numbered) {
        const el = box.querySelector<HTMLElement>(`[data-label="${f.id}"]`)
        const left = f.category === 'daily'
        const q = el && el.offsetParent !== null ? el.getBoundingClientRect() : null
        starts.set(f.id, q ? { x: (left ? q.right : q.left) - b.left, y: q.top + q.height / 2 - b.top, left } : null)
      }
    }
    note()
    const watch = new ResizeObserver(note)
    watch.observe(stageEl.current!)
    void document.fonts?.ready.then(note)
    const paths = [...svg.current!.querySelectorAll<SVGPathElement>('path[data-f]')].map((path) => ({ path, f: numbered.find((x) => x.id === path.dataset.f)! }))
    const dots = [...svg.current!.querySelectorAll<SVGGElement>('g[data-a]')]
    const to = new THREE.Vector3()

    // Drag to spin, with a little inertia.
    let yaw = 0.9 // start with a three-quarter side view
    let spin = 0
    let dragging = false
    let lastX = 0
    const el = canvas.current!
    const down = (e: PointerEvent) => {
      dragging = true
      lastX = e.clientX
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!dragging) return
      spin = (e.clientX - lastX) * 0.006
      yaw += spin
      lastX = e.clientX
    }
    const up = () => (dragging = false)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)

    const still = reducedMotion()
    const tmp = new THREE.Vector3()
    const nrm = new THREE.Vector3()
    const camPos = new THREE.Vector3()
    stage.onFrame((_, dt) => {
      const sp = progress.current
      if (!dragging) {
        spin *= 0.94
        yaw += spin + (still ? 0 : dt * 0.16)
      }
      holder.rotation.y = yaw + sp * Math.PI * 0.9
      // Camera glides closer and lower as you scroll.
      const vw = W
      const vh = H
      const flat = vh <= 520 && vw > vh // a phone held sideways
      const narrow = vw < 900 && !flat
      // Tall phone screens see less width, so pull the camera back until the car fits.
      const fit = flat ? 0.98 : Math.max(1, 0.95 / stage.camera.aspect)
      const r = ((flat || narrow ? 13.2 : 11.5) - sp * (flat || narrow ? 2.2 : 1.2)) * fit
      const h = (3.4 - sp * 1.8) * (narrow ? 1.6 : 1)
      stage.camera.position.set(r * 0.92, h, r * 0.4)
      // Looking above the car's middle places it lower on screen, under the headline.
      stage.camera.lookAt(0, (flat ? 0.75 : narrow ? 0.9 : 1.5) - sp * (flat ? 0.1 : 0.5), 0)
      // Sideways phones show the text on the left, so the car moves to the right.
      if (flat) stage.camera.setViewOffset(vw, vh, -vw * 0.2, 0, vw, vh)
      else if (stage.camera.view?.enabled) stage.camera.clearViewOffset()
      stage.camera.updateMatrixWorld()
      holder.updateMatrixWorld()
      camPos.copy(stage.camera.position)

      // Project every sensor anchor and redraw the label lines.
      if (sp > 0.85) return // the lines have faded out by now
      const pts = {} as Record<AnchorId, { x: number; y: number; vis: number }>
      for (const id of Object.keys(ANCHORS) as AnchorId[]) {
        const a = ANCHORS[id]
        tmp.copy(a.pos).applyMatrix4(holder.matrixWorld)
        nrm.copy(a.normal).applyQuaternion(holder.quaternion).normalize()
        const facing = nrm.dot(to.copy(camPos).sub(tmp).normalize())
        const v = tmp.project(stage.camera)
        pts[id] = { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, vis: facing > -0.05 ? 1 : 0.18 }
      }
      for (const { path, f } of paths) {
        const at = starts.get(f.id)
        const a = pts[f.anchor]
        if (!at) {
          path.setAttribute('d', '')
          continue
        }
        const hot = hover.current === f.id
        path.setAttribute('d', `M${at.x.toFixed(1)} ${at.y.toFixed(1)} H${(at.x + (at.left ? 26 : -26)).toFixed(1)} L${a.x.toFixed(1)} ${a.y.toFixed(1)}`)
        path.style.opacity = String(hover.current ? (hot ? 1 : 0.08) : a.vis * 0.75)
        path.classList.toggle('hot', hot)
      }
      for (const g of dots) {
        const a = pts[g.dataset.a as AnchorId]
        g.setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)})`)
        g.style.opacity = String(a.vis)
      }
    })
    void stage.start()
    return () => {
      watch.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      stage.dispose()
    }
    // The 3D scene is built once; paint and theme changes go through api.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => api.current?.setPaint(paint), [paint])
  useEffect(() => api.current?.setTheme(dark), [dark])

  const anchorsUsed = [...new Set(numbered.map((f) => f.anchor))]

  return (
    <section ref={section} className="hero" id="top">
      <div className="hero-sticky" ref={stageEl}>
        <div className="hero-aurora" aria-hidden="true" />
        <div className="hero-word" aria-hidden="true">
          SELTOS
        </div>
        <canvas ref={canvas} className="hero-canvas" aria-label="3D model of the Kia Seltos. Drag to rotate." />

        <svg ref={svg} className="hero-lines">
          {numbered.map((f) => (
            <path key={f.id} data-f={f.id} className={`ln ${f.category}`} />
          ))}
          {anchorsUsed.map((a) => (
            <g key={a} data-a={a} className="anchor">
              <circle r="11" className="anchor-pulse" />
              <circle r="4.5" className="anchor-dot" />
            </g>
          ))}
        </svg>

        <div className="hero-copy">
          <span className="eyebrow">2026 Kia Seltos · HTX(A) · IVT &amp; Turbo DCT</span>
          <h1>
            21 ways it <em>watches</em> your back.
          </h1>
          <p>Level 2 ADAS, a 360° camera and a cockpit of screens, explained for Bangalore traffic. Pick a feature to dive in, or drag the car to spin it.</p>
        </div>

        <div className="hero-col left">
          <h3>
            <i className="dot daily" /> {CATEGORIES.daily.title}
          </h3>
          {LEFT.map((f) => (
            <Label key={f.id} f={f} setHover={setHover} />
          ))}
        </div>
        <div className="hero-col right">
          <h3>
            <i className="dot sometimes" /> {CATEGORIES.sometimes.title}
          </h3>
          {RIGHT.filter((f) => f.category === 'sometimes').map((f) => (
            <Label key={f.id} f={f} setHover={setHover} />
          ))}
          <h3>
            <i className="dot rarely" /> {CATEGORIES.rarely.title}
          </h3>
          {RIGHT.filter((f) => f.category === 'rarely').map((f) => (
            <Label key={f.id} f={f} setHover={setHover} />
          ))}
        </div>

        <div className="hero-stats">
          <div>
            <b>21</b>
            <span>ADAS features</span>
          </div>
          <div>
            <b>360°</b>
            <span>surround view</span>
          </div>
          <div>
            <b>12.3″</b>
            <span>digital cluster</span>
          </div>
          <div>
            <b>L2</b>
            <span>autonomy level</span>
          </div>
        </div>

        <PaintPicker className="hero-paint" />

        <div className="hero-chips">
          {numbered.map((f) => (
            <button key={f.id} className={f.category} onClick={() => scrollToId(`f-${f.id}`)}>
              <b>{String(f.n).padStart(2, '0')}</b> {f.code}
            </button>
          ))}
        </div>
        <div className="scroll-hint">
          <span />
          Scroll
        </div>
      </div>
    </section>
  )
})

function Label({ f, setHover }: { f: (typeof numbered)[number]; setHover: (id: string | null) => void }) {
  return (
    <button
      className={`hero-label ${f.category}`}
      data-label={f.id}
      onMouseEnter={() => setHover(f.id)}
      onMouseLeave={() => setHover(null)}
      onFocus={() => setHover(f.id)}
      onBlur={() => setHover(null)}
      onClick={() => scrollToId(`f-${f.id}`)}
    >
      <b>{String(f.n).padStart(2, '0')}</b>
      <span>{f.name.replace('Forward Collision-Avoidance Assist: ', 'Collision Avoidance: ')}</span>
    </button>
  )
}
