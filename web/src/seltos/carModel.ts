// A detailed 3D Seltos made in code with three.js: no downloaded model or
// photos. Units are metres; the car faces +x, y is up, and +z is the car's
// right side, where the driver sits in India.
//
// Size follows the 2026 Seltos (4.46 m long, 1.83 m wide, 2.69 m wheelbase).
// Big panels come from shell.ts. Fine detail that would need millions of
// triangles (panel gaps, flush handles, window outlines, cladding, metal
// flakes) is drawn by the shaders below at full pixel sharpness.

import * as THREE from 'three'
import type { AnchorId } from './features'
import { smooth } from './motion'
import type { Paint } from './paint'
import { block, join, lerp, shell, sstep } from './shell'

export interface Anchor {
  pos: THREE.Vector3
  /** Which way the spot faces, to fade labels whose sensor is hidden. */
  normal: THREE.Vector3
}

export const ANCHORS: Record<AnchorId, Anchor> = {
  frontRadar: { pos: new THREE.Vector3(2.27, 0.5, 0), normal: new THREE.Vector3(1, 0, 0) },
  frontCam: { pos: new THREE.Vector3(0.5, 1.5, 0), normal: new THREE.Vector3(0.7, 0.7, 0) },
  headlamp: { pos: new THREE.Vector3(2.17, 0.82, -0.74), normal: new THREE.Vector3(0.8, 0, -0.6) },
  cabin: { pos: new THREE.Vector3(0.3, 1.2, 0.4), normal: new THREE.Vector3(0.2, 0.8, 0.4) },
  rearRadarR: { pos: new THREE.Vector3(-2.12, 0.52, 0.8), normal: new THREE.Vector3(-0.6, 0, 0.8) },
  rearRadarL: { pos: new THREE.Vector3(-2.12, 0.52, -0.8), normal: new THREE.Vector3(-0.6, 0, -0.8) },
  mirrorCam: { pos: new THREE.Vector3(0.74, 1.1, -1.02), normal: new THREE.Vector3(0, -0.2, -1) },
  door: { pos: new THREE.Vector3(0.0, 0.93, 0.92), normal: new THREE.Vector3(0, 0, 1) },
  rearSensors: { pos: new THREE.Vector3(-2.24, 0.45, 0.35), normal: new THREE.Vector3(-1, 0, 0) },
  roofCam: { pos: new THREE.Vector3(2.26, 0.72, 0.18), normal: new THREE.Vector3(1, 0, 0.2) },
}

const AXLE = 1.345
const WHEEL_R = 0.35
const TRACK = 0.79

// ----------------------------------------------------------------- body shape

/** Half width of the body at each height: tucked sill, full waist, soft shoulder. */
const SIDE_Y = [0.24, 0.42, 0.62, 0.8, 0.95, 1.03, 1.15]
const SIDE_W = [0.85, 0.888, 0.912, 0.9, 0.904, 0.886, 0.825]
/** How far the nose and tail curve back towards the corners. */
const bowF = (z: number) => 0.085 * (z / 0.86) ** 2
const bowR = (z: number) => 0.07 * (z / 0.86) ** 2

function lowerBody(d: number) {
  return shell([2.23, 0.5, 0.9], [0.1, 0.07, 0.11], [Math.round(200 * d), Math.round(44 * d), Math.round(54 * d)], (p) => {
    const x = p.x
    const yn = p.y + 0.5
    const zn = p.z / 0.9
    const f = sstep(1.5, 2.23, x)
    const r = sstep(1.5, 2.23, -x)
    const bottom = 0.265 + 0.05 * f * f + 0.08 * r * r
    // The bonnet stays high and flat, then drops at the nose; the waist rises to the rear.
    let top = x > 0.95 ? lerp(1.115, 1.045, ((x - 0.95) / 1.28) ** 2) : 1.115 + 0.05 * ((0.95 - x) / 3.18)
    const hood = sstep(0.8, 1.15, x)
    top += hood * (0.032 * (1 - zn * zn) + 0.014 * Math.exp(-(((Math.abs(p.z) - 0.5) / 0.05) ** 2)))
    const y = lerp(bottom, top, yn)
    const w = smooth(SIDE_Y, SIDE_W, y) * (1 - 0.05 * f * f - 0.045 * r * r)
    let z = zn * w
    // Squared-off flares around the wheels.
    const wheel = Math.hypot(x - Math.sign(x) * AXLE, y - WHEEL_R)
    z += Math.sign(z) * 0.03 * sstep(0.6, 0.5, wheel) * Math.abs(zn) ** 8
    p.set(x - f * (bowF(z) + 0.05 * sstep(0.7, 1.05, y)) + r * (bowR(z) + 0.03 * sstep(0.65, 0.3, y)), y, z)
  })
}

const roofAt = (x: number) => 1.61 - 0.035 * ((x + 0.55) / 1.35) ** 2

