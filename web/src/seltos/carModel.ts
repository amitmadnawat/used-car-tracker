// A detailed 3D Seltos made in code with three.js: no downloaded model or
// photos. Units are metres; the car faces +x, y is up, and +z is the car's
// right side, where the driver sits in India.
//
// Size and shape follow the 2026 Seltos (4.46 m long, 1.83 m wide, 2.69 m
// wheelbase), measured from photos; the photos themselves are not used.
// Big panels come from shell.ts. Fine detail that would need millions of
// triangles (panel gaps, lamps, window outlines, cladding, metal flakes) is drawn by the shaders below at full pixel sharpness.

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
  frontRadar: { pos: new THREE.Vector3(2.27, 0.44, 0), normal: new THREE.Vector3(1, 0, 0) },
  frontCam: { pos: new THREE.Vector3(0.42, 1.47, 0), normal: new THREE.Vector3(0.7, 0.7, 0) },
  headlamp: { pos: new THREE.Vector3(2.14, 0.84, -0.72), normal: new THREE.Vector3(0.8, 0, -0.6) },
  cabin: { pos: new THREE.Vector3(0.3, 1.2, 0.4), normal: new THREE.Vector3(0.2, 0.8, 0.4) },
  rearRadarR: { pos: new THREE.Vector3(-2.12, 0.52, 0.8), normal: new THREE.Vector3(-0.6, 0, 0.8) },
  rearRadarL: { pos: new THREE.Vector3(-2.12, 0.52, -0.8), normal: new THREE.Vector3(-0.6, 0, -0.8) },
  mirrorCam: { pos: new THREE.Vector3(0.66, 1.08, -1.0), normal: new THREE.Vector3(0, -0.2, -1) },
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

/** Roughly the distance to the edge of the squared-off black arch around a wheel (negative = inside). */
const archEdge = (dx: number, dy: number) => (((Math.abs(dx) / 0.475) ** 2.6 + (Math.max(dy, 0) / 0.525) ** 2.6) ** (1 / 2.6) - 1) * 0.5

/** Height of the bonnet edge and waistline along the car. */
const TOP_X = [-2.23, -1.1, 0.5, 0.95, 1.15, 1.65, 2.0, 2.23]
const TOP_Y = [1.13, 1.165, 1.13, 1.112, 1.07, 1.018, 0.965, 0.915]
function lineAt(xs: number[], ys: number[], x: number) {
  let i = 0
  while (i < xs.length - 2 && x > xs[i + 1]) i++
  return lerp(ys[i], ys[i + 1], Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i]))))
}
/** The same line with its corners softened. */
const topAt = (x: number) => (lineAt(TOP_X, TOP_Y, x - 0.09) + lineAt(TOP_X, TOP_Y, x) + lineAt(TOP_X, TOP_Y, x + 0.09)) / 3

function lowerBody(d: number) {
  return shell([2.23, 0.5, 0.9], [0.19, 0.07, 0.12], [Math.round(210 * d), Math.round(48 * d), Math.round(56 * d)], (p) => {
    const x = p.x
    const yn = p.y + 0.5
    const zn = p.z / 0.9
    const f = sstep(1.5, 2.23, x)
    const r = sstep(1.5, 2.23, -x)
    const bottom = 0.23 + 0.04 * f * f + 0.06 * r * r
    // A raised centre and two shallow ridges run down the bonnet.
    const hood = sstep(0.8, 1.15, x)
    const top = topAt(x) + hood * (0.034 * (1 - zn * zn) + 0.012 * Math.exp(-(((Math.abs(p.z) - 0.52) / 0.05) ** 2)))
    const y = lerp(bottom, top, yn)
    const w = smooth(SIDE_Y, SIDE_W, y) * (1 - 0.045 * f * f - 0.04 * r * r)
    let z = zn * w
    const out = Math.abs(zn) ** 8 * Math.sign(z)
    // Stepped-out arches, and a crease low on the doors that fades towards the rear.
    z += out * 0.022 * sstep(0.045, -0.055, archEdge(x - (x < 0 ? -AXLE : AXLE), y - WHEEL_R)) * sstep(0.22, 0.4, y)
    const crease = 0.5 + 0.26 * sstep(-0.6, 0.75, x)
    z -= out * 0.015 * sstep(crease + 0.012, crease - 0.04, y) * sstep(-0.95, -0.6, x) * sstep(0.9, 0.7, x)
    p.set(x - f * (bowF(z) + 0.05 * sstep(0.7, 1.05, y)) + r * (bowR(z) + 0.03 * sstep(0.65, 0.3, y)), y, z)
  })
}

const roofAt = (x: number) => 1.565 - (x > -0.5 ? 0.06 * ((x + 0.5) / 0.82) ** 2 : 0.045 * ((x + 0.5) / 1.2) ** 2)

