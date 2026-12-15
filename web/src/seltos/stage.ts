// Shared three.js setup for the 3D sections: renderer, lighting, a studio
// reflection map, a neon floor grid, floating particles and a render loop
// that only runs while the canvas is on screen.

import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface Stage {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  floor: THREE.Group
  setTheme: (dark: boolean) => void
  /** Called every frame with elapsed seconds, before drawing. */
  onFrame: (fn: (time: number, dt: number) => void) => void
  dispose: () => void
}

export function makeStage(canvas: HTMLCanvasElement, opts: { fov?: number; particles?: boolean } = {}): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

  const camera = new THREE.PerspectiveCamera(opts.fov ?? 30, 1, 0.1, 400)
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x202028, 0.6))
  const key = new THREE.DirectionalLight(0xffffff, 1.6)
  key.position.set(5, 8, 4)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x6fd8ff, 1.2)
  rim.position.set(-6, 3, -5)
  scene.add(rim)

  // Neon floor: a grid plus glowing rings that pulse outwards like a radar wave.
  const floor = new THREE.Group()
  const grid = new THREE.GridHelper(60, 60, 0x37d4ff, 0x37d4ff)
  const gridMat = grid.material as THREE.LineBasicMaterial
  gridMat.transparent = true
  gridMat.opacity = 0.12
  gridMat.depthWrite = false
  floor.add(grid)
  const rings: THREE.Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.04, 96),
      new THREE.MeshBasicMaterial({ color: 0x37d4ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.01
    floor.add(ring)
    rings.push(ring)
  }
  scene.add(floor)

  // Dust-like particles drifting through the light.
  let dust: THREE.Points | null = null
  if (opts.particles !== false) {
    const n = 500
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30
      pos[i * 3 + 1] = Math.random() * 8
      pos[i * 3 + 2] = (Math.random() - 0.5) * 30
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fe8ff, size: 0.035, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }))
    scene.add(dust)
  }

  const setTheme = (dark: boolean) => {
    const c = dark ? 0x37d4ff : 0x2563eb
    gridMat.color.set(c)
    gridMat.opacity = dark ? 0.13 : 0.16
    rings.forEach((r) => (r.material as THREE.MeshBasicMaterial).color.set(c))
    if (dust) {
      const m = dust.material as THREE.PointsMaterial
      m.color.set(dark ? 0x9fe8ff : 0x3b82f6)
      m.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending
      m.opacity = dark ? 0.7 : 0.35
      m.needsUpdate = true
    }
    rings.forEach((r) => {
      const m = r.material as THREE.MeshBasicMaterial
      m.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending
      m.needsUpdate = true
    })
    renderer.toneMappingExposure = dark ? 1.05 : 1.15
  }

  const frameFns: ((time: number, dt: number) => void)[] = []
  let visible = true
  let raf = 0
  let last = performance.now()
  const start = last
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    if (!visible) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const time = (now - start) / 1000
    resize()
    rings.forEach((r, i) => {
      const k = (time * 0.35 + i / 3) % 1
      r.scale.setScalar(2.5 + k * 9)
      ;(r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.35
    })
    if (dust) {
      dust.rotation.y = time * 0.02
      dust.position.y = Math.sin(time * 0.3) * 0.2
    }
    frameFns.forEach((fn) => fn(time, dt))
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { rootMargin: '100px' })
  io.observe(canvas)

  return {
    scene,
    camera,
    renderer,
    floor,
    setTheme,
    onFrame: (fn) => frameFns.push(fn),
    dispose: () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      renderer.dispose()
      pmrem.dispose()
    },
  }
}