function greenhouse(d: number) {
  return shell([1, 0.5, 1], [0.05, 0.1, 0.1], [Math.round(130 * d), Math.round(34 * d), Math.round(46 * d)], (p) => {
    const xn = (p.x + 1) / 2
    const yn = p.y + 0.5
    const zn = p.z
    const front = lerp(1.08, 0.36, yn) + 0.05 * Math.sin(Math.PI * yn)
    const rear = lerp(-2.15, -1.98, yn ** 1.5)
    const wf = sstep(0.55, 1, xn)
    const wr = sstep(0.4, 0, xn)
    const x = lerp(rear, front, xn) - wf * 0.1 * zn * zn + wr * 0.07 * zn * zn
    const y = lerp(1.03, roofAt(x) + 0.028 * (1 - zn * zn), yn)
    p.set(x, y, zn * (lerp(0.845, 0.675, yn ** 1.2) - 0.03 * wr))
  })
}

// ----------------------------------------------------------------- shaders

const GLSL = /* glsl */ `
  varying vec3 vObj; varying vec3 vObjN; varying vec3 vBox;
  uniform float uDoor; // 0 = whole car, 1 = car without driver's door, 2 = only that door
  float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, r=b-a; return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.)); }
  float rbox(vec2 p, vec2 c, vec2 b, float r){ vec2 q=abs(p-c)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
  float smax(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return max(a,b)+h*h*k*.25; }
  float hash(vec3 p){ p=fract(p*.3183099+vec3(.1,.17,.13)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float screenEdge(float y){ return mix(1.08,.36,clamp((y-1.03)/.56,0.,1.)); }
  void doorCut(){
    if(uDoor<.5) return;
    bool in_ = vObj.z>.45 && vObj.x>-.17 && vObj.x<min(.9,screenEdge(vObj.y)-.075) && vObj.y>.425 && vObj.y<1.54;
    if(uDoor<1.5 ? in_ : !in_) discard;
  }
  // Signed distance to the glass areas of the cabin (negative = glass).
  float glassSd(){
    vec3 p=vObj; float s=1.;
    float top=p.y-(1.534-.035*pow((p.x+.55)/1.35,2.)), bot=1.15-.014*p.x-p.y;
    if(abs(vObjN.z)>.55){
      float a=(p.x-(screenEdge(p.y)-.13))*.573;
      float w1=smax(smax(a,-.115-p.x,.04),smax(top,bot,.04),.04);
      float w2=smax(smax(p.x+.235,-1.12-p.x-(p.y-1.3)*.28,.05),smax(top,bot,.04),.04);
      float w3=smax(p.x+1.36+(p.y-1.3)*.45,smax(top+.03,bot+.03,.04),.04);
      s=min(min(w1,w2),w3);
    } else if(vObjN.x>.2 && p.x>-.2){
      s=max(abs(vBox.z)-.93,max(vBox.y-.86,-.9-vBox.y))*.5;
    } else if(vObjN.x<-.25){
      s=max(top+.03,bot+.03);
    } else {
      s=rbox(p.xz,vec2(-.72,0.),vec2(.8,.47),.07);
    }
    return s;
  }
`

const VERT = (s: THREE.WebGLProgramParametersWithUniforms) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; varying vec3 vBox; attribute vec3 aBox;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position; vObjN=normal; vBox=aBox;')
}

export interface PaintUniforms {
  uBase: { value: THREE.Color }
  uFlop: { value: THREE.Color }
  uMetal: { value: number }
  uFlake: { value: number }
}

