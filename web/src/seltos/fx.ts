// Glowing sensor effects drawn with small shaders: radar fans with rings
// travelling outwards, painted zones, lane strips, target brackets and labels.

import * as THREE from 'three'
import { once } from './carModel'
import { join } from './shell'

export const C = { sensor: '#37d4ff', amber: '#ffb020', red: '#ff3b4a', good: '#22e07a', violet: '#8b6bff' }

/** One clock for every effect; the render loop moves it. */
export const clock = { value: 0 }

/** A pie slice on the road (apex at 0,0, pointing to -z) with scan rings moving outwards. */
export function fan(radius: number, spreadDeg: number, color: string) {
  const a = (spreadDeg * Math.PI) / 180
  const g = new THREE.CircleGeometry(radius, 64, Math.PI / 2 - a / 2, a)
  g.rotateX(-Math.PI / 2)
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { c: { value: new THREE.Color(color) }, o: { value: 1 }, time: clock, R: { value: radius }, A: { value: a / 2 } },
    vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `
      varying vec3 p; uniform vec3 c; uniform float o,time,R,A;
      void main(){
        float r=length(p.xz)/R, th=abs(atan(p.x,-p.z));
        float fall=pow(1.-r,1.1);
        float k=fract(r*3.-time*.7); float ring=smoothstep(.0,.08,k)*(1.-smoothstep(.08,.45,k));
        float edge=smoothstep(A-.035,A-.004,th);
        float v=fall*.34+ring*.3*(1.-r*r)+edge*.55*(1.-r);
        gl_FragColor=vec4(c*(1.+ring*.6),v*o);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = 5
  return mesh
}
export const setFan = (m: THREE.Mesh, opacity: number, color?: string) => {
  const u = (m.material as THREE.ShaderMaterial).uniforms
  u.o.value = opacity
  if (color) u.c.value.set(color)
  m.visible = opacity > 0.01
}

export const glowMat = (color: string, opacity = 0.6) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })

/** Floating corner brackets around a tracked object of a given size. */
export function brackets(w: number, h: number, l: number, color: string) {
  const parts: THREE.BufferGeometry[] = []
  const t = 0.045
  const k = Math.min(0.55, w * 0.3)
  for (const x of [-1, 1])
    for (const y of [0, 1])
      for (const z of [-1, 1]) {
        const X = (x * w) / 2
        const Y = 0.06 + y * h
        const Z = (z * l) / 2
        const dy = y ? -1 : 1
        parts.push(new THREE.BoxGeometry(k, t, t).translate(X - (x * k) / 2, Y, Z), new THREE.BoxGeometry(t, k, t).translate(X, Y + (dy * k) / 2, Z), new THREE.BoxGeometry(t, t, k).translate(X, Y, Z - (z * k) / 2))
      }
  const m = new THREE.Mesh(join(parts), glowMat(color, 0.95))
  m.renderOrder = 6
  return m
}

/** Text on a floating pill that always faces the camera. */
export class Tag {
  sprite: THREE.Sprite
  private c = document.createElement('canvas')
  private tex: THREE.CanvasTexture
  private last = ''
  private height: number
  constructor(height: number) {
    this.height = height
    this.c.width = 512
    this.c.height = 128
    this.tex = new THREE.CanvasTexture(this.c)
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }))
    this.sprite.renderOrder = 10
    this.sprite.scale.set(height * 4, height, 1)
  }
  set(text: string, bg: string, fg = '#fff') {
    if (text + bg === this.last) return
    this.last = text + bg
    const g = this.c.getContext('2d')!
    g.clearRect(0, 0, 512, 128)
    g.font = '800 64px "Inter Variable", Inter, Arial, sans-serif'
    const w = Math.min(500, g.measureText(text).width + 64)
    g.fillStyle = bg
    g.beginPath()
    g.roundRect(256 - w / 2, 14, w, 100, 50)
    g.fill()
    g.fillStyle = fg
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 256, 68)
    this.tex.needsUpdate = true
    this.sprite.scale.set(this.height * 4, this.height, 1)
  }
}

/** Soft shadow right under a vehicle, where the wheels meet the road. */
export function contact(w: number, l: number) {
  const tex = once('contact', () => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    // Stacked rounded boxes approximate a blur (Safari has no canvas filter).
    for (let i = 0; i < 26; i++) {
      g.fillStyle = 'rgba(0,0,0,.055)'
      g.beginPath()
      g.roundRect(4 + i, 4 + i, 120 - i * 2, 120 - i * 2, 30)
      g.fill()
    }
    return new THREE.CanvasTexture(c)
  })
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85 }))
  m.position.y = 0.018
  m.renderOrder = 1
  return m
}