function greenhouse(d: number) {
  return shell([1, 0.5, 1], [0.05, 0.1, 0.1], [Math.round(130 * d), Math.round(36 * d), Math.round(46 * d)], (p) => {
    const xn = (p.x + 1) / 2
    const yn = p.y + 0.5
    const zn = p.z
    const front = lerp(1.04, 0.31, yn) + 0.035 * Math.sin(Math.PI * yn)
    const rear = lerp(-2.17, -1.76, yn)
    const wf = sstep(0.55, 1, xn)
    const wr = sstep(0.4, 0, xn)
    const x = lerp(rear, front, xn) - wf * 0.1 * zn * zn + wr * 0.09 * zn * zn
    const y = lerp(1.03, roofAt(x) + 0.028 * (1 - zn * zn), yn)
    p.set(x, y, zn * (lerp(0.85, 0.645, yn ** 1.15) - 0.05 * wr * yn))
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
  float screenEdge(float y){ return mix(1.04,.31,clamp((y-1.03)/.51,0.,1.)); }
  // Distance to a polygon with up to eight corners (repeat the last one to fill up).
  float poly(vec2 p, vec2 v[8]){
    float d=1e3, s=1.;
    for(int i=0,j=7;i<8;j=i,i++){
      vec2 e=v[j]-v[i], w=p-v[i]; float l=max(dot(e,e),1e-7);
      vec2 b=w-e*clamp(dot(w,e)/l,0.,1.); d=min(d,dot(b,b));
      bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);
      if(all(c)||all(not(c))) s=-s;
    }
    return s*sqrt(d);
  }
  // Box with cut corners.
  float octo(vec2 p, vec2 c, vec2 b, float k){ vec2 q=abs(p-c)-b; return max(max(q.x,q.y),(q.x+q.y+k)*.7071); }
  float arch(vec2 d){ return (pow(pow(abs(d.x)/.475,2.6)+pow(max(d.y,0.)/.525,2.6),1./2.6)-1.)*.5; }
  // Size of one screen pixel on the surface, in metres. Worked out once, up front,
  // so the shapes below can sit inside branches and only cost where they are.
  float px;
  // The point seen through the surface at a given depth: gives lamps a real inside.
  varying vec3 vEye;
  vec3 deep(float d){ vec3 v=normalize(vEye); return vObj-v*d/max(dot(v,normalize(vObjN)),.35); }
  float ink(float d){ return clamp(.5-d/px,0.,1.); }
  // A lit tube: bright core with a soft halo.
  float tube(float d){ return ink(d)+.28*exp(-max(d,0.)/.007); }
  void doorCut(){
    if(uDoor<.5) return;
    bool in_ = vObj.z>.45 && vObj.x>-.17 && vObj.x<min(.89,screenEdge(vObj.y)-.075) && vObj.y>.475 && vObj.y<1.5;
    if(uDoor<1.5 ? in_ : !in_) discard;
  }
  // Signed distance to the glass areas of the cabin (negative = glass).
  float glassSd(){
    vec3 p=vObj; float s=1.;
    if(abs(vObjN.z)>.55 && p.x>-1.75){
      vec2 q=p.xy;
      float w1=poly(q,vec2[8](vec2(-.2,1.465),vec2(.17,1.465),vec2(.5,1.215),vec2(.5,1.11),vec2(-.14,1.13),vec2(-.14,1.13),vec2(-.14,1.13),vec2(-.14,1.13)));
      float w2=poly(q,vec2[8](vec2(-.9,1.46),vec2(-.33,1.468),vec2(-.31,1.137),vec2(-.97,1.157),vec2(-1.0,1.26),vec2(-1.0,1.26),vec2(-1.0,1.26),vec2(-1.0,1.26)));
      float w3=poly(q,vec2[8](vec2(-1.38,1.36),vec2(-1.31,1.4),vec2(-1.07,1.4),vec2(-1.17,1.27),vec2(-1.17,1.27),vec2(-1.17,1.27),vec2(-1.17,1.27),vec2(-1.17,1.27)));
      s=min(min(w1,w2),w3)-.012;
    } else if(vObjN.x>.2 && p.x>-.2){
      s=max(abs(vBox.z)-.92,max(vBox.y-.84,-.8-vBox.y))*.5;
    } else if(vObjN.x<-.2){
      s=max(max(p.y-1.44,1.16-p.y),(abs(p.z)-(.67-(p.y-1.16)*.42)));
    } else {
      s=rbox(p.xz,vec2(-.68,0.),vec2(.76,.45),.07);
    }
    return s;
  }
`

const VERT = (s: THREE.WebGLProgramParametersWithUniforms) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; varying vec3 vBox; varying vec3 vEye; attribute vec3 aBox;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position; vObjN=normal; vBox=aBox;\nvEye=(cameraPosition-(modelMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);')
}

export interface PaintUniforms {
  uBase: { value: THREE.Color }
  uFlop: { value: THREE.Color }
  uMetal: { value: number }
  uFlake: { value: number }
  /** Lamp brightness: day-running lights, headlamps, tail, brake. */
  uLamps: { value: THREE.Vector4 }
  /** Indicators: left, right. */
  uBlink: { value: THREE.Vector2 }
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
      vec2 wc=vec2(sign(vObj.x)*${AXLE},${WHEEL_R}); vec2 wv=q-wc; float wd=length(wv);
      float az=abs(vObj.z); vec2 h=vec2(az,vObj.y);
      // Open wheel arches, and an open top where the cabin sits.
      if(az>.5 && (wd<.4 || (vObj.y<${WHEEL_R} && abs(wv.x)<.4))) discard;
      if(vObjN.y>.5 && vObj.x<.86 && vObj.x>-2.02 && az<.81) discard;
      gAO=mix(.4,1.,smoothstep(.16,.62,vObj.y))*mix(.5,1.,az>.5?smoothstep(.0,.07,wd-.4):1.);
      float black=1.; // distance to the gloss-black parts
      bool nose=vObj.x>1.88, tail=vObj.x<-1.9;
      if(az>.6){
        black=arch(wv);
        // Sill: black, with a painted insert.
        if(abs(q.x)<1.){
          float sill=q.y-(.505-.045*q.x);
          float insert=poly(q,vec2[8](vec2(-.8,.445),vec2(-.7,.468),vec2(.8,.415),vec2(.8,.325),vec2(.45,.325),vec2(.38,.345),vec2(-.8,.345),vec2(-.8,.345)));
          black=min(black,max(sill,-insert));
          gap=min(gap,abs(rbox(q,vec2(.64,.36),vec2(.12,.022),.008)));
          gap=min(gap,abs(rbox(q,vec2(-.7,.4),vec2(.075,.022),.008)));
        } else if(!nose && !tail) black=min(black,q.y-(q.x>0.?.45:.5));
      }
      if(side>.5 && !nose && !tail){
        gap=min(gap,min(seg(q,vec2(.79,1.12),vec2(.888,.96)),seg(q,vec2(.888,.96),vec2(.888,.46))));
        gap=min(gap,seg(q,vec2(-.2,.5),vec2(-.2,1.16)));
        gap=min(gap,min(seg(q,vec2(-1.2,1.17),vec2(-1.248,1.03)),seg(q,vec2(-1.248,1.03),vec2(-1.1,.76))));
        gap=min(gap,seg(q,vec2(1.6,.8),vec2(1.74,.95)));
        gap=min(gap,abs(rbox(q,vec2(-.045,.937),vec2(.108,.02),.012)));
        gap=min(gap,abs(rbox(q,vec2(-.975,.972),vec2(.108,.02),.012)));
        if(vObj.z<0.) gap=min(gap,abs(rbox(q,vec2(-1.6,.98),vec2(.085,.07),.025)));
      } else if(vObjN.y>.5 && vObj.x>.9){
        vec2 b=vec2(vObj.x,az);
        gap=min(seg(b,vec2(.98,.76),vec2(1.9,.75)),seg(b,vec2(1.9,.75),vec2(2.12,.7)));
      }
      // The outer light blade and the tail lamps wrap around the car's corners, so
      // they are drawn along a line that carries on from the front (or back) to the side.
      if(vObj.x>1.5 && az>.7){
        vec2 u=vec2(az+max(0.,2.1-vObj.x),vObj.y);
        vec3 b3=deep(.012); vec2 ui=vec2(abs(b3.z)+max(0.,2.1-b3.x),b3.y);
        float w=min(seg(u,vec2(1.3,.985),vec2(.885,.892)),seg(u,vec2(.885,.892),vec2(.85,.68)))-.012;
        w=min(w,poly(u,vec2[8](vec2(.84,.735),vec2(.778,.672),vec2(.862,.642),vec2(.862,.735),vec2(.862,.735),vec2(.862,.735),vec2(.862,.735),vec2(.862,.735))));
        black=min(black,w-.021);
        // The light itself sits a little behind the glass.
        float wi=min(seg(ui,vec2(1.3,.985),vec2(.885,.892)),seg(ui,vec2(.885,.892),vec2(.85,.68)))-.0095;
        wi=min(wi,poly(ui,vec2[8](vec2(.838,.73),vec2(.784,.674),vec2(.859,.646),vec2(.859,.73),vec2(.859,.73),vec2(.859,.73),vec2(.859,.73),vec2(.859,.73))));
        glow+=vec3(.86,.95,1.)*uLamps.x*tube(wi)*ink(w-.018);
        glow+=vec3(1.,.42,.02)*(vObj.z<0.?uBlink.x:uBlink.y)*ink(seg(u,vec2(.85,.8),vec2(.85,.67))-.013);
      }
      if(vObj.x<-1.7 && az>.55){
        vec2 u=vec2(az+max(0.,vObj.x+2.1),vObj.y);
        float lamp=poly(u,vec2[8](vec2(1.17,1.1),vec2(.66,1.1),vec2(.752,1.0),vec2(.755,.92),vec2(.61,.815),vec2(.83,.737),vec2(.96,.75),vec2(.965,1.0)));
        black=min(black,lamp);
        vec3 t3=deep(.018); vec2 ut=vec2(abs(t3.z)+max(0.,t3.x+2.1),t3.y);
        float red=min(min(seg(ut,vec2(.79,1.066),vec2(.7,1.066)),seg(ut,vec2(.79,1.066),vec2(.79,.79)))-.01,
          poly(ut,vec2[8](vec2(.8,.83),vec2(.725,.788),vec2(.785,.762),vec2(.8,.765),vec2(.8,.765),vec2(.8,.765),vec2(.8,.765),vec2(.8,.765))));
        float wedge=poly(u,vec2[8](vec2(1.13,1.085),vec2(.815,1.085),vec2(.815,.95),vec2(.94,.99),vec2(.94,.99),vec2(.94,.99),vec2(.94,.99),vec2(.94,.99)));
        glow+=vec3(1.,.035,.055)*(uLamps.z*tube(red)*(.82+.18*step(.25,fract(ut.y*170.)))*ink(lamp)+.07*ink(wedge));
        float slash=poly(u,vec2[8](vec2(.77,.895),vec2(.634,.812),vec2(.71,.783),vec2(.77,.835),vec2(.77,.835),vec2(.77,.835),vec2(.77,.835),vec2(.77,.835)));
        glow+=vec3(.3,.3,.32)*ink(slash)*step(.35,fract((u.y-u.x*.6)*48.))*.5;
      }
      if(nose){
        // Grille and lamp band.
        float band=poly(h,vec2[8](vec2(-.1,.9),vec2(.27,.9),vec2(.345,.925),vec2(.75,.925),vec2(.75,.755),vec2(.655,.665),vec2(.3,.665),vec2(-.1,.675)))-.004;
        // Lower bumper; the painted corner frames on it are separate parts.
        float low=max(h.y-(h.x<.6?.56:.59),h.y-(.59-(h.x-.78)*1.5));
        float skid=poly(h,vec2[8](vec2(-.1,.338),vec2(.575,.338),vec2(.63,.3),vec2(.5,.285),vec2(.44,.3),vec2(.16,.3),vec2(.12,.312),vec2(-.1,.312)));
        satin=ink(skid);
        black=min(black,min(band,low));
        // Headlamp: outer bracket, three light bars, the low beam under them.
        vec3 in3=deep(.03); vec2 h2=vec2(abs(in3.z),in3.y);
        float drl=min(min(seg(h2,vec2(.732,.908),vec2(.732,.8)),seg(h2,vec2(.732,.8),vec2(.7,.752)))-.0075,seg(h2,vec2(.732,.908),vec2(.715,.908))-.0075);
        drl=min(drl,min(min(seg(h2,vec2(.694,.868),vec2(.694,.795)),seg(h2,vec2(.66,.868),vec2(.66,.795))),seg(h2,vec2(.626,.868),vec2(.626,.795)))-.0045);
        // Behind the lens: dark ribbed housing.
        float lens=ink(rbox(h,vec2(.664,.832),vec2(.079,.088),.012));
        glow+=vec3(.86,.95,1.)*uLamps.x*tube(drl)*ink(band);
        vec3 back=deep(.075); glow+=vec3(.05,.055,.06)*lens*(.35+.65*smoothstep(.2,.9,fract(back.y*62.)))*smoothstep(.72,.9,back.y);
        glow+=vec3(1.,.95,.84)*uLamps.y*ink(rbox(h2,vec2(.662,.758),vec2(.036,.008),.004))*(.6+.4*step(.3,fract(h2.x*130.)));
        glow+=vec3(1.,.95,.84)*uLamps.y*.35*ink(rbox(h,vec2(.66,.9),vec2(.036,.005),.003));
        gap=min(gap,abs(h.x-.583)+max(0.,h.y-.93)+max(0.,.735-h.y));
        // Fog lamp in the corner frame.
        glow+=vec3(1.,.95,.84)*uLamps.y*.6*ink(octo(h,vec2(.735,.378),vec2(.036,.014),.008));
      }
      if(tail){
        float bar=max(abs(h.y-1.07-.012*smoothstep(.17,.13,h.x))-.03,h.x-.72);
        float low=max(h.y-.712,h.y-(.715-(h.x-.8)*1.2));
        float skid=poly(h,vec2[8](vec2(-.1,.475),vec2(.42,.475),vec2(.54,.385),vec2(.47,.37),vec2(.38,.425),vec2(.3,.405),vec2(-.1,.405),vec2(-.1,.405)));
        satin=ink(skid);
        black=min(black,min(bar,low));
        // Tailgate edge runs from the lamp's foot down to the bumper.
        gap=min(gap,seg(h,vec2(.63,.81),vec2(.52,.72)));
        glow+=vec3(1.,.035,.055)*uLamps.z*ink(max(abs(h.y-1.066-.012*smoothstep(.17,.13,h.x))-.006,h.x-.7));
        // Upright brake lamps inside the corner frames.
        float br=max(abs(h.x-.75)-.03,abs(h.y-.56)-.075);
        glow+=vec3(1.,.03,.05)*(.12+uLamps.w)*ink(br)*step(.35,fract(h.x*46.));
        glow+=vec3(1.,.42,.02)*(vObj.z<0.?uBlink.x:uBlink.y)*ink(max(abs(h.x-.69)-.012,abs(h.y-.56)-.07));
      }
      float clad=ink(black);
      float edge=.004*smoothstep(-.005,.005,black);`
        : /* glsl */ `
      float gs=glassSd(); if(gs<0. || vObjN.y<-.5) discard; // glass areas, and the unseen underside
      float gap=1.; float side=step(.55,abs(vObjN.z)); float x=vObj.x, y=vObj.y;
      // The gloss-black window band: straight along the doors, then a kick up behind them.
      float lo=x>-1.12?1.13-.022*(x+.3):x>-1.374?1.148-.5*(x+1.12):x>-1.53?1.275-.26*(x+1.374):1.316;
      float band=max(max(lo-y,y-(1.503-.04*pow((x+.5)/1.,2.))),x-screenEdge(y)-.2);
      band=min(band,max(x+1.69+(1.316-y)*1.85,1.13-y));
      if(vObjN.x>.2 && x>-.2) band=min(band,y-1.488);
      if(vObjN.x<-.2) band=max(1.13-y,y-1.485);
      float clad=max(ink(band),1.-smoothstep(.018,.021,gs));
      float edge=0.; rubber=1.-smoothstep(.01,.01+max(px,.001),gs); // matte seals around the glass
      if(side>.5 && x>-1.7){ gap=min(gap,seg(vObj.xy,vec2(-.2,1.05),vec2(-.24,1.5))); }`
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uBase; uniform vec3 uFlop; uniform float uMetal; uniform float uFlake;\nvec3 leanN; float gClad; float gGap; float gH=0.; float gAO=1.; uniform vec4 uLamps; uniform vec2 uBlink; vec3 glow=vec3(0.); float satin=0.; float rubber=0.; float gVar=0.;' + GLSL)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `px=max(.75*length(vec2(length(dFdx(vObj)),length(dFdy(vObj)))),.0003);
        doorCut();
        ${detail}
        gClad=clad;
        // Panel gaps are 4 mm wide. Further away they get fainter, not thicker.
        float half_=max(.0021,px*.5); gGap=clamp(.5-(gap-half_)/px,0.,1.)*clamp(.0021/half_,.28,1.);
        float facing=clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.);
        vec3 coat=mix(uFlop,uBase,smoothstep(.05,.75,facing));
        coat*=1.-.16*exp(-gap/.012);
        diffuseColor.rgb=mix(mix(coat,vec3(.012),clad),vec3(.5,.51,.53),satin);
        clad=max(clad,satin); gClad=clad;
        diffuseColor.rgb*=1.-gGap*.95;
        // Relief: rounded edges along every gap, and a small step where the cladding starts.
        float near=clamp(.0024/px-.6,0.,1.);
        gH+=(-.0035*(1.-smoothstep(0.,.0065,gap))+edge)*near;
        // Less light reaches the gaps, the wheel arches and the underside.
        gAO*=1.-.25*exp(-gap/.012);
        if(!gl_FrontFacing) diffuseColor.rgb=vec3(.02);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        float under=smoothstep(.37,.29,vObj.y); // plain dull plastic along the very bottom
        roughnessFactor=mix(mix(mix(.42,.3,uMetal),.14,gClad),.34,satin);
        roughnessFactor=mix(roughnessFactor,1.,max(gGap,under*(1.-satin)));
        roughnessFactor=mix(roughnessFactor,.75,rubber);`,
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(mix(uMetal,0.,max(gClad,gGap)),.9,satin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        { // Tilt the surface along the relief drawn above.
          vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
          vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1);
          vec3 lean=sign(det)*(dFdx(gH)*r1+dFdy(gH)*r2);
          normal=normalize(abs(det)*normal-lean);
        }
        { // Tiny tilted metal flakes, faded out once they are smaller than a pixel.
          vec3 cell=floor(vObj*420.); float fp=px*900.;
          vec3 j=vec3(hash(cell),hash(cell+7.),hash(cell+13.))-.5;
          leanN=normal;
          // How much the surface turns within one pixel. The highlights below are widened
          // by that much, which stops them from sparkling and breaking up into dots.
          vec3 nx=dFdx(normal), ny=dFdy(normal); gVar=min(.35*(dot(nx,nx)+dot(ny,ny)),.22);
          normal=normalize(normal+j*uFlake*.2*(1.-gClad)/(1.+fp*fp*.5));
        }`,
      )
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=leanN;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-max(max(gGap,under),rubber);\nfloat dull=1.-.8*gClad*(1.-satin); material.specularColorBlended*=dull; material.specularF90*=dull;\nmaterial.roughness=sqrt(sqrt(pow(material.roughness,4.)+gVar)); material.clearcoatRoughness=sqrt(sqrt(pow(material.clearcoatRoughness,4.)+gVar));')
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO;
        clearcoatSpecularIndirect*=mix(1.,gAO,.7);`,
      )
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
        bool onDoor = vObj.z>.45 && vObj.x>-.17 && vObj.x<.89 && vObj.y>.475 && vObj.y<1.5;
        if(uDoor>.5 && (uDoor<1.5 ? onDoor : !onDoor)) discard;`,
      )
  }
  m.customProgramCacheKey = () => 'seltos-trim'
  return m
}