/** Car paint: coloured base with metal flakes and an angle shift, under clear lacquer. */
function paintMaterial(kind: 'body' | 'cabin', paint: PaintUniforms, door: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.1 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, paint, { uDoor: door })
    VERT(s)
    const detail =
      kind === 'body'
        ? /* glsl */ `
      vec2 q=vObj.xy; float side=step(.6,abs(vObjN.z)); float gap=1.;
      vec2 wc=vec2(sign(vObj.x)*${AXLE},${WHEEL_R}); float wd=length(q-wc);
      // Open wheel arches, and an open top where the cabin sits.
      if(abs(vObj.z)>.5 && (wd<.425 || (vObj.y<${WHEEL_R} && abs(q.x-wc.x)<.425))) discard;
      if(vObjN.y>.5 && vObj.x<.86 && vObj.x>-2.02 && abs(vObj.z)<.81) discard;
      if(side>.5){
        gap=min(gap,seg(q,vec2(.9,.425),vec2(.9,1.12)));
        gap=min(gap,seg(q,vec2(-.17,.425),vec2(-.17,1.14)));
        gap=min(gap,min(seg(q,vec2(-1.1,1.14),vec2(-1.02,.8)),seg(q,vec2(-1.02,.8),vec2(-.79,.425))));
        gap=min(gap,seg(q,vec2(-.79,.425),vec2(.9,.425)));
        gap=min(gap,seg(q,vec2(-2.3,.66),vec2(-1.86,.66)));
        gap=min(gap,seg(q,vec2(1.84,.66),vec2(2.3,.66)));
        gap=min(gap,abs(rbox(q,vec2(.02,.955),vec2(.105,.017),.012)));
        gap=min(gap,abs(rbox(q,vec2(-.86,.968),vec2(.105,.017),.012)));
        if(vObj.z<0.) gap=min(gap,abs(rbox(q,vec2(-1.62,.94),vec2(.085,.07),.025)));
      } else if(vObjN.y>.5 && vObj.x>.9){
        vec2 h=vec2(vObj.x,abs(vObj.z));
        gap=min(seg(h,vec2(.98,.735),vec2(2.03,.7)),seg(h,vec2(2.03,.7),vec2(2.09,0.)));
      } else if(vObjN.x<-.5){
        vec2 h=vec2(abs(vObj.z),vObj.y);
        gap=min(seg(h,vec2(.7,1.14),vec2(.69,.6)),seg(h,vec2(.69,.6),vec2(0.,.58)));
      }
      float clad=1.-smoothstep(-.002,.002,min(max(wd-.482,.45-abs(vObj.z)),vObj.y-mix(.385,.35,step(1.8,abs(vObj.x)))));`
        : /* glsl */ `
      float gs=glassSd(); if(gs<0. || vObjN.y<-.5) discard; // glass areas, and the unseen underside
      float gap=1.; float side=step(.55,abs(vObjN.z));
      float top=vObj.y-1.557, bot=1.127-.014*vObj.x-vObj.y;
      // Gloss-black pillars between the side windows, and black borders on the glass.
      float dlo=max(max(vObj.x-(screenEdge(vObj.y)-.09),-1.17-vObj.x-(vObj.y-1.3)*.28),max(top+.012,bot));
      float clad=max(side*(1.-smoothstep(-.002,.002,dlo)),1.-smoothstep(.018,.021,gs));
      if(vObjN.x<-.25||(side>.5&&vObj.x<-1.3)) clad=max(clad,1.-smoothstep(.03,.034,gs));
      if(side>.5){ gap=min(gap,seg(vObj.xy,vec2(-.17,1.05),vec2(-.17,1.52))); }`
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uBase; uniform vec3 uFlop; uniform float uMetal; uniform float uFlake;\nfloat gClad; float gGap;' + GLSL)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `doorCut();
        ${detail}
        gClad=clad;
        float aa=fwidth(gap); gGap=1.-smoothstep(.0022,.0022+max(aa,.0012),gap);
        gGap*=clamp(.006/max(aa,.0001),.35,1.);
        float facing=clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.);
        vec3 coat=mix(uFlop,uBase,smoothstep(.05,.75,facing));
        coat*=1.-.35*exp(-gap/.012);
        diffuseColor.rgb=mix(coat,vec3(.012),clad);
        diffuseColor.rgb*=1.-gGap*.93;
        if(!gl_FrontFacing) diffuseColor.rgb=vec3(.02);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(.42,.3,uMetal),.3,gClad); roughnessFactor=mix(roughnessFactor,1.,gGap);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(uMetal,0.,max(gClad,gGap));')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        { // Tiny tilted metal flakes, faded out once they are smaller than a pixel.
          vec3 cell=floor(vObj*420.); float px=length(fwidth(vObj))*420.;
          vec3 j=vec3(hash(cell),hash(cell+7.),hash(cell+13.))-.5;
          normal=normalize(normal+j*uFlake*.38*(1.-gClad)/(1.+px*px*.5));
        }`,
      )
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-gGap;')
  }
  m.customProgramCacheKey = () => `seltos-paint-${kind}`
  if (door.value !== 0) m.side = THREE.DoubleSide
  return m
}

/** Lets trim on the driver's door (mirror, window strip) be cut out of the car and swing with it. */
function cutWithDoor<T extends THREE.MeshStandardMaterial>(m: T, door: { value: number }): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uDoor = door
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform float uDoor;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        bool onDoor = vObj.z>.45 && vObj.x>-.17 && vObj.x<.9 && vObj.y>.425 && vObj.y<1.54;
        if(uDoor>.5 && (uDoor<1.5 ? onDoor : !onDoor)) discard;`,
      )
  }
  m.customProgramCacheKey = () => 'seltos-trim'
  return m
}

/** Tinted glass that turns mirror-like at glancing angles. */
function glassMaterial(door: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0a0f12, metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.01, transparent: true, opacity: 0.6, envMapIntensity: 1.5, depthWrite: false })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uDoor: door })
    VERT(s)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + GLSL)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `doorCut(); if(glassSd()>0. || vObjN.y<-.5) discard;
        float fr=pow(1.-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.),3.);
        float dark=vObj.x<-.24?.86:(vObjN.y>.75?.88:.52); // rear privacy glass and sunroof are darker
        diffuseColor.a=mix(dark,1.,fr);`,
      )
  }
  m.customProgramCacheKey = () => 'seltos-glass'
  return m
}

