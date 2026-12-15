// "How it sees": the 3D car again, now with its sensor coverage drawn on the
// road. Scrolling flies the camera from a low side view up to a bird's-eye
// view while each sensor's field lights up in turn.

import { useEffect, useRef } from 'react'
import { buildSensors, buildSeltos, contactShadow } from './carModel'
import { makeStage } from './stage'
import { useProgress, useProgressRef } from './scroll'

const STEPS = [
  { key: 'camera', title: 'Front camera', text: 'Behind the windscreen. Reads lane lines, recognises people, cyclists and vehicles, and watches for headlights at night.', color: '#37d4ff' },
  { key: 'radar', title: 'Front radar', text: 'Behind the grille. Measures distance and closing speed precisely, in the dark and through rain. The backbone of cruise control and emergency braking.', color: '#7c5cff' },
  { key: 'corners', title: 'Rear corner radars', text: 'Hidden in the rear bumper. They watch your blind spots, traffic crossing behind you and anything coming up as you open a door.', color: '#ffb020' },
  { key: 'surround', title: 'Four surround cameras', text: 'Grille, tailgate and both mirrors. Stitched into the 360° view and the live Blind View Monitor in the cluster.', color: '#22e0a0' },
  { key: 'sonar', title: 'Parking sensors', text: 'Ultrasonic sensors front and rear, plus two on each side on the (A) trims. They beep, and in reverse they can brake for you.', color: '#ff4d6d' },
] as const

export function Sensors({ dark }: { dark: boolean }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pref = useProgressRef(section)
  const p = useProgress(section, 0.01)
  const themeRef = useRef<(d: boolean) => void>(() => {})

  useEffect(() => {
    const stage = makeStage(canvas.current!, { fov: 34, particles: false })
    const { car } = buildSeltos('#d8dce2')
    stage.scene.add(car)
    stage.scene.add(contactShadow())
    const sensors = buildSensors()
    stage.scene.add(sensors.all)
    themeRef.current = stage.setTheme
    stage.setTheme(dark)
    stage.onFrame((time) => {
      const sp = pref.current
      // Camera path: low three-quarter → high bird's-eye.
      const a = -0.9 + sp * 2.2
      const r = 16 - sp * 4
      const h = 2.5 + sp * 19
      stage.camera.position.set(Math.cos(a) * r, h, Math.sin(a) * r)
      stage.camera.lookAt(sp * 4, 0.4, 0)
      // Each sensor set fades in over its fifth of the scroll and stays lit.
      STEPS.forEach((s, i) => {
        const v = Math.min(1, Math.max(0, (sp * 5.6 - i) * 1.6))
        const pulse = 0.85 + Math.sin(time * 3 + i) * 0.15
        sensors.setLevel(s.key, v * pulse, s.key === 'sonar' ? 0.8 : s.key === 'corners' ? 0.22 : 0.34)
      })
    })
    return () => stage.dispose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => themeRef.current(dark), [dark])

  const active = Math.min(STEPS.length - 1, Math.floor(p * 5.6))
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
      </div>
    </section>
  )
}

