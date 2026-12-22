// Shared three.js setup for the big 3D sections: renderer, studio lighting, a
// polished floor that mirrors the car, a neon grid, floating particles and a
// render loop that only runs while the canvas is on screen.

import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { EXPOSURE, TONE, environment, photos, type Mood } from './light'
import { Pace, pixelRatio } from './pace'

export interface Stage {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  floor: THREE.Group
  setTheme: (dark: boolean) => void
  /** Called every frame with elapsed seconds, before drawing. */
  onFrame: (fn: (time: number, dt: number) => void) => void
  /** Starts drawing, once the shaders are compiled in the background. */
  start: () => Promise<void>
  /** Only shown in the floor's mirror, where a simpler model is enough. */
  mirrorOnly: (o: THREE.Object3D) => void
  dispose: () => void
}

/** Objects on this layer appear in the floor's mirror but not in the picture itself. */
const MIRROR_LAYER = 3

export function makeStage(canvas: HTMLCanvasElement, opts: { fov?: number; particles?: boolean; mirror?: boolean } = {}): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = TONE
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const phone = window.matchMedia('(pointer: coarse)').matches
  const pace = new Pace(0.5)
  const scene = new THREE.Scene()
  // One reflection map per theme, baked the first time it is needed.
  const envs = new Map<Mood, THREE.Texture>()
  const applyEnv = (mood: Mood) => {
    if (!envs.has(mood)) envs.set(mood, environment(renderer, mood, phone ? 256 : 512))
    scene.environment = envs.get(mood)!
  }

  const camera = new THREE.PerspectiveCamera(opts.fov ?? 30, 1, 0.1, 400)
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x202028, 0.35))
  const key = new THREE.DirectionalLight(0xffffff, 0.8)
  key.position.set(5, 8, 4)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xa9e4ff, 0.35)
  rim.position.set(-6, 3, -5)
  scene.add(rim)

  // Neon floor: a grid plus glowing rings that pulse outwards like a radar wave.
  const floor = new THREE.Group()
  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { color: { value: new THREE.Color(0x37d4ff) }, opacity: { value: 0.2 } },
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    // One-metre squares with even, smooth lines that fade out towards the horizon.
    fragmentShader: /* glsl */ `
      varying vec2 p; uniform vec3 color; uniform float opacity;
      void main(){
        vec2 w=fwidth(p); vec2 d=abs(fract(p-.5)-.5);
        vec2 l=(1.-smoothstep(w*.4,w*1.4,d))*(1.-smoothstep(.25,.7,w));
        gl_FragColor=vec4(color,max(l.x,l.y)*opacity*(1.-smoothstep(8.,30.,length(p))));
        #include <colorspace_fragment>
      }`,
  })
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), gridMat)
  grid.rotation.x = -Math.PI / 2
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

  // The car mirrored in the floor, softer and fainter further from the wheels.
  if (opts.mirror) {
    const mirror = new Reflector(new THREE.CircleGeometry(7, 64), {
      textureWidth: 1024,
      textureHeight: 1024,
      shader: {
        name: 'FloorMirror',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP; void main(){ vP=position.xy; vUv=textureMatrix*vec4(position,1.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `
          uniform sampler2D tDiffuse; varying vec4 vUv; varying vec2 vP;
          void main(){
            vec2 uv=vUv.xy/vUv.w; vec4 sum=vec4(0.);
            float out_=max(0.,max(abs(vP.x)-2.2,(abs(vP.y)-.9)));
            // Smaller copies of the picture (mipmaps) give a smooth blur that grows with distance.
            float lod=1.+min(out_*2.2,3.5); float px=exp2(lod)/1024.*.7;
            for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) sum+=textureLod(tDiffuse,uv+vec2(float(i),float(j))*px,lod);
            sum/=9.;
            gl_FragColor=vec4(sum.rgb/max(sum.a,.001),sum.a*.42*(1.-smoothstep(.2,2.6,out_)));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      },
    })
    const picture = mirror.getRenderTarget().texture
    picture.generateMipmaps = true
    picture.minFilter = THREE.LinearMipmapLinearFilter
    const mm = mirror.material as THREE.ShaderMaterial
    mm.transparent = true
    mm.depthWrite = false
    mirror.rotation.x = -Math.PI / 2
    mirror.position.y = 0.002
    mirror.renderOrder = -1
    mirror.getReflectionCamera(camera).layers.set(MIRROR_LAYER)
    scene.traverse((o) => o instanceof THREE.Light && o.layers.enable(MIRROR_LAYER))
    scene.add(mirror)
  }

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

  let mood: Mood = 'studioDark'
  let running = false
  const setTheme = (dark: boolean) => {
    const c = dark ? 0x37d4ff : 0x2563eb
    gridMat.uniforms.color.value.set(c)
    gridMat.uniforms.opacity.value = dark ? 0.15 : 0.18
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
    mood = dark ? 'studioDark' : 'studioLight'
    if (running) applyEnv(mood)
    renderer.toneMappingExposure = EXPOSURE[mood]
  }

  const frameFns: ((time: number, dt: number) => void)[] = []
  let visible = true
  let gone = false
  let raf = 0
  let last = 0
  const start = performance.now()
  // The canvas size is noted when it changes, so drawing never asks for the layout.
  let w = canvas.clientWidth
  let h = canvas.clientHeight
  const watch = new ResizeObserver(() => {
    w = canvas.clientWidth
    h = canvas.clientHeight
  })
  watch.observe(canvas)
  const resize = () => {
    if (!w || !h) return
    const k = pixelRatio(w, h, phone) * pace.scale
    if (Math.abs(renderer.getPixelRatio() - k) > 0.01 || canvas.width !== Math.floor(w * k) || canvas.height !== Math.floor(h * k)) {
      renderer.setPixelRatio(k)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }
  const step = (now: number) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016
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
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    if (!visible || !pace.tick(now)) return
    step(now)
    pace.measure(now)
  }
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(canvas)

  const begin = async () => {
    await photos
    if (gone) return
    running = true
    applyEnv(mood)
    await renderer.compileAsync(scene, camera)
    if (gone) return
    step(performance.now())
    canvas.classList.add('live')
    raf = requestAnimationFrame(loop)
  }

  return {
    scene,
    camera,
    renderer,
    floor,
    setTheme,
    onFrame: (fn) => frameFns.push(fn),
    start: begin,
    mirrorOnly: (o) => o.traverse((x) => x.layers.set(MIRROR_LAYER)),
    dispose: () => {
      gone = true
      watch.disconnect()
      cancelAnimationFrame(raf)
      io.disconnect()
      envs.forEach((t) => t.dispose())
      renderer.dispose()
    },
  }
}
