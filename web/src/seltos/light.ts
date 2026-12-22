// Image-based lighting. Car paint only looks real when it has something to
// reflect, so each mood combines a photograph of a real place with a few glowing
// panels (soft boxes, street lamps), which three.js turns into a reflection map.

import * as THREE from 'three'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
import city from './photos/city.exr?url'
import nightSky from './photos/night.exr?url'
import sunset from './photos/sunset.exr?url'
import warehouse from './photos/warehouse.exr?url'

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

/**
 * Photographs of real places, taken in every direction with their true
 * brightness. The car reflects them, which is what makes the paint look real.
 * Source: Poly Haven through @pmndrs/assets (CC0, free to use).
 */
const FILES = { city, warehouse, sunset, night: nightSky }
const photo = {} as Record<keyof typeof FILES, THREE.DataTexture>

/** Resolves once the photographs are loaded. Started when the page opens. */
export const photos = Promise.all(
  (Object.keys(FILES) as (keyof typeof FILES)[]).map(async (k) => {
    const t = await new EXRLoader().loadAsync(FILES[k])
    t.mapping = THREE.EquirectangularReflectionMapping
    t.wrapS = THREE.RepeatWrapping
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.generateMipmaps = false
    photo[k] = t
  }),
).catch(() => undefined) // without them the painted lights below still work

interface Around {
  from: keyof typeof FILES
  /** Brightness, colour strength (0 = grey), tint, and turn around the vertical axis. */
  gain: number
  colour: number
  tint?: string
  turn?: number
  /** Brightest value kept; tames a bare bulb or the sun. */
  max?: number
}
const PLACE: Record<Mood, Around> = {
  studioDark: { from: 'warehouse', gain: 0.55, colour: 0.2, tint: '#e6eeff', turn: 0.15, max: 9 },
  studioLight: { from: 'city', gain: 0.8, colour: 0.35, turn: 0.1, max: 6 },
  day: { from: 'city', gain: 0.95, colour: 0.7, tint: '#eef5ff', turn: 0.25, max: 8 },
  dusk: { from: 'sunset', gain: 0.5, colour: 0.8, tint: '#dbe0ff', turn: 0.35, max: 8 },
  night: { from: 'night', gain: 0.7, colour: 0.6, tint: '#b9c8ff', max: 4 },
}

function surroundings(a: Around) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { map: { value: photo[a.from] }, tint: { value: new THREE.Color(a.tint ?? '#ffffff').multiplyScalar(a.gain) }, colour: { value: a.colour }, turn: { value: a.turn ?? 0 }, top: { value: a.max ?? 10 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform sampler2D map; uniform vec3 tint; uniform float colour,turn,top;
      void main(){
        vec3 n=normalize(d);
        vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5+turn,asin(clamp(n.y,-1.,1.))*.31830989+.5);
        vec3 c=min(textureLod(map,uv,0.).rgb,vec3(top));
        c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,colour);
        gl_FragColor=vec4(c*tint,1.);
      }`,
  })
  const s = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 48), m)
  s.renderOrder = -5
  return s
}

/** One look for every picture: true colours, with bright lamps rolling off softly. */
export const TONE = THREE.NeutralToneMapping
export const EXPOSURE: Record<Mood, number> = { studioDark: 1.25, studioLight: 1, day: 0.9, dusk: 1.05, night: 1.1 }

/** Bakes the reflection map for a mood. Each WebGL renderer needs its own. */
export function environment(renderer: THREE.WebGLRenderer, mood: Mood, size = 256) {
  const s = new THREE.Scene()
  const panel = (w: number, h: number, x: number, y: number, z: number, color: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0.5, 0)
    s.add(m)
  }
  const place = PLACE[mood]
  if (photo[place.from]) s.add(surroundings(place))
  if (mood === 'studioDark') {
    // Long soft boxes: the flowing highlights seen in car adverts.
    panel(15, 1.5, 0, 8, 3, 0xffffff, 5)
    panel(15, 0.7, 0, 8, -3.6, 0xffffff, 4)
    // Tall soft walls either side light the doors, with a dark line where they meet the floor.
    panel(13, 3.2, 1, 3.8, 11, 0xeaf4ff, 1.7)
    panel(13, 3.2, -1, 3.8, -11, 0xeaf4ff, 1.7)
    panel(0.7, 5, 11, 3, 4.5, 0xffffff, 6)
    panel(0.7, 5, 11, 3, -5, 0xc4ecff, 3)
    panel(6, 1.2, -11, 3, 0, 0xcdbdff, 3)
    panel(60, 60, 0, -4, 0, 0x0b0d12, 1)
  } else if (mood === 'studioLight') {
    panel(15, 1.6, 0, 9, 3, 0xffffff, 6)
    panel(15, 0.8, 0, 9, -3.6, 0xffffff, 5)
    panel(60, 60, 0, -4, 0, 0x8d949c, 0.9)
  } else {
    panel(80, 80, 0, -3, 0, mood === 'day' ? 0x5e6165 : mood === 'dusk' ? 0x1e2029 : 0x07080b, 1)
    // Street lamps and shop fronts sliding over the paint.
    if (mood !== 'day') {
      for (let i = -3; i <= 3; i++) panel(0.8, 0.5, 9, 6, i * 6, 0xffdcb4, mood === 'dusk' ? 10 : 8)
      for (let i = -3; i <= 3; i++) panel(2.4, 1, -14, 2, i * 7 + 2, i % 2 ? 0x9fd4ff : 0xffd0a0, mood === 'dusk' ? 3 : 1.6)
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer)
  const t = pmrem.fromScene(s, 0, 0.1, 200, { size }).texture
  pmrem.dispose()
  return t
}