/** Tinted glass that turns mirror-like at glancing angles. */
function glassMaterial(door: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0a0f12, metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.01, transparent: true, opacity: 0.6, envMapIntensity: 1, depthWrite: false })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uDoor: door })
    VERT(s)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + GLSL)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `doorCut(); if(glassSd()>0. || vObjN.y<-.5) discard;
        float fr=pow(1.-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.),3.);
        float dark=vObj.x<-.24?.93:(vObjN.y>.75?.94:.72); // rear privacy glass and sunroof are darker
        diffuseColor.a=mix(dark,1.,fr);`,
      )
  }
  m.customProgramCacheKey = () => 'seltos-glass'
  return m
}

/** For shadows: leaves the wheel arches and windows open, as the paint does. */
function shadowShape(kind: 'body' | 'cabin', door: { value: number }) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  m.onBeforeCompile = (s) => {
    s.uniforms.uDoor = door
    VERT(s)
    const open =
      kind === 'body'
        ? `vec2 wv=vObj.xy-vec2(sign(vObj.x)*${AXLE},${WHEEL_R});
        if(abs(vObj.z)>.5 && (length(wv)<.4 || (vObj.y<${WHEEL_R} && abs(wv.x)<.4))) discard;
        if(vObjN.y>.5 && vObj.x<.86 && vObj.x>-2.02 && abs(vObj.z)<.81) discard;`
        : 'if(glassSd()<0.) discard;'
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <map_fragment>', '#include <map_fragment>\n' + open)
  }
  m.customProgramCacheKey = () => `seltos-shadow-${kind}`
  return m
}