// ----------------------------------------------------------------- shared geometry

const cache = new Map<string, unknown>()
export function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}

/** Bends flat trim pieces so they sit flush on the curved nose or tail. */
function onNose(g: THREE.BufferGeometry) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - bowF(p.getZ(i)) - 0.05 * sstep(0.7, 1.05, p.getY(i)))
  g.computeVertexNormals()
  return g
}
function onTail(g: THREE.BufferGeometry) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bowR(p.getZ(i)))
  g.computeVertexNormals()
  return g
}
const both = (make: (s: number) => THREE.BufferGeometry | THREE.BufferGeometry[]) => [-1, 1].flatMap((s) => make(s))

function trim() {
  return once('trim', () => {
    // --- Gloss black: front mask, lower intake, rear bumper insert, mirrors' feet.
    const gloss = join([
      onNose(block(0.05, 0.25, 1.6, 0.02, 2.222, 0.82, 0, 14)),
      onNose(block(0.05, 0.16, 1.12, 0.03, 2.222, 0.475, 0, 14)),
      ...both((s) => onNose(block(0.05, 0.15, 0.2, 0.025, 2.215, 0.5, s * 0.7, 10))),
      onTail(block(0.05, 0.2, 1.62, 0.03, -2.215, 0.475, 0, 14)),
      onTail(block(0.03, 0.075, 1.62, 0.02, -2.222, 0.925, 0, 14)),
      ...both((s) => block(0.07, 0.035, 0.16, 0.015, 0.76, 1.09, s * 0.86)),
      // Roof spoiler lip and washer cover.
      block(0.1, 0.02, 1.02, 0.009, -1.985, 1.535, 0),
    ])
    // --- Grille: rows of small raised blocks in the mask and the lower intake.
    const cells: THREE.BufferGeometry[] = []
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 23; c++) {
        const z = (c - 11) * 0.047 + (r % 2 ? 0.0235 : 0)
        if (Math.abs(z) < 0.545) cells.push(onNose(new THREE.BoxGeometry(0.012, 0.014, 0.03).translate(2.25, 0.722 + r * 0.036, z)))
      }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 21; c++) cells.push(onNose(new THREE.BoxGeometry(0.012, 0.01, 0.034).translate(2.25, 0.435 + r * 0.04, (c - 10) * 0.05)))
    const grille = join(cells)
    // --- Satin silver: skid plates, grille frame, roof rails, window strip.
    const rail = (s: number) => {
      const pts = [
        [0.02, 1.575],
        [-0.06, 1.628],
        [-0.5, 1.65],
        [-1.1, 1.65],
        [-1.6, 1.622],
        [-1.7, 1.565],
      ].map(([x, y]) => new THREE.Vector3(x, y, s * (0.615 - 0.01 * Math.abs(x + 0.8))))
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.017, 10)
    }
    const strip = (s: number) => {
      const pts = [0.86, 0.5, 0, -0.5, -1.1, -1.5, -2].map((x) => new THREE.Vector3(x, 1.134 - 0.014 * x, s * (0.829 - (x < -1 ? 0.012 * (-x - 1) : 0))))
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.008, 8)
    }
    const satin = join([
      onNose(block(0.3, 0.1, 1.06, 0.03, 2.085, 0.36, 0, 12)),
      onTail(block(0.3, 0.1, 1.04, 0.03, -2.075, 0.375, 0, 12)),
      ...both((s) => rail(s)),
      ...both((s) => strip(s)),
    ])
    // --- Lamps. Star Map signature: an upright outer blade that turns in along the bonnet edge.
    const drl = join(
      both((s) => [
        onNose(block(0.022, 0.215, 0.022, 0.01, 2.252, 0.8, s * 0.782, 8)),
        onNose(block(0.022, 0.018, 0.2, 0.008, 2.252, 0.905, s * 0.685, 10)),
        onNose(block(0.022, 0.12, 0.016, 0.007, 2.252, 0.852, s * 0.592, 8)),
      ]),
    )
    const head = join(both((s) => [0.745, 0.815].flatMap((y) => [0.655, 0.725].map((z) => onNose(block(0.03, 0.05, 0.052, 0.012, 2.246, y, s * z, 6))))))
    const fog = join(both((s) => [0.475, 0.525].map((y) => onNose(block(0.02, 0.026, 0.11, 0.01, 2.243, y, s * 0.7, 6)))))
    const tail = join([
      onTail(block(0.02, 0.022, 1.5, 0.01, -2.242, 0.94, 0, 16)),
      ...both((s) => [onTail(block(0.022, 0.24, 0.028, 0.01, -2.236, 0.83, s * 0.782, 8)), onTail(block(0.022, 0.13, 0.02, 0.008, -2.24, 0.875, s * 0.725, 8))]),
    ])
    const stop = join([block(0.02, 0.014, 0.34, 0.006, -2.035, 1.525, 0, 6), ...both((s) => onTail(block(0.02, 0.09, 0.05, 0.01, -2.24, 0.82, s * 0.675, 6)))])
    const blink = (s: number) => join([onNose(block(0.024, 0.1, 0.018, 0.008, 2.256, 0.75, s * 0.808, 6)), onTail(block(0.02, 0.05, 0.12, 0.01, -2.235, 0.55, s * 0.68, 6)), block(0.09, 0.012, 0.012, 0.005, 0.79, 1.135, s * 1.055)])
    // --- Mirrors: body-coloured shells, slightly swept back.
    const mirror = (s: number) => {
      const g = shell([0.075, 0.075, 0.115], [0.055, 0.045, 0.05], [18, 18, 18], (p) => {
        p.x += 0.05 * (p.z * s < 0 ? 0 : -p.z * s * 1.2)
        p.y *= 1 - 0.8 * Math.max(0, p.z * s)
      })
      g.translate(0.755, 1.135, s * 0.955)
      return g
    }
    const mirrorGlass = join(both((s) => block(0.006, 0.1, 0.165, 0.003, 0.676, 1.135, s * 0.955)))
    const mirrors = both((s) => mirror(s))
    // --- Dark plastics: underbody, wheel-arch liners, antenna.
    const liner = [-AXLE, AXLE].flatMap((x) =>
      both((s) => {
        const c = new THREE.CylinderGeometry(0.432, 0.432, 0.42, 48, 1, true, 1.45, 3.38) // upper half only
        c.rotateX(Math.PI / 2)
        c.translate(x, WHEEL_R, s * 0.725)
        return [c, new THREE.CircleGeometry(0.432, 48).rotateY(s < 0 ? 0 : Math.PI).translate(x, WHEEL_R, s * 0.52)]
      }),
    )
    // The inner discs are only needed above the sill; flatten the rest out of sight.
    for (const g of liner) {
      const q = g.attributes.position
      for (let i = 0; i < q.count; i++) q.setY(i, Math.max(q.getY(i), 0.3))
    }
    const fin = shell([0.09, 0.04, 0.02], [0.03, 0.02, 0.015], [12, 10, 8], (p) => {
      const t = p.y / 0.08 + 0.5
      p.x = p.x * (1 - 0.65 * t) - 0.05 * t
      p.z *= 1 - 0.6 * t
    })
    fin.translate(-1.68, 1.648, 0)
    const dark = join([block(3.7, 0.12, 1.3, 0.05, 0, 0.3, 0), ...liner, fin])
    return { gloss, grille, satin, drl, head, fog, tail, stop, blinkL: blink(-1), blinkR: blink(1), mirrors, mirrorGlass, dark }
  })
}

