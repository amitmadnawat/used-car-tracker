// "How it sees": the 3D car again, now with its sensor coverage drawn on the
// road. Scrolling flies the camera from a low side view up to a bird's-eye
// view while each sensor's field lights up in turn.

import { memo, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { buildSeltos } from './carModel'
import { quality, webgl } from './engine'
import { clock, contact, fan, glowMat, setFan } from './fx'
import { getPaint, usePaint, type Paint } from './paint'
import { PaintPicker } from './PaintPicker'
import { makeStage } from './stage'
import { useScrollFrame } from './scroll'

const STEPS = [
  { key: 'camera', title: 'Front camera', text: 'Behind the windscreen. Reads lane lines, recognises people, cyclists and vehicles, and watches for headlights at night.', color: '#37d4ff' },
  { key: 'radar', title: 'Front radar', text: 'Behind the grille. Measures distance and closing speed precisely, in the dark and through rain. The backbone of cruise control and emergency braking.', color: '#7c5cff' },
  { key: 'corners', title: 'Rear corner radars', text: 'Hidden in the rear bumper. They watch your blind spots, traffic crossing behind you and anything coming up as you open a door.', color: '#ffb020' },
  { key: 'surround', title: 'Four surround cameras', text: 'Grille, tailgate and both mirrors. Stitched into the 360° view and the live Blind View Monitor in the cluster.', color: '#22e0a0' },
  { key: 'sonar', title: 'Parking sensors', text: 'Ultrasonic sensors front and rear, plus two on each side on the (A) trims. They beep, and in reverse they can brake for you.', color: '#ff4d6d' },
] as const

type Key = (typeof STEPS)[number]['key']

/**
 * The glowing coverage shape of every sensor, ready to fade in set by set.
 * The car faces +x here; a fan points to -z until it is turned.
 */
function buildCoverage() {
  const all = new THREE.Group()
  const sets = {} as Record<Key, THREE.Mesh[]>
  const color = (k: Key) => STEPS.find((s) => s.key === k)!.color
  const [FRONT, LEFT, BACK, RIGHT] = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]
  const put = (key: Key, radius: number, spread: number, x: number, z: number, turn: number) => {
    const m = fan(radius, spread, color(key))
    m.position.set(x, 0.04 + all.children.length * 0.004, z)
    m.rotation.y = turn
    all.add(m)
    ;(sets[key] ??= []).push(m)
  }
  put('camera', 26, 52, 0.6, 0, FRONT)
  put('radar', 60, 18, 2.2, 0, FRONT)
  put('corners', 12, 110, -2.0, -0.8, BACK - 0.7)
  put('corners', 12, 110, -2.0, 0.8, BACK + 0.7)
  put('surround', 5.5, 165, 2.2, 0, FRONT)
  put('surround', 5.5, 165, -2.2, 0, BACK)
  put('surround', 5.5, 165, 0.7, -1, LEFT)
  put('surround', 5.5, 165, 0.7, 1, RIGHT)
  // Ultrasonic sensors: short arcs around the bumpers and sides.
  const spots: [number, number, number][] = [
    [2.25, 0, 0],
    [-2.25, 0, Math.PI],
    [1.6, 0.9, -Math.PI / 2],
    [1.6, -0.9, Math.PI / 2],
    [-1.6, 0.9, -Math.PI / 2],
    [-1.6, -0.9, Math.PI / 2],
  ]
  sets.sonar = spots.flatMap(([x, z, turn]) =>
    [1, 2, 3].map((i) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(i * 0.42, i * 0.42 + 0.12, 40, 1, -0.9, 1.8).rotateX(-Math.PI / 2), glowMat(color('sonar'), 0))
      m.position.set(x, 0.09, z)
      m.rotation.y = turn
      m.renderOrder = 6
      all.add(m)
      return m
    }),
  )
  const setLevel = (key: Key, v: number) => {
    for (const m of sets[key]) {
      if (key === 'sonar') (m.material as THREE.MeshBasicMaterial).opacity = v * 0.85
      else setFan(m, v)
    }
  }
  return { all, setLevel }
}

export const Sensors = memo(function Sensors({ dark }: { dark: boolean }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const progress = useRef(0)
  const [active, setActive] = useState(0)
  useScrollFrame(section, (p) => {
    progress.current = p
    setActive(Math.min(STEPS.length - 1, Math.floor(p * 5.4)))
  })
  const api = useRef<{ setTheme: (d: boolean) => void; setPaint: (p: Paint) => void } | null>(null)
  const paint = usePaint()

  useEffect(() => {
    if (!webgl()) return // very old browser: the page still works, without the 3D car
    const stage = makeStage(canvas.current!, { fov: 34, particles: false })
    const seltos = buildSeltos(getPaint(), { detail: quality().phone ? 0.55 : 0.8 })
    const shadow = contact(3.1, 5.9)
    shadow.rotation.y = Math.PI / 2
    const sensors = buildCoverage()
    stage.scene.add(seltos.car, shadow, sensors.all)
    const setTheme = (d: boolean) => {
      stage.setTheme(d)
      seltos.setLights({ head: d ? 0.9 : 0.35 })
    }
    api.current = { setTheme, setPaint: seltos.setPaint }
    setTheme(dark)
    let vw = 1
    let vh = 1
    const el = canvas.current!
    const watch = new ResizeObserver(() => {
      vw = el.clientWidth
      vh = el.clientHeight
    })
    watch.observe(el)
    stage.onFrame((time) => {
      const sp = progress.current
      clock.value = time
      const tall = vh > vw
      // Camera path: low three-quarter → high bird's-eye.
      const a = -0.9 + sp * 2.2
      const r = (16 - sp * 4) * (tall ? 1.35 : 1)
      const h = 2.5 + sp * (tall ? 25 : 19)
      stage.camera.position.set(Math.cos(a) * r, h, Math.sin(a) * r)
      stage.camera.lookAt(sp * 4, 0.4, 0)
      // Keep the car clear of the text: to the right of it on wide screens, above it on tall ones.
      stage.camera.setViewOffset(vw, vh, tall ? 0 : -vw * 0.17, tall ? vh * 0.03 : 0, vw, vh)
      // Each sensor set fades in over its fifth of the scroll and stays lit.
      STEPS.forEach((s, i) => {
        const v = Math.min(1, Math.max(0, (sp * 5.4 - i) * 2 + 0.25))
        const pulse = 0.85 + Math.sin(time * 3 + i) * 0.15
        sensors.setLevel(s.key, v * pulse)
      })
    })
    // Started after the opening section has settled, so the two don't compete.
    const wait = window.setTimeout(() => void stage.start(), 1200)
    return () => {
      window.clearTimeout(wait)
      watch.disconnect()
      stage.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => api.current?.setTheme(dark), [dark])
  useEffect(() => api.current?.setPaint(paint), [paint])

  return (
    <section ref={section} className="sensors" id="sensors">
      <div className="sensors-sticky">
        <canvas ref={canvas} className="sensors-canvas" aria-label="3D view of the Seltos with its sensor coverage" />
        <div className="sensors-copy">
          <span className="eyebrow">How it sees</span>
          <h2>Five kinds of eyes. One brain.</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.key} className={i === active ? 'on' : i < active ? 'done' : ''} style={{ ['--c' as string]: s.color }}>
                <b>{s.title}</b>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <PaintPicker className="sensors-paint" />
      </div>
    </section>
  )
})