// ----------------------------------------------------------------- shared geometry

const cache = new Map<string, unknown>()
export function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) {
    const made = make()
    // Mark shapes as shared, so closing one scene doesn't throw away what others use.
    for (const g of made instanceof THREE.BufferGeometry ? [made] : Object.values(made as object)) if (g instanceof THREE.BufferGeometry) g.userData.shared = true
    cache.set(key, made)
  }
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
/** Flips a shape to the other side of the car, keeping its faces pointing outwards. */
function mirrorZ(g: THREE.BufferGeometry) {
  const p = g.attributes.position
  const v = [0, 1, 2].map(() => new THREE.Vector3())
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k))
    v.reverse().forEach((q, k) => p.setXYZ(i + k, q.x, q.y, -q.z))
  }
}
const both = (make: (s: number) => THREE.BufferGeometry | THREE.BufferGeometry[]) => [-1, 1].flatMap((s) => make(s))

function trim() {
  return once('trim', () => {
    // --- Gloss black: plate holders, roof rails, mirror caps, spoiler underside, wipers.
    const rail = (s: number) => {
      const pts = [
        [0.27, 1.525],
        [0.16, 1.572],
        [-0.12, 1.6],
        [-0.6, 1.61],
        [-1.15, 1.602],
        [-1.42, 1.576],
        [-1.56, 1.535],
      ].map(([x, y]) => new THREE.Vector3(x, y, s * (0.6 - 0.012 * Math.abs(x + 0.6))))
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.021, 10)
      return g
    }
    const mirror = (s: number) => {
      const g = shell([0.085, 0.066, 0.115], [0.06, 0.045, 0.05], [18, 18, 18], (p) => {
        const out = p.z * s
        p.x -= 0.35 * Math.max(0, out) * 0.5
        p.y *= 1 - 0.9 * Math.max(0, out)
      })
      g.translate(0.665, 1.16, s * 0.935)
      return g
    }
    const gloss = join([
      onNose(block(0.03, 0.15, 0.6, 0.012, 2.225, 0.6, 0, 12)),
      onTail(block(0.03, 0.14, 0.62, 0.015, -2.225, 0.635, 0, 12)),
      ...both((s) => [rail(s), mirror(s)]),
      block(0.2, 0.012, 1.02, 0.005, -1.85, 1.483, 0),
    ])
    // --- Tiger-face grille: upright ribs that flare at both ends, in a dark chrome.
    const rib = (z: number, y0: number, y1: number, wide: number) => {
      const sh = new THREE.Shape()
      const e = 0.032 // height of the flared end
      const thin = 0.0065
      sh.moveTo(-wide, y0)
      sh.lineTo(wide, y0)
      sh.lineTo(wide, y0 + e)
      sh.lineTo(thin, y0 + e * 1.7)
      sh.lineTo(thin, y1 - e * 1.7)
      sh.lineTo(wide, y1 - e)
      sh.lineTo(wide, y1)
      sh.lineTo(-wide, y1)
      sh.lineTo(-wide, y1 - e)
      sh.lineTo(-thin, y1 - e * 1.7)
      sh.lineTo(-thin, y0 + e * 1.7)
      sh.lineTo(-wide, y0 + e)
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.011, bevelOffset: -0.009, bevelSegments: 1 })
      g.rotateY(Math.PI / 2)
      g.translate(2.224, 0, z)
      return onNose(g)
    }
    const ribs: THREE.BufferGeometry[] = []
    for (let i = -8; i <= 8; i++) {
      const z = i * 0.066
      ribs.push(rib(z, Math.abs(z) > 0.3 ? 0.8 : 0.79, Math.abs(z) > 0.3 ? 0.905 : 0.89, 0.02))
      if (i < 8 && Math.abs(z + 0.033) < 0.5) ribs.push(rib(z + 0.033, 0.685, 0.785, 0.02)) // lower row sits half a step across
    }
    // Lower intake: three thin blades and a centre pod for the radar.
    const grille = join([...ribs, ...[0.385, 0.43, 0.475].map((y) => onNose(block(0.02, 0.009, 1.1, 0.004, 2.228, y, 0, 14))), onNose(block(0.02, 0.12, 0.16, 0.008, 2.228, 0.43, 0, 8))])
    // --- Satin silver: window strip along the doors.
    const strip = (s: number) => {
      const pts = [0.88, 0.5, 0, -0.5, -1.05].map((x) => new THREE.Vector3(x, 1.118 - 0.022 * x, s * (0.832 - (x < -1 ? 0.012 * (-x - 1) : 0))))
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 50, 0.006, 8)
    }
    const satin = join(both((s) => strip(s)))
    const stop = block(0.012, 0.012, 0.42, 0.005, -1.952, 1.489, 0, 6)
    const blink = (s: number) => block(0.09, 0.01, 0.012, 0.004, 0.69, 1.135, s * 1.035)
    const mirrorGlass = join(both((s) => block(0.006, 0.1, 0.17, 0.003, 0.578, 1.16, s * 0.935)))
    // --- Painted extras: roof spoiler, and the arm under each mirror.
    // Eight-sided frame around the fog lamps (front) and brake lamps (rear).
    const frame = (s: number, y: number, back: boolean) => {
      const ring = (z: number, w: number, h: number, k: number) =>
        [[w, h - k], [w - k, h], [k - w, h], [-w, h - k], [-w, k - h], [k - w, -h], [w - k, -h], [w, k - h]].map(([a, b]) => new THREE.Vector2(z + a, y + b))
      // Cut corners, each softened with a small curve.
      const outline = <T extends THREE.Path>(path: T, pts: THREE.Vector2[], soft: number) => {
        pts.forEach((p, n) => {
          const from = pts[(n + 7) % 8]
          const to = pts[(n + 1) % 8]
          const a = p.clone().lerp(from, Math.min(0.5, soft / p.distanceTo(from)))
          const b = p.clone().lerp(to, Math.min(0.5, soft / p.distanceTo(to)))
          if (n) path.lineTo(a.x, a.y)
          else path.moveTo(a.x, a.y)
          path.quadraticCurveTo(p.x, p.y, b.x, b.y)
        })
        path.closePath()
        return path
      }
      const sh = outline(new THREE.Shape(), ring(0.708, 0.112, 0.12, 0.05), 0.016)
      sh.holes.push(outline(new THREE.Path(), ring(0.72, 0.08, 0.09, 0.034), 0.012))
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 4, curveSegments: 6 })
      g.rotateY(-Math.PI / 2) // the outline now faces along the car, its width along z
      if (back) g.translate(-2.15, 0, 0)
      else g.translate(2.24, 0, 0)
      if (s < 0) mirrorZ(g)
      return back ? onTail(g) : onNose(g)
    }
    const painted = [
      ...both((s) => [frame(s, 0.437, false), frame(s, 0.563, true)]),
      shell([0.17, 0.02, 0.57], [0.06, 0.016, 0.08], [16, 10, 30], (p) => {
        p.x += -1.8 + 0.06 * (p.z / 0.57) ** 2
        p.y += 1.522 - 0.16 * (-1.65 - p.x) * 0.9
      }),
      ...both((s) => block(0.1, 0.035, 0.2, 0.015, 0.68, 1.09, s * 0.9)),
    ]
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
    fin.translate(-1.45, 1.6, 0)
    const dark = join([block(3.7, 0.12, 1.3, 0.05, 0, 0.3, 0), ...liner, fin])
    return { gloss, grille, satin, stop, blinkL: blink(-1), blinkR: blink(1), painted, mirrorGlass, dark }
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