function interior() {
  return once('interior', () => {
    const seat = (x: number, z: number, w: number) => [
      block(0.52, 0.16, w, 0.06, x, 0.62, z),
      (() => {
        const b = block(0.15, 0.62, w, 0.06, 0, 0.31, 0)
        b.rotateZ(0.24)
        b.translate(x - 0.24, 0.66, z)
        return b
      })(),
      ...(w > 1 ? [-0.42, 0, 0.42] : [0]).map((o) => block(0.1, 0.15, 0.24, 0.045, x - 0.43, 1.33, z + o)),
    ]
    return {
      brown: join([...seat(-0.1, 0.38, 0.5), ...seat(-0.1, -0.38, 0.5), ...seat(-1.0, 0, 1.0)]),
      grey: join([block(0.34, 0.2, 1.42, 0.08, 0.72, 0.99, 0), block(0.7, 0.3, 0.2, 0.05, 0.25, 0.6, 0), block(0.06, 0.05, 1.4, 0.02, 0.55, 1.0, 0)]),
      screen: new THREE.PlaneGeometry(0.9, 0.12).rotateY(-Math.PI / 2).translate(0.53, 1.12, 0.12),
      screenBack: block(0.02, 0.135, 0.92, 0.008, 0.544, 1.12, 0.12),
      wheel: (() => {
        const t = new THREE.TorusGeometry(0.175, 0.016, 14, 44)
        const w = join([t, block(0.33, 0.04, 0.02, 0.008), block(0.1, 0.09, 0.04, 0.02), block(0.03, 0.16, 0.02, 0.008, 0, -0.09)])
        w.rotateY(Math.PI / 2)
        w.rotateZ(-0.38)
        w.translate(0.38, 1.0, 0.38)
        return w
      })(),
      tub: new THREE.BoxGeometry(2.9, 0.76, 1.5).translate(-0.56, 0.7, 0),
    }
  })
}

