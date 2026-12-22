// A feature scene as a live 3D picture. The parent supplies the time (from the
// scroll position or a looping clock). Without WebGL it falls back to the
// flat drawing in Scenario.tsx.

import { useEffect, useRef, type RefObject } from 'react'
import { getEngine, webgl, type View } from './engine'
import { Scenario } from './Scenario'
import type { Scene } from './scenes'

export function Scene3D({ id, scene, time, small = false }: { id: string; scene: Scene; time: RefObject<number>; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ok = webgl()
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const page = canvas.closest('.seltos')
    const view: View = { canvas, id, scene, small, visible: false, near: false, t: () => time.current, dark: () => !!page?.classList.contains('dark') }
    const io = new IntersectionObserver(([e]) => (view.visible = e.isIntersecting))
    io.observe(canvas)
    const ahead = new IntersectionObserver(([e]) => (view.near = e.isIntersecting), { rootMargin: '80% 0px' })
    // Watch the whole section: cards waiting off to the side should be ready too.
    ahead.observe(canvas.closest('section') ?? canvas)
    const off = getEngine().add(view)
    return () => {
      io.disconnect()
      ahead.disconnect()
      off()
    }
  }, [id, scene, small, time])
  if (!ok) return <Scenario scene={scene} t={0.5} />
  return <canvas ref={ref} className="scene3d" role="img" aria-label="3D simulation of this feature" />
}