/** 18-inch wheel: grooved tyre, black turbine face with machined blades, disc and caliper. */
function wheelParts(d: number) {
  return once(`wheel${d}`, () => {
    const round = Math.round(40 + 40 * d)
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
    const tyre = new THREE.LatheGeometry(prof, round).rotateX(Math.PI / 2)
    const barrel = new THREE.LatheGeometry(
      [
        [0.2, -0.1],
        [0.215, 0.05],
        [0.225, 0.098],
        [0.24, 0.112],
        [0.246, 0.104],
        [0.236, 0.09],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      round,
    ).rotateX(Math.PI / 2)
    // Turbine wheel: a black dished face, six slanted openings, and six machined
    // blades that run from the hub to a bright wedge at the rim.
    const at = (r: number, a: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)
    const dish = (g: THREE.BufferGeometry, lift: number) => {
      const k = g.attributes.position
      for (let v = 0; v < k.count; v++) k.setZ(v, k.getZ(v) + lift + 0.03 * sstep(0.06, 0.23, Math.hypot(k.getX(v), k.getY(v))))
      g.computeVertexNormals()
      return g
    }
    const solid = (pts: THREE.Vector2[], depth: number, lift: number, holes: THREE.Vector2[][] = []) => {
      const sh = new THREE.Shape(pts)
      sh.holes = holes.map((h) => new THREE.Path(h))
      return dish(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: d > 0.8 ? 3 : 1, curveSegments: 24 }), lift)
    }
    const N = 6
    const face: THREE.BufferGeometry[] = []
    const holes: THREE.Vector2[][] = []
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      // Thin bright edge of the blade, tangent to the hub.
      const p0 = at(0.098, a + 1.0)
      const p1 = at(0.226, a + 0.18)
      const n = new THREE.Vector2(-(p1.y - p0.y), p1.x - p0.x).normalize().multiplyScalar(0.0045)
      face.push(solid([p0.clone().add(n), p0.clone().sub(n), p1.clone().sub(n), p1.clone().add(n)], 0.006, 0.066))
      // Bright wedge along the rim.
      const rim = Array.from({ length: 9 }, (_, k) => at(0.231, a + 0.2 + (k / 8) * 0.5))
      face.push(solid([...rim, at(0.196, a + 0.62), at(0.176, a + 0.36)], 0.006, 0.066))
      // Opening behind each blade.
      holes.push([at(0.108, a + 0.62), at(0.118, a + 0.2), at(0.2, a + 0.02), at(0.212, a + 0.1)])
    }
    const disc = solid(Array.from({ length: round }, (_, k) => at(0.234, (k / round) * Math.PI * 2)), 0.012, 0.05, holes)
    const cap = new THREE.CylinderGeometry(0.074, 0.084, 0.02, 6).rotateX(Math.PI / 2).translate(0, 0, 0.08)
    return {
      tyre,
      face: join(face),
      dark: join([disc, cap, new THREE.CircleGeometry(0.236, 48).translate(0, 0, -0.06)]),
      barrel,
      disc: join([new THREE.CylinderGeometry(0.155, 0.155, 0.022, 56).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.075, 0.08, 0.05, 32).rotateX(Math.PI / 2)]),
      // Raised lettering on the sidewall.
      letters: new THREE.RingGeometry(0.262, 0.318, 72).translate(0, 0, 0.1215),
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

/** Tyre sidewall: size markings and fine rings, slightly paler than the rubber. */
function sidewall() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  const R = 512
  const at = (r: number) => (r / 0.318) * R
  g.translate(R, R)
  g.strokeStyle = 'rgba(120,124,130,.35)'
  g.lineWidth = 1.5
  for (const r of [0.268, 0.272, 0.309, 0.313]) {
    g.beginPath()
    g.arc(0, 0, at(r), 0, 7)
    g.stroke()
  }
  g.fillStyle = 'rgba(110,114,120,.3)'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const write = (text: string, turn: number, size: number) => {
    g.font = `800 ${size}px Arial, sans-serif`
    const step = (size * 0.74) / at(0.29)
    ;[...text].forEach((ch, i) => {
      g.save()
      g.rotate(turn + (i - (text.length - 1) / 2) * step)
      g.fillText(ch, 0, -at(0.29))
      g.restore()
    })
  }
  write('RADIAL', 0, 46)
  write('RADIAL', Math.PI, 46)
  write('215/55 R18 95V', Math.PI / 2, 30)
  write('215/55 R18 95V', -Math.PI / 2, 30)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The angular Kia script: K, a slash and A drawn in one flowing line. */
function kiaLogo() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')!
  g.strokeStyle = '#eef1f4'
  g.lineWidth = 20
  g.lineJoin = 'miter'
  const line = (...p: number[]) => {
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.stroke()
  }
  line(30, 108, 30, 20)
  line(30, 104, 190, 24)
  line(108, 66, 206, 108)
  line(252, 20, 252, 104, 420, 26, 470, 108)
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

/**
 * detail: 1 or more for the big hero car, about 0.6 for the scenes, 0.35 for blurred reflections.
 * shadows: a simple stand-in casts the car's shadow on the street.
 * selfShadow: every part casts and receives shadows, for close-ups.
 */
export function buildSeltos(paint: Paint, opts: { detail?: number; door?: boolean; shadows?: boolean; selfShadow?: boolean } = {}): Seltos {
  const d = opts.detail ?? 1
  const car = new THREE.Group()
  const uniforms: PaintUniforms = {
    uBase: { value: new THREE.Color() },
    uFlop: { value: new THREE.Color() },
    uMetal: { value: 0.5 },
    uFlake: { value: 0.5 },
    uLamps: { value: new THREE.Vector4() },
    uBlink: { value: new THREE.Vector2() },
  }
  const shellDoor = { value: opts.door ? 1 : 0 }

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D = car, cast = false) => {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = cast || !!opts.selfShadow
    m.receiveShadow = !!opts.selfShadow
    to.add(m)
    return m
  }
  const std = (color: number, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra })

  const lower = once(`lower${d}`, () => lowerBody(d))
  const cabin = once(`cabin${d}`, () => greenhouse(d))
  const T = trim()
  const I = interior()
  if (opts.shadows) {
    // Simple stand-ins cast the shadow; the camera never sees this layer.
    const mat = once('carCaster', () => new THREE.MeshBasicMaterial())
    const tyre = once('tyreCaster', () => new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.22, 18).rotateX(Math.PI / 2))
    for (const g of [once('lowerCaster', () => lowerBody(0.16)), once('cabinCaster', () => greenhouse(0.22))]) add(g, mat, car, true).layers.set(2)
    for (const x of [-AXLE, AXLE])
      for (const s of [-1, 1]) {
        const w = add(tyre, mat, car, true)
        w.position.set(x, WHEEL_R, s * TRACK)
        w.layers.set(2)
      }
  }

  const bodyMat = paintMaterial('body', uniforms, shellDoor)
  add(lower, bodyMat).customDepthMaterial = shadowShape('body', shellDoor)
  add(cabin, paintMaterial('cabin', uniforms, shellDoor)).customDepthMaterial = shadowShape('cabin', shellDoor)
  const glass = add(cabin, glassMaterial(shellDoor))
  glass.renderOrder = 2
  glass.castShadow = glass.receiveShadow = false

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
    add(cabin, glassMaterial(only), inner).renderOrder = 2
    add(once('doorTrim', () => block(0.84, 0.56, 0.04, 0.02, 0.32, 0.78, 0.82)), std(0x3a2f28, 0.75), inner)
    door.add(inner)
    doorInner = inner
    door.position.set(0.9, 0, 0.88)
    car.add(door)
  }

  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 })
  add(T.grille, std(0x4b4d50, 0.22, 0.92))
  add(T.dark, std(0x08090a, 0.9, 0, { side: THREE.DoubleSide }))
  // Small painted parts reuse the colour, without the body's panel lines.
  const plain = new THREE.MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04 })

  const lit = (color: number) => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1, roughness: 0.2, toneMapped: true })
  const stop = lit(0xff1020)
  const amberL = lit(0xff8a00)
  const amberR = lit(0xff8a00)
  add(T.stop, stop)
  add(T.blinkL, amberL)
  // Trim that may belong to the opening door is added twice: once for the car, once for the door.
  const parts: [THREE.BufferGeometry, THREE.MeshStandardMaterial][] = [
    [T.gloss, gloss],
    [T.satin, std(0xb9bec4, 0.28, 0.95)],
    [T.mirrorGlass, std(0x9fb0ba, 0.02, 1)],
    [T.blinkR, amberR],
    ...T.painted.map((g): [THREE.BufferGeometry, THREE.MeshStandardMaterial] => [g, plain]),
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
    glow('head', 0xdff1ff, 2.28, 0.82, s * 0.7, 0.6)
    glow('tail', 0xff1a2c, -2.27, 0.88, s * 0.76, 0.7)
    glow(s < 0 ? 'l' : 'r', 0xff8a00, 2.16, 0.71, s * 0.82, 0.55)
    glow(s < 0 ? 'l' : 'r', 0xff8a00, -2.26, 0.56, s * 0.69, 0.55)
  }

  // Badges and Indian number plates.
  const badge = once('badge', kiaLogo)
  const plate = once('plate', () => label('KA 01 SE 2026', 512, 112, '#f6f6f2', '#14161a', '700 66px Arial, sans-serif'))
  const sign = (map: THREE.Texture, w: number, h: number, x: number, y: number, facing: number, clear: boolean) => {
    const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: clear, roughness: 0.35, metalness: clear ? 0.8 : 0 }))
    m.rotation.y = (facing * Math.PI) / 2
    m.position.set(x, y, 0)
    return m
  }
  const name = once('name', () => label('SELTOS', 256, 48, null, '#cfd4d9', '700 40px Inter, Arial, sans-serif'))
  const bonnet = sign(badge, 0.21, 0.052, 2.165, 0.957, 1, true)
  bonnet.rotation.order = 'YXZ'
  bonnet.rotation.x = -0.85 // lies back on the nose of the bonnet
  sign(badge, 0.21, 0.052, -2.236, 0.97, -1, true)
  sign(name, 0.2, 0.0375, -2.216, 0.84, -1, true).position.z = -0.46
  sign(plate, 0.5, 0.11, 2.246, 0.6, 1, false)
  sign(plate, 0.5, 0.11, -2.248, 0.64, -1, false)

  // Cabin: two-tone brown and grey, with the glowing panoramic display.
  add(I.tub, std(0x1d1a18, 0.95, 0, { side: THREE.BackSide }))
  add(I.brown, std(0x4d382b, 0.62))
  add(I.grey, std(0x34373b, 0.7))
  add(I.wheel, std(0x15161a, 0.5))
  add(I.screenBack, std(0x07080a, 0.3))
  const map = once('screens', screenTexture)
  add(I.screen, std(0x000000, 0.15, 0, { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 1.2 }))

  // Wheels.
  const W = wheelParts(d)
  const wm = {
    tyre: std(0x101113, 0.86),
    face: std(0xd2d6da, 0.34, 0.9),
    dark: std(0x0d0e10, 0.3, 0.4),
    disc: std(0x7e848a, 0.35, 1),
    caliper: std(0x9aa0a6, 0.4, 0.8),
    letters: new THREE.MeshStandardMaterial({ map: once('sidewall', sidewall), transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  }
  const spin: THREE.Group[] = []
  const steerers: THREE.Group[] = []
  for (const x of [-AXLE, AXLE])
    for (const s of [-1, 1]) {
      const hub = new THREE.Group()
      hub.position.set(x, WHEEL_R, s * TRACK)
      const face = new THREE.Group()
      if (s < 0) face.rotation.y = Math.PI
      const logo = new THREE.Mesh(once('hubLogo', () => new THREE.PlaneGeometry(0.07, 0.0175).translate(0, 0, 0.0915)), once('hubMat', () => new THREE.MeshStandardMaterial({ map: badge, transparent: true, roughness: 0.4, metalness: 0.6 })))
      const rot = new THREE.Group()
      add(W.tyre, wm.tyre, rot)
      add(W.barrel, wm.dark, rot)
      if (d > 0.4) add(W.letters, wm.letters, rot)
      add(W.face, wm.face, rot)
      add(W.dark, wm.dark, rot)
      add(W.disc, wm.disc, rot)
      rot.add(logo)
      face.add(rot)
      add(W.caliper, wm.caliper, face)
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
    uniforms.uLamps.value.set(1.3 + h * 1.9, 0.12 + h * 3, 0.6 + h * 0.7 + brake * 1.2, brake * 2.6)
    uniforms.uBlink.value.set(left ? 3.5 : 0.04, right ? 3.5 : 0.04)
    stop.emissiveIntensity = 0.08 + brake * 4
    amberL.emissiveIntensity = left ? 4 : 0.12
    amberR.emissiveIntensity = right ? 4 : 0.12
    for (const [m, twin] of twins) twin.emissiveIntensity = m.emissiveIntensity
    for (const g of glows) {
      const v = g.kind === 'head' ? h * 0.42 : g.kind === 'tail' ? h * 0.16 + brake * 0.75 : (g.kind === 'l' ? left : right) ? 0.8 : 0
      g.s.material.opacity = opts.selfShadow ? v * 0.25 : v // close-ups get a real bloom instead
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