/** 18-inch wheel: grooved tyre, five twin spokes with machined faces, disc and caliper. */
function wheelParts() {
  return once('wheel', () => {
    const prof = [
      [0.232, -0.105],
      [0.25, -0.115],
      [0.3, -0.12],
      [0.333, -0.112],
      [0.347, -0.095],
      [WHEEL_R, -0.07],
      [WHEEL_R, -0.046],
      [0.341, -0.044],
      [0.341, -0.034],
      [WHEEL_R, -0.032],
      [WHEEL_R, -0.006],
      [0.341, -0.004],
      [0.341, 0.004],
      [WHEEL_R, 0.006],
      [WHEEL_R, 0.032],
      [0.341, 0.034],
      [0.341, 0.044],
      [WHEEL_R, 0.046],
      [WHEEL_R, 0.07],
      [0.347, 0.095],
      [0.333, 0.112],
      [0.3, 0.12],
      [0.25, 0.115],
      [0.232, 0.105],
    ].map(([r, y]) => new THREE.Vector2(r, y))
    const tyre = new THREE.LatheGeometry(prof, 72).rotateX(Math.PI / 2)
    const barrel = new THREE.LatheGeometry(
      [
        [0.2, -0.1],
        [0.215, 0.05],
        [0.225, 0.098],
        [0.24, 0.112],
        [0.246, 0.104],
        [0.236, 0.09],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      72,
    ).rotateX(Math.PI / 2)
    // One half of a twin spoke, seen face-on, repeated around the hub.
    const spokes: THREE.BufferGeometry[] = []
    const pockets: THREE.BufferGeometry[] = []
    for (let i = 0; i < 5; i++)
      for (const s of [-1, 1]) {
        const sh = new THREE.Shape()
        sh.moveTo(s * 0.008, 0.045)
        sh.lineTo(s * 0.036, 0.04)
        sh.lineTo(s * 0.092, 0.222)
        sh.lineTo(s * 0.05, 0.234)
        sh.closePath()
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 3 })
        const k = g.attributes.position
        // Spokes dip towards the hub.
        for (let v = 0; v < k.count; v++) k.setZ(v, k.getZ(v) + 0.055 + 0.028 * sstep(0.04, 0.23, k.getY(v)))
        g.computeVertexNormals()
        g.rotateZ((i / 5) * Math.PI * 2)
        spokes.push(g)
        const back = g.clone()
        back.scale(1.02, 1.02, 1)
        back.translate(0, 0, -0.018)
        pockets.push(back)
      }
    const hub = new THREE.CylinderGeometry(0.052, 0.06, 0.03, 40).rotateX(Math.PI / 2).translate(0, 0, 0.066)
    const cap = new THREE.CylinderGeometry(0.03, 0.032, 0.012, 32).rotateX(Math.PI / 2).translate(0, 0, 0.086)
    const nuts = Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2 + 0.6
      return new THREE.CylinderGeometry(0.007, 0.007, 0.02, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0.078)
    })
    return {
      tyre,
      face: join([...spokes, hub]),
      dark: join([...pockets, cap, ...nuts, new THREE.CircleGeometry(0.236, 48).translate(0, 0, -0.06)]),
      barrel,
      disc: join([new THREE.CylinderGeometry(0.155, 0.155, 0.022, 56).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.075, 0.08, 0.05, 32).rotateX(Math.PI / 2)]),
      caliper: block(0.085, 0.16, 0.06, 0.025, -0.125, 0.03, 0.012),
    }
  })
}

/** A small texture with text on it (badge, number plate). */
export function label(text: string, w: number, h: number, bg: string | null, fg: string, font: string) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  if (bg) {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
  }
  g.fillStyle = fg
  g.font = font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + h * 0.04)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The Trinity panoramic display: driver dial, climate strip and map. */
