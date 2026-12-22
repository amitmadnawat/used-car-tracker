// Image-based lighting. Car paint only looks real when it has something to
// reflect, so each mood is a little set of glowing panels (soft boxes, sky,
// horizon) that three.js turns into a reflection map.

import * as THREE from 'three'

export type Mood = 'studioDark' | 'studioLight' | 'day' | 'dusk' | 'night'

/** Vertical gradient sky dome with an optional sun or moon glow. */
export function skyDome(top: string, mid: string, low: string, sun?: { dir: THREE.Vector3; color: string; power: number }) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      a: { value: new THREE.Color(top) },
      b: { value: new THREE.Color(mid) },
      c: { value: new THREE.Color(low) },
      sd: { value: (sun?.dir ?? new THREE.Vector3(0, 1, 0)).clone().normalize() },
      sc: { value: new THREE.Color(sun?.color ?? '#000').multiplyScalar(sun?.power ?? 0) },
    },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform vec3 a,b,c,sd,sc;
      void main(){
        vec3 n=normalize(d); float h=n.y;
        vec3 k=h>0.?mix(b,a,pow(clamp(h,0.,1.),.55)):mix(b,c,clamp(-h*6.,0.,1.));
        float s=max(dot(n,sd),0.); k+=sc*(pow(s,350.)*6.+pow(s,24.)*.5+pow(s,5.)*.16);
        gl_FragColor=vec4(k,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  return new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m)
}

export const SKY: Record<'day' | 'dusk' | 'night', () => THREE.Mesh> = {
  day: () => skyDome('#4f93d6', '#cfe3f2', '#8d9296', { dir: new THREE.Vector3(-0.6, 0.75, -0.4), color: '#fff1d6', power: 1.6 }),
  dusk: () => skyDome('#142350', '#7c86b0', '#20232e', { dir: new THREE.Vector3(-0.5, 0.03, -0.85), color: '#ffb088', power: 0.75 }),
  night: () => skyDome('#060a18', '#1a2744', '#06080e', { dir: new THREE.Vector3(0.4, 0.5, -0.7), color: '#9db4ff', power: 0.12 }),
}

/** Bakes the reflection map for a mood. Each WebGL renderer needs its own. */
export function environment(renderer: THREE.WebGLRenderer, mood: Mood) {
  const s = new THREE.Scene()
  const panel = (w: number, h: number, x: number, y: number, z: number, color: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0.5, 0)
    s.add(m)
  }
  if (mood === 'studioDark' || mood === 'studioLight') {
    const dark = mood === 'studioDark'
    s.background = new THREE.Color(dark ? 0x07090d : 0x7d868f)
    // Long overhead soft boxes give the flowing highlights seen in car adverts.
    panel(14, 2.2, 0, 8, 2.5, 0xffffff, dark ? 6 : 4)
    panel(14, 1.2, 0, 8, -3.5, 0xffffff, dark ? 4 : 3)
    panel(9, 1.5, 2, 3, 10, 0xeaf4ff, dark ? 4 : 2.2)
    panel(9, 1.5, -2, 3, -10, 0xeaf4ff, dark ? 4 : 2.2)
    panel(1.6, 6, 11, 3, 4, 0xffffff, dark ? 5 : 2.4)
    panel(1.6, 6, 11, 3, -5, dark ? 0x7fd6ff : 0xffffff, dark ? 4 : 3)
    panel(6, 2, -11, 3, 0, dark ? 0xb59bff : 0xffffff, dark ? 3 : 4)
    panel(40, 40, 0, -4, 0, dark ? 0x10131a : 0x9aa2ab, 0.8)
  } else {
    const sky = SKY[mood]()
    sky.scale.setScalar(50)
    s.add(sky)
    panel(80, 80, 0, -3, 0, mood === 'day' ? 0x6b6e72 : mood === 'dusk' ? 0x1e2029 : 0x07080b, 1)
    if (mood !== 'day') {
      // Street lamps and shop fronts sliding over the paint.
      for (let i = -3; i <= 3; i++) panel(0.8, 0.8, 9, 6, i * 6, 0xffdcb4, mood === 'dusk' ? 9 : 7)
      for (let i = -3; i <= 3; i++) panel(2.4, 1, -14, 2, i * 7 + 2, i % 2 ? 0x9fd4ff : 0xffd0a0, mood === 'dusk' ? 3 : 1.4)
    } else {
      panel(3, 40, 13, 3, 0, 0x8d8a80, 0.8)
      panel(3, 40, -13, 3, 0, 0x7f8a78, 0.8)
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer)
  const t = pmrem.fromScene(s, mood.startsWith('studio') ? 0.02 : 0.01, 0.1, 200).texture
  pmrem.dispose()
  return t
}
