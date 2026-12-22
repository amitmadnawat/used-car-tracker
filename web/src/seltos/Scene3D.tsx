// A feature scene as a live 3D picture. Its clock says which moment to show.
// Without WebGL it falls back to the flat drawing in Scenario.tsx.

import { useEffect, useRef } from 'react'
import type { SceneClock } from './clock'
import { getEngine, webgl, type View } from './engine'
import { Scenario } from './Scenario'
import type { Scene } from './scenes'

export function Scene3D({ id, scene, clock, small = false, onVisible }: { id: string; scene: Scene; clock: SceneClock; small?: boolean; onVisible?: (v: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const tell = useRef(onVisible)
  useEffect(() => {
    tell.current = onVisible
  })
  const ok = webgl()
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const page = canvas.closest('.seltos')
    const view: View = { canvas, id, scene, small, visible: false, share: 0, near: false, clock, w: 0, h: 0, dark: () => !!page?.classList.contains('dark') }
    // Drawn as soon as any part shows; the clock starts once a good part of it does.
    const io = new IntersectionObserver(
      ([e]) => {
        view.visible = e.isIntersecting
        view.share = e.intersectionRatio
        if (e.intersectionRatio > 0.35) {
          clock.play()
          tell.current?.(true)
        } else if (!e.isIntersecting) {
          clock.stop()
          tell.current?.(false)
        }
      },
      { threshold: [0, 0.2, 0.36, 0.5, 0.75, 1] },
    )
    io.observe(canvas)
    const ahead = new IntersectionObserver(([e]) => (view.near = e.isIntersecting), { rootMargin: '220% 0px' })
    // Watch the whole section: cards waiting off to the side should be ready too.
    ahead.observe(canvas.closest('section') ?? canvas)
    // Measured here once, so the drawing loop never has to ask for the layout.
    const size = new ResizeObserver(() => {
      view.w = canvas.clientWidth
      view.h = canvas.clientHeight
    })
    size.observe(canvas)
    const off = getEngine().add(view)
    return () => {
      io.disconnect()
      ahead.disconnect()
      size.disconnect()
      off()
    }
  }, [id, scene, small, clock])
  if (!ok) return <Scenario scene={scene} t={0.5} />
  return <canvas ref={ref} className="scene3d" role="img" aria-label="3D simulation of this feature" />
}