function screenTexture() {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 136
  const g = c.getContext('2d')!
  g.fillStyle = '#04070c'
  g.fillRect(0, 0, 1024, 136)
  g.lineWidth = 9
  g.strokeStyle = '#37d4ff'
  g.beginPath()
  g.arc(760, 68, 46, 2.3, 5.9)
  g.stroke()
  g.fillStyle = '#eaf6ff'
  g.font = '700 38px Inter, Arial'
  g.textAlign = 'center'
  g.fillText('48', 760, 81)
  g.fillText('22°', 560, 81)
  g.fillStyle = '#0d2238'
  g.fillRect(40, 14, 420, 108)
  g.strokeStyle = '#22e07a'
  g.lineWidth = 7
  g.beginPath()
  g.moveTo(60, 104)
  g.bezierCurveTo(170, 10, 250, 130, 440, 34)
  g.stroke()
  g.strokeStyle = '#37d4ff'
  g.beginPath()
  g.moveTo(880, 118)
  g.lineTo(905, 26)
  g.moveTo(960, 118)
  g.lineTo(935, 26)
  g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Round soft glow, used for lamps and warning lights. */
export const glowTexture = () =>
  once('glow', () => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.18, 'rgba(255,255,255,.55)')
    r.addColorStop(0.5, 'rgba(255,255,255,.12)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  })

// ----------------------------------------------------------------- the car

export interface Seltos {
  car: THREE.Group
  setPaint: (p: Paint) => void
  /** Rolls the wheels by a distance in metres and steers the front pair (radians). */
  roll: (metres: number, steer?: number) => void
  setLights: (v: { head?: number; brake?: number; left?: boolean; right?: boolean }) => void
  /** Opens the driver's door, 0–1. Only works when built with door: true. */
  setDoor: (v: number) => void
}

/** detail: 1 for the big hero car, about 0.6 for the scenes. */
export function buildSeltos(paint: Paint, opts: { detail?: number; door?: boolean; shadows?: boolean } = {}): Seltos {
  const d = opts.detail ?? 1
  const car = new THREE.Group()
  const uniforms: PaintUniforms = { uBase: { value: new THREE.Color() }, uFlop: { value: new THREE.Color() }, uMetal: { value: 0.5 }, uFlake: { value: 0.5 } }
  const shellDoor = { value: opts.door ? 1 : 0 }

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D = car, cast = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = cast && !!opts.shadows
    m.receiveShadow = false
    to.add(m)
    return m
  }
  const std = (color: number, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra })

  const lower = once(`lower${d}`, () => lowerBody(d))
  const cabin = once(`cabin${d}`, () => greenhouse(d))
  const T = trim()
  const I = interior()

  const bodyMat = paintMaterial('body', uniforms, shellDoor)
  add(lower, bodyMat)
  add(cabin, paintMaterial('cabin', uniforms, shellDoor))
  const glass = add(cabin, glassMaterial(shellDoor), car, false)
  glass.renderOrder = 2

  // The driver's door is the same surface with everything but the door cut away.
  let door: THREE.Group | null = null
  let doorInner: THREE.Group | null = null
  if (opts.door) {
    door = new THREE.Group()
    const only = { value: 2 }
    const inner = new THREE.Group()
    inner.position.set(-0.9, 0, -0.88)
    add(lower, paintMaterial('body', uniforms, only), inner)
    add(cabin, paintMaterial('cabin', uniforms, only), inner)
    add(cabin, glassMaterial(only), inner, false).renderOrder = 2
    add(once('doorTrim', () => block(0.84, 0.56, 0.04, 0.02, 0.32, 0.78, 0.82)), std(0x3a2f28, 0.75), inner)
    door.add(inner)
    doorInner = inner
    door.position.set(0.9, 0, 0.88)
    car.add(door)
  }

  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 })
  add(T.grille, std(0x3a3f45, 0.3, 0.9))
  add(T.dark, std(0x08090a, 0.9, 0, { side: THREE.DoubleSide }))
  // Mirrors reuse the paint, without the body's panel lines.
  const plain = new THREE.MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04 })

  const lit = (color: number) => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1, roughness: 0.2, toneMapped: true })
  const drl = lit(0xeaf6ff)
  const head = lit(0xfff4dc)
  const tail = lit(0xff1226)
  const stop = lit(0xff1020)
  const amberL = lit(0xff8a00)
  const amberR = lit(0xff8a00)
  add(T.drl, drl)
  add(T.head, head)
  add(T.fog, head)
  add(T.tail, tail)
  add(T.stop, stop)
  add(T.blinkL, amberL)
  // Trim that may belong to the opening door is added twice: once for the car, once for the door.
  const parts: [THREE.BufferGeometry, THREE.MeshStandardMaterial][] = [
    [T.gloss, gloss],
    [T.satin, std(0xb9bec4, 0.28, 0.95)],
    [T.mirrorGlass, std(0x9fb0ba, 0.02, 1)],
    [T.blinkR, amberR],
    ...T.mirrors.map((g): [THREE.BufferGeometry, THREE.MeshStandardMaterial] => [g, plain]),
  ]
  const twins: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial][] = []
  for (const [g, m] of parts) {
    if (doorInner) {
      const twin = cutWithDoor(m.clone(), { value: 2 })
      twins.push([m, twin])
      add(g, twin, doorInner)
    }
    add(g, cutWithDoor(m, shellDoor))
  }

  // Glow around the lamps, so they bloom without a costly blur pass.
  const glows: { s: THREE.Sprite; kind: 'head' | 'tail' | 'l' | 'r' }[] = []
  const glow = (kind: 'head' | 'tail' | 'l' | 'r', color: number, x: number, y: number, z: number, size: number) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    s.position.set(x, y, z)
    s.scale.setScalar(size)
    s.userData.n = new THREE.Vector3(Math.sign(x), 0, 0)
    car.add(s)
    glows.push({ s, kind })
  }
  for (const s of [-1, 1]) {
    glow('head', 0xdff1ff, 2.32, 0.81, s * 0.7, 0.62)
    glow('tail', 0xff1a2c, -2.32, 0.86, s * 0.72, 0.7)
    glow(s < 0 ? 'l' : 'r', 0xff8a00, 2.3, 0.75, s * 0.8, 0.6)
    glow(s < 0 ? 'l' : 'r', 0xff8a00, -2.3, 0.55, s * 0.7, 0.6)
  }

  // Badges and Indian number plates.
  const badge = once('badge', () => label('KIA', 256, 96, null, '#e8ecf0', '800 78px Inter, Arial, sans-serif'))
  const plate = once('plate', () => label('KA 01 SE 2026', 512, 112, '#f6f6f2', '#14161a', '700 66px Arial, sans-serif'))
  const sign = (map: THREE.Texture, w: number, h: number, x: number, y: number, facing: number, clear: boolean) => {
    const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: clear, roughness: 0.35, metalness: clear ? 0.8 : 0 }), car, false)
    m.rotation.y = (facing * Math.PI) / 2
    m.position.set(x, y, 0)
  }
  sign(badge, 0.2, 0.075, 2.228, 0.985, 1, true)
  sign(badge, 0.2, 0.075, -2.232, 0.83, -1, true)
  sign(plate, 0.5, 0.11, 2.262, 0.585, 1, false)
  sign(plate, 0.5, 0.11, -2.246, 0.7, -1, false)

  // Cabin: two-tone brown and grey, with the glowing panoramic display.
  add(I.tub, std(0x1d1a18, 0.95, 0, { side: THREE.BackSide }), car, false)
  add(I.brown, std(0x6d4f3b, 0.62), car, false)
  add(I.grey, std(0x34373b, 0.7), car, false)
  add(I.wheel, std(0x15161a, 0.5), car, false)
  add(I.screenBack, std(0x07080a, 0.3), car, false)
  const map = once('screens', screenTexture)
  add(I.screen, std(0x000000, 0.15, 0, { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 1.2 }), car, false)

  // Wheels.
  const W = wheelParts()
  const wm = {
    tyre: std(0x101113, 0.86),
    face: std(0xd2d6da, 0.34, 0.9),
    dark: std(0x0b0c0e, 0.4, 0.5),
    disc: std(0x7e848a, 0.35, 1),
    caliper: std(0x9aa0a6, 0.4, 0.8),
  }
  const spin: THREE.Group[] = []
  const steerers: THREE.Group[] = []
  for (const x of [-AXLE, AXLE])
    for (const s of [-1, 1]) {
      const hub = new THREE.Group()
      hub.position.set(x, WHEEL_R, s * TRACK)
      const face = new THREE.Group()
      if (s < 0) face.rotation.y = Math.PI
      const rot = new THREE.Group()
      add(W.tyre, wm.tyre, rot)
      add(W.barrel, wm.face, rot, false)
      add(W.face, wm.face, rot, false)
      add(W.dark, wm.dark, rot, false)
      add(W.disc, wm.disc, rot, false)
      face.add(rot)
      add(W.caliper, wm.caliper, face, false)
      hub.add(face)
      car.add(hub)
      rot.userData.dir = s
      spin.push(rot)
      if (x > 0) steerers.push(hub)
    }

  const setPaint = (p: Paint) => {
    uniforms.uBase.value.set(p.base)
    uniforms.uFlop.value.set(p.flop)
    uniforms.uMetal.value = p.metalness
    uniforms.uFlake.value = p.flake
    plain.color.set(p.base)
    plain.metalness = p.metalness
    for (const [m, twin] of twins) twin.color.copy(m.color)
  }
  setPaint(paint)

  const setLights: Seltos['setLights'] = ({ head: h = 0.5, brake = 0, left = false, right = false }) => {
    drl.emissiveIntensity = 1.6 + h * 2.4
    head.emissiveIntensity = 0.12 + h * 3
    tail.emissiveIntensity = 0.55 + h * 0.6 + brake * 2.2
    stop.emissiveIntensity = 0.08 + brake * 4
    amberL.emissiveIntensity = left ? 4 : 0.12
    amberR.emissiveIntensity = right ? 4 : 0.12
    for (const [m, twin] of twins) twin.emissiveIntensity = m.emissiveIntensity
    for (const g of glows) {
      const v = g.kind === 'head' ? h * 0.42 : g.kind === 'tail' ? h * 0.16 + brake * 0.75 : (g.kind === 'l' ? left : right) ? 0.8 : 0
      g.s.material.opacity = v
      g.s.visible = v > 0.01
    }
  }
  setLights({})

  return {
    car,
    setPaint,
    roll: (m, steer = 0) => {
      for (const r of spin) r.rotation.z = (-m / WHEEL_R) * r.userData.dir
      for (const h of steerers) h.rotation.y = -steer
    },
    setLights,
    setDoor: (v) => {
      // Hinged at its front edge, so the back of the door swings away from the car.
      if (door) door.rotation.y = v * 1.05
    },
  }
}
