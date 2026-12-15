// Animated top-down "reference pictures" for every ADAS feature.
//
// Each scene is a tiny script: a road, some vehicles with keyframes, and
// effects (radar cones, warnings, braking). Time `t` runs from 0 to 1 and is
// driven by how far you have scrolled through the feature's section, so the
// story plays forwards and backwards as you scroll.
//
// World units are metres. Forward is "up" (negative y). We drive on the left,
// so our lanes are on the left (negative x) and oncoming traffic is on the right.
//
//   x: -7 ........ -3.5 ........ 0 ........ 3.5 ........ 7
//        | kerb lane  | fast lane  ‖  oncoming lanes      |
//
// A keyframe is [t, x, y] or [t, x, y, rotation]. Rotation is in degrees,
// clockwise, 0 = facing up. Without rotations the vehicle faces where it moves.

export type Key = [number, number, number, number?]
export type Kind = 'ego' | 'car' | 'suv' | 'bus' | 'truck' | 'auto' | 'scooter' | 'cyclist' | 'ped'

export interface Actor {
  id: string
  kind: Kind
  color?: string
  keys: Key[]
  /** Headlights on (night scenes). */
  lights?: boolean
}

export interface Road {
  /** Kerb positions of a straight vertical road. Leave out for a car park. */
  left?: number
  right?: number
  lines?: { x: number; kind: 'dash' | 'solid' | 'median' }[]
  /** A horizontal road crossing at this y, with this half-width. */
  cross?: { y: number; half: number }
  zebra?: number[]
  /** Painted parking bays: a row from x0 to x1, each `w` wide, between y0 and y1. */
  bays?: { x0: number; x1: number; y0: number; y1: number; w: number }[]
  pillars?: [number, number][]
  /** Gentle S-bends: the road's centre moves sideways by amp·sin(2πy/period). */
  curve?: { amp: number; period: number }
  stopLine?: { y: number; x0: number; x1: number }
  signal?: { x: number; y: number; greenAt: number }
  trees?: boolean
  floor?: 'asphalt' | 'concrete'
}

export type Fx =
  | { type: 'radar'; t0: number; t1: number }
  | { type: 'lock'; target: string; t0: number; t1: number; gap?: boolean }
  | { type: 'warn'; target?: string; t0: number; t1: number; level?: 'amber' | 'red' }
  | { type: 'brake'; t0: number; t1: number }
  | { type: 'zone'; side: 'L' | 'R'; t0: number; t1: number; hot?: [number, number] }
  | { type: 'cross'; t0: number; t1: number; hot?: [number, number] }
  | { type: 'sonar'; t0: number; t1: number; levels: [number, number][]; where?: 'rear' | 'side' }
  | { type: 'lane'; x: number; t0: number; t1: number }
  | { type: 'nudge'; t0: number; t1: number; dir: 'L' | 'R' }
  | { type: 'beam'; keys: [number, 'high' | 'low'][] }
  | { type: 'door'; keys: [number, number][] }
  | { type: 'cams'; t0: number; t1: number }
  | { type: 'center'; t0: number; t1: number }
  | { type: 'blink'; side: 'L' | 'R'; t0: number; t1: number }
  | { type: 'trail'; t0: number; t1: number }

export interface HudMsg {
  t0: number
  t1: number
  text: string
  level: 'info' | 'warn' | 'alert'
}

export interface Scene {
  road: Road
  actors: Actor[]
  fx: Fx[]
  /** Camera: follow the ego car, or a fixed centre. `size` is the view width in metres. */
  camera: { follow?: boolean; x?: number; y?: number; size: number; lead?: number }
  night?: boolean
  dusk?: boolean
  hud: HudMsg[]
  /** Converts ego movement (metres per unit of t) into a km/h reading. */
  kmh: number
  /** Where steps 2 and 3 of the feature begin. */
  stepAt: [number, number]
  /** Live side-camera picture in the cluster (Blind View Monitor). */
  feed?: [number, number]
}

// Lane centres.
const K = -5.25 // our kerb-side lane
const F = -1.75 // our fast lane
const O = 1.75 // oncoming lane next to the median

const CAR_COLORS = ['#8a93a3', '#d9dde3', '#4b5563', '#9a3b3b', '#2f4f7a', '#c8b89a', '#5c6b5d']
const car = (id: string, keys: Key[], i = 0, kind: Kind = 'car', lights = false): Actor => ({
  id,
  kind,
  color: CAR_COLORS[i % CAR_COLORS.length],
  keys,
  lights,
})
const ego = (keys: Key[], lights = false): Actor => ({ id: 'ego', kind: 'ego', keys, lights })

/** A four-lane divided city road (two lanes each way). */
const divided = (extra: Partial<Road> = {}): Road => ({
  left: -7,
  right: 7,
  lines: [
    { x: -3.5, kind: 'dash' },
    { x: 0, kind: 'median' },
    { x: 3.5, kind: 'dash' },
  ],
  trees: true,
  ...extra,
})

/** A two-lane road without a divider. */
const undivided = (extra: Partial<Road> = {}): Road => ({
  left: -3.5,
  right: 3.5,
  lines: [{ x: 0, kind: 'dash' }],
  trees: true,
  ...extra,
})

// Lane Following Assist runs on a curving highway; positions follow the curve.
const LFA_CURVE = { amp: 3.2, period: 140 }
export const curveOffset = (y: number, c = LFA_CURVE) => c.amp * Math.sin((2 * Math.PI * y) / c.period)
const onCurve = (x: number, y0: number, y1: number, n = 12): Key[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const y = y0 + (y1 - y0) * t
    return [t, x + curveOffset(y), y] as Key
  })

export const SCENES: Record<string, Scene> = {
  scc: {
    road: divided(),
    camera: { follow: true, size: 34, lead: 7 },
    actors: [
      ego([[0, F, 0], [0.32, F, -38], [0.48, F, -47], [0.64, F, -47], [1, F, -80]]),
      car('lead', [[0, F, -15], [0.3, F, -50], [0.42, F, -54], [0.58, F, -54], [1, F, -96]], 3),
      car('a', [[0, K, -4], [0.4, K, -30], [0.55, K, -34], [0.7, K, -34], [1, K, -62]], 1, 'auto'),
      car('b', [[0, K, -30], [0.5, K, -58], [0.65, K, -60], [1, K, -90]], 2, 'bus'),
      car('c', [[0, O, -90], [1, O, 40]], 4),
      car('d', [[0, 5.25, -60], [1, 5.25, 50]], 0),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 'lead', t0: 0.05, t1: 1, gap: true },
    ],
    hud: [
      { t0: 0, t1: 0.3, text: 'Smart Cruise · 60 km/h · gap ▮▮▮', level: 'info' },
      { t0: 0.3, t1: 0.62, text: 'Traffic stopped · holding', level: 'info' },
      { t0: 0.62, t1: 1, text: 'Resuming with traffic', level: 'info' },
    ],
    kmh: 0.65,
    stepAt: [0.3, 0.6],
  },

  fcw: {
    road: divided(),
    camera: { follow: true, size: 34, lead: 7 },
    actors: [
      ego([[0, F, 0], [0.36, F, -31], [0.55, F, -42], [0.72, F, -45.5], [1, F, -45.5]]),
      car('lead', [[0, F, -18], [0.3, F, -45], [0.44, F, -52], [1, F, -52]], 4),
      car('a', [[0, K, -8], [1, K, -40]], 1, 'auto'),
      car('b', [[0, O, -80], [1, O, 30]], 0),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 'lead', t0: 0.05, t1: 1, gap: true },
      { type: 'warn', target: 'lead', t0: 0.34, t1: 0.6, level: 'amber' },
    ],
    hud: [
      { t0: 0, t1: 0.33, text: 'Forward Collision Warning · ready', level: 'info' },
      { t0: 0.33, t1: 0.6, text: '⚠ Collision warning · brake!', level: 'warn' },
      { t0: 0.6, t1: 1, text: 'Driver braked · stopped safely', level: 'info' },
    ],
    kmh: 0.65,
    stepAt: [0.33, 0.55],
  },

  'fca-car': {
    road: divided(),
    camera: { follow: true, size: 34, lead: 7 },
    actors: [
      ego([[0, F, 0], [0.38, F, -34], [0.5, F, -41], [0.66, F, -45.4], [1, F, -45.4]]),
      car('s1', [[0, F, -52], [1, F, -52]], 2),
      car('s2', [[0, F, -59], [1, F, -59]], 1),
      car('s3', [[0, K, -46], [1, K, -46]], 5, 'auto'),
      car('s4', [[0, K, -53], [1, K, -53]], 3),
      car('o', [[0, O, -90], [1, O, 40]], 0),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 's1', t0: 0.1, t1: 1, gap: true },
      { type: 'warn', target: 's1', t0: 0.3, t1: 0.44, level: 'amber' },
      { type: 'warn', target: 's1', t0: 0.44, t1: 0.7, level: 'red' },
      { type: 'brake', t0: 0.44, t1: 0.72 },
    ],
    hud: [
      { t0: 0, t1: 0.3, text: 'Collision-Avoidance Assist · armed', level: 'info' },
      { t0: 0.3, t1: 0.44, text: '⚠ Collision warning', level: 'warn' },
      { t0: 0.44, t1: 0.75, text: '■ EMERGENCY BRAKING', level: 'alert' },
      { t0: 0.75, t1: 1, text: 'Stopped · 2 m to spare', level: 'info' },
    ],
    kmh: 0.75,
    stepAt: [0.3, 0.44],
  },

  'fca-ped': {
    road: divided({ zebra: [] }),
    camera: { follow: true, size: 32, lead: 7 },
    actors: [
      ego([[0, F, 0], [0.45, F, -36], [0.6, F, -42.3], [0.8, F, -42.3], [1, F, -62]]),
      car('bus', [[0, K, -45], [1, K, -45]], 0, 'bus'),
      { id: 'ped', kind: 'ped', color: '#f59e0b', keys: [[0, -6.4, -52.5], [0.25, -6.4, -52.5], [0.55, -2.2, -52.5], [0.8, 1.2, -52.5], [1, 4, -52.5]] },
      car('o', [[0, O, -90], [1, O, 30]], 2),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 'ped', t0: 0.3, t1: 0.8 },
      { type: 'warn', target: 'ped', t0: 0.36, t1: 0.46, level: 'amber' },
      { type: 'warn', target: 'ped', t0: 0.46, t1: 0.7, level: 'red' },
      { type: 'brake', t0: 0.46, t1: 0.66 },
    ],
    hud: [
      { t0: 0, t1: 0.35, text: 'Watching for pedestrians', level: 'info' },
      { t0: 0.35, t1: 0.46, text: '⚠ Pedestrian ahead', level: 'warn' },
      { t0: 0.46, t1: 0.7, text: '■ EMERGENCY BRAKING', level: 'alert' },
      { t0: 0.7, t1: 1, text: 'Pedestrian clear · continue', level: 'info' },
    ],
    kmh: 0.6,
    stepAt: [0.34, 0.46],
  },

  'fca-cyc': {
    road: divided(),
    camera: { follow: true, size: 32, lead: 7 },
    actors: [
      ego([[0, K, 0], [0.4, K, -34], [0.6, K, -43], [1, K, -52]]),
      { id: 'cyc', kind: 'cyclist', color: '#22c55e', keys: [[0, -5.6, -45], [1, -5.6, -60]] },
      car('a', [[0, F, -6], [1, F, -70]], 3),
      car('b', [[0, O, -80], [1, O, 30]], 1),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 'cyc', t0: 0.1, t1: 1, gap: true },
      { type: 'warn', target: 'cyc', t0: 0.32, t1: 0.42, level: 'amber' },
      { type: 'warn', target: 'cyc', t0: 0.42, t1: 0.58, level: 'red' },
      { type: 'brake', t0: 0.42, t1: 0.58 },
    ],
    hud: [
      { t0: 0, t1: 0.32, text: 'Cyclist detected ahead', level: 'info' },
      { t0: 0.32, t1: 0.42, text: '⚠ Cyclist · slow down', level: 'warn' },
      { t0: 0.42, t1: 0.6, text: '■ BRAKING FOR CYCLIST', level: 'alert' },
      { t0: 0.6, t1: 1, text: 'Following at a safe distance', level: 'info' },
    ],
    kmh: 0.65,
    stepAt: [0.3, 0.45],
  },

  bcw: {
    road: divided(),
    camera: { follow: true, size: 32, lead: 4 },
    actors: [
      ego([[0, K, 0], [0.75, K, -60], [1, F, -82]]),
      car('bs', [[0, F, 10], [0.3, F, -20], [0.62, F, -46], [0.8, F, -70], [1, F, -100]], 4),
      car('a', [[0, K, -16], [1, K, -98]], 1),
      car('o', [[0, O, -80], [1, O, 40]], 2),
    ],
    fx: [
      { type: 'zone', side: 'R', t0: 0, t1: 1, hot: [0.2, 0.72] },
      { type: 'zone', side: 'L', t0: 0, t1: 1 },
      { type: 'blink', side: 'R', t0: 0.4, t1: 0.95 },
      { type: 'warn', target: 'bs', t0: 0.4, t1: 0.66, level: 'amber' },
    ],
    hud: [
      { t0: 0, t1: 0.4, text: 'Blind spot: vehicle on the right', level: 'info' },
      { t0: 0.4, t1: 0.7, text: '⚠ Blind-spot warning · right', level: 'warn' },
      { t0: 0.7, t1: 1, text: 'Lane clear · changing lanes', level: 'info' },
    ],
    kmh: 0.5,
    stepAt: [0.4, 0.72],
  },

  bvm: {
    road: divided(),
    camera: { follow: true, size: 32, lead: 4 },
    actors: [
      ego([[0, F, 0], [0.72, F, -44], [1, K, -64]]),
      { id: 'sc', kind: 'scooter', color: '#f43f5e', keys: [[0, -4.7, 8], [0.62, -4.7, -36], [1, -4.7, -82]] },
      car('a', [[0, F, -16], [1, F, -80]], 3),
      car('o', [[0, O, -80], [1, O, 40]], 1),
    ],
    fx: [
      { type: 'blink', side: 'L', t0: 0.18, t1: 0.95 },
      { type: 'zone', side: 'L', t0: 0.18, t1: 0.75, hot: [0.2, 0.62] },
    ],
    hud: [
      { t0: 0, t1: 0.18, text: 'Indicate to see the side camera', level: 'info' },
      { t0: 0.18, t1: 0.62, text: '◀ Left camera · scooter beside you', level: 'warn' },
      { t0: 0.62, t1: 1, text: '◀ Left camera · clear', level: 'info' },
    ],
    kmh: 0.45,
    stepAt: [0.18, 0.5],
    feed: [0.18, 0.78],
  },

  cam360: {
    road: { left: -7.2, right: 5, lines: [{ x: 0.6, kind: 'dash' }], trees: true },
    camera: { x: -3.4, y: -8, size: 28 },
    actors: [
      ego([[0, -2.6, -2, 0], [0.28, -2.6, -16.5, 0], [0.34, -2.6, -16.5, 0], [0.52, -3.5, -12, 28], [0.72, -5.4, -8.4, 12], [0.84, -5.9, -7.6, 0], [1, -5.9, -7.7, 0]]),
      car('front', [[0, -5.9, -14.2, 0], [1, -5.9, -14.2, 0]], 1),
      car('rear', [[0, -5.9, -1.2, 0], [1, -5.9, -1.2, 0]], 2, 'suv'),
      car('o', [[0, 2.8, -40], [1, 2.8, 30]], 4),
    ],
    fx: [{ type: 'cams', t0: 0.05, t1: 1 }],
    hud: [
      { t0: 0, t1: 0.3, text: 'Surround view · R gear for 360°', level: 'info' },
      { t0: 0.3, t1: 0.84, text: '360° view · front 1.1 m · rear 0.6 m', level: 'warn' },
      { t0: 0.84, t1: 1, text: 'Parked · perfectly centred', level: 'info' },
    ],
    kmh: 0.25,
    stepAt: [0.3, 0.6],
  },

  pcar: {
    road: { floor: 'concrete', bays: [{ x0: -9, x1: 9, y0: -3, y1: 9, w: 3 }], pillars: [[0.3, 8.6]] },
    camera: { x: 0, y: 3, size: 24 },
    actors: [
      ego([[0, 0, -4, 0], [0.48, 0, 3.2, 0], [0.58, 0, 4.4, 0], [1, 0, 4.4, 0]]),
      car('l', [[0, -3, 3, 0], [1, -3, 3, 0]], 0, 'suv'),
      car('r', [[0, 6, 3.4, 0], [1, 6, 3.4, 0]], 3),
    ],
    fx: [
      { type: 'sonar', t0: 0.05, t1: 1, levels: [[0, 0], [0.2, 1], [0.36, 2], [0.48, 3]] },
      { type: 'brake', t0: 0.52, t1: 0.75 },
      { type: 'warn', t0: 0.48, t1: 0.75, level: 'red' },
    ],
    hud: [
      { t0: 0, t1: 0.2, text: 'Reversing · rear sensors on', level: 'info' },
      { t0: 0.2, t1: 0.5, text: '⚠ Obstacle behind · 1.2 m', level: 'warn' },
      { t0: 0.5, t1: 0.78, text: '■ PARKING BRAKE ASSIST', level: 'alert' },
      { t0: 0.78, t1: 1, text: 'Stopped · 40 cm from pillar', level: 'info' },
    ],
    kmh: 0.08,
    stepAt: [0.2, 0.5],
  },

  rccw: {
    road: { floor: 'asphalt', bays: [{ x0: -12, x1: 12, y0: -5.5, y1: 0, w: 3 }] },
    camera: { x: 0, y: 1, size: 30 },
    actors: [
      ego([[0, 0, -2.8, 0], [0.32, 0, 0.4, 0], [0.76, 0, 0.4, 0], [0.9, 1.2, 3.4, -35], [1, 3, 4.6, -70]]),
      car('van', [[0, -3, -2.6, 0], [1, -3, -2.6, 0]], 1, 'truck'),
      car('n', [[0, 3, -2.6, 0], [1, 3, -2.6, 0]], 2, 'suv'),
      car('x', [[0, -40, 4.5], [0.75, 22, 4.5], [1, 42, 4.5]], 4),
    ],
    fx: [
      { type: 'cross', t0: 0.05, t1: 0.9, hot: [0.25, 0.68] },
      { type: 'warn', target: 'x', t0: 0.28, t1: 0.62, level: 'amber' },
    ],
    hud: [
      { t0: 0, t1: 0.25, text: 'Reversing · watching both sides', level: 'info' },
      { t0: 0.25, t1: 0.68, text: '⚠ Cross traffic from the left', level: 'warn' },
      { t0: 0.68, t1: 1, text: 'Clear · reverse out', level: 'info' },
    ],
    kmh: 0.12,
    stepAt: [0.25, 0.4],
  },

  sew: {
    road: { left: -7, right: 4, lines: [{ x: -3.6, kind: 'solid' }, { x: 0.5, kind: 'dash' }], trees: true },
    camera: { x: -2.5, y: -2, size: 26 },
    actors: [
      ego([[0, -5.2, 0, 0], [1, -5.2, 0, 0]]),
      car('p', [[0, -5.2, -7, 0], [1, -5.2, -7, 0]], 2),
      { id: 'sc', kind: 'scooter', color: '#f43f5e', keys: [[0, -2.5, 34], [0.18, -2.5, 30], [0.62, -2.5, -28], [1, -2.5, -60]] },
      car('o', [[0, 2.2, -40], [1, 2.2, 40]], 3),
    ],
    fx: [
      { type: 'door', keys: [[0, 0], [0.3, 0], [0.36, 0.22], [0.42, 0], [0.7, 0], [0.86, 1], [1, 1]] },
      { type: 'zone', side: 'R', t0: 0.1, t1: 0.7, hot: [0.24, 0.6] },
      { type: 'warn', target: 'sc', t0: 0.32, t1: 0.58, level: 'red' },
    ],
    hud: [
      { t0: 0, t1: 0.3, text: 'Parked · watching behind', level: 'info' },
      { t0: 0.3, t1: 0.62, text: '■ SAFE EXIT: vehicle approaching', level: 'alert' },
      { t0: 0.62, t1: 1, text: 'Clear · safe to open the door', level: 'info' },
    ],
    kmh: 0,
    stepAt: [0.25, 0.62],
  },

  lvda: {
    road: divided({ stopLine: { y: -10, x0: -7, x1: 0 }, signal: { x: -8.4, y: -10.5, greenAt: 0.25 }, zebra: [-13] }),
    camera: { x: -2, y: -10, size: 34 },
    actors: [
      ego([[0, F, -1.3], [0.62, F, -1.3], [1, F, -26]]),
      car('lead', [[0, F, -7.9], [0.3, F, -7.9], [0.58, F, -26], [1, F, -60]], 3),
      car('a', [[0, K, -7.9], [0.28, K, -7.9], [0.5, K, -30], [1, K, -70]], 0, 'auto'),
      car('b', [[0, K, -1.5], [0.32, K, -1.5], [0.7, K, -26], [1, K, -50]], 2),
    ],
    fx: [
      { type: 'lock', target: 'lead', t0: 0, t1: 0.6, gap: true },
      { type: 'warn', target: 'lead', t0: 0.44, t1: 0.62, level: 'amber' },
    ],
    hud: [
      { t0: 0, t1: 0.3, text: 'Stopped behind a vehicle', level: 'info' },
      { t0: 0.3, t1: 0.44, text: 'Vehicle ahead moving…', level: 'info' },
      { t0: 0.44, t1: 0.64, text: '▲ Leading vehicle has departed', level: 'warn' },
      { t0: 0.64, t1: 1, text: 'On the move', level: 'info' },
    ],
    kmh: 0.5,
    stepAt: [0.28, 0.44],
  },

  bca: {
    road: divided(),
    camera: { follow: true, size: 32, lead: 4 },
    actors: [
      ego([[0, K, 0], [0.4, K, -34], [0.5, -4.2, -42], [0.64, K, -53], [1, K, -82]]),
      car('bs', [[0, F, 8], [0.5, F, -40], [1, F, -100]], 3),
      car('a', [[0, K, -20], [1, K, -104]], 1),
      car('o', [[0, O, -80], [1, O, 40]], 2),
    ],
    fx: [
      { type: 'zone', side: 'R', t0: 0, t1: 1, hot: [0.28, 0.62] },
      { type: 'blink', side: 'R', t0: 0.36, t1: 0.6 },
      { type: 'warn', target: 'bs', t0: 0.4, t1: 0.6, level: 'red' },
      { type: 'nudge', t0: 0.46, t1: 0.64, dir: 'L' },
    ],
    hud: [
      { t0: 0, t1: 0.4, text: 'Blind-spot assist · active', level: 'info' },
      { t0: 0.4, t1: 0.64, text: '■ Blind-spot collision avoidance', level: 'alert' },
      { t0: 0.64, t1: 1, text: 'Back in lane', level: 'info' },
    ],
    kmh: 0.5,
    stepAt: [0.36, 0.46],
  },

  rcca: {
    road: { floor: 'asphalt', bays: [{ x0: -12, x1: 12, y0: -5.5, y1: 0, w: 3 }] },
    camera: { x: 0, y: 1, size: 30 },
    actors: [
      ego([[0, 0, -2.8, 0], [0.3, 0, 0, 0], [0.44, 0, 1.1, 0], [0.8, 0, 1.1, 0], [0.92, 1.4, 3.6, -38], [1, 3, 4.6, -70]]),
      car('van', [[0, -3, -2.6, 0], [1, -3, -2.6, 0]], 1, 'truck'),
      car('n', [[0, 3, -2.6, 0], [1, 3, -2.6, 0]], 2, 'suv'),
      car('x', [[0, -38, 5.2], [0.8, 22, 5.2], [1, 42, 5.2]], 0),
    ],
    fx: [
      { type: 'cross', t0: 0.05, t1: 0.92, hot: [0.22, 0.72] },
      { type: 'warn', target: 'x', t0: 0.25, t1: 0.65, level: 'red' },
      { type: 'brake', t0: 0.38, t1: 0.6 },
    ],
    hud: [
      { t0: 0, t1: 0.25, text: 'Reversing · cross-traffic assist on', level: 'info' },
      { t0: 0.25, t1: 0.38, text: '⚠ Cross traffic from the left', level: 'warn' },
      { t0: 0.38, t1: 0.7, text: '■ REAR CROSS-TRAFFIC BRAKING', level: 'alert' },
      { t0: 0.7, t1: 1, text: 'Clear · reverse out', level: 'info' },
    ],
    kmh: 0.12,
    stepAt: [0.25, 0.38],
  },

  'fca-jt': {
    road: undivided({ cross: { y: -30, half: 3.5 }, zebra: [-37, -23] }),
    camera: { x: 1, y: -27, size: 34 },
    actors: [
      ego([[0, F, 0], [0.3, F, -22], [0.42, -1.1, -26], [0.46, -0.9, -26.6], [0.66, -0.9, -26.6], [0.8, 3, -31.2], [1, 20, -31.75]]),
      car('on', [[0, O, -78], [0.36, O, -44], [0.56, O, -26], [0.72, O, 6], [1, O, 30]], 4),
      car('c', [[0, -24, -28.25], [1, -40, -28.25]], 1, 'auto'),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 0.85 },
      { type: 'blink', side: 'R', t0: 0.1, t1: 0.85 },
      { type: 'lock', target: 'on', t0: 0.2, t1: 0.66 },
      { type: 'warn', target: 'on', t0: 0.36, t1: 0.62, level: 'red' },
      { type: 'brake', t0: 0.4, t1: 0.6 },
    ],
    hud: [
      { t0: 0, t1: 0.36, text: 'Turning right · junction assist on', level: 'info' },
      { t0: 0.36, t1: 0.64, text: '■ ONCOMING VEHICLE · BRAKING', level: 'alert' },
      { t0: 0.64, t1: 1, text: 'Clear · completing the turn', level: 'info' },
    ],
    kmh: 0.35,
    stepAt: [0.3, 0.4],
  },

  'fca-do': {
    road: undivided(),
    camera: { follow: true, size: 36, lead: 9 },
    actors: [
      ego([[0, F, 0], [0.4, F, -30], [0.58, F, -36], [0.7, F, -37.5], [1, F, -52]]),
      car('ov', [[0, O, -100], [0.25, O, -76], [0.42, -1.2, -58], [0.58, O, -46], [0.8, O, -10], [1, O, 20]], 3),
      car('tr', [[0, O, -84], [1, O, -24]], 1, 'truck'),
    ],
    fx: [
      { type: 'radar', t0: 0, t1: 1 },
      { type: 'lock', target: 'ov', t0: 0.25, t1: 0.6 },
      { type: 'warn', target: 'ov', t0: 0.32, t1: 0.42, level: 'amber' },
      { type: 'warn', target: 'ov', t0: 0.42, t1: 0.58, level: 'red' },
      { type: 'brake', t0: 0.42, t1: 0.62 },
    ],
    hud: [
      { t0: 0, t1: 0.32, text: 'Undivided road · watching ahead', level: 'info' },
      { t0: 0.32, t1: 0.42, text: '⚠ Oncoming vehicle in your lane', level: 'warn' },
      { t0: 0.42, t1: 0.64, text: '■ HEAD-ON AVOIDANCE BRAKING', level: 'alert' },
      { t0: 0.64, t1: 1, text: 'Road clear', level: 'info' },
    ],
    kmh: 0.65,
    stepAt: [0.3, 0.42],
  },

  lfa: {
    road: { ...divided({ curve: LFA_CURVE }), trees: true },
    camera: { follow: true, size: 40, lead: 8 },
    actors: [
      ego(onCurve(K, 0, -120)),
      { ...car('lead', onCurve(K, -26, -146), 3) },
      { ...car('a', onCurve(F, -4, -150), 1) },
      { ...car('o', onCurve(4.8, -150, 30), 2) },
    ],
    fx: [
      { type: 'center', t0: 0.12, t1: 1 },
      { type: 'radar', t0: 0, t1: 1 },
    ],
    hud: [
      { t0: 0, t1: 0.12, text: 'Lane Following Assist · ready', level: 'info' },
      { t0: 0.12, t1: 1, text: '⟨ ⟩ Lane following · 90 km/h', level: 'info' },
    ],
    kmh: 0.75,
    stepAt: [0.12, 0.4],
  },

  hba: {
    road: undivided(),
    night: true,
    camera: { follow: true, size: 40, lead: 10 },
    actors: [
      ego([[0, F, 0], [1, F, -90]], true),
      car('on', [[0, O, -120], [0.32, O, -70], [0.62, O, -40], [0.75, O, -30], [1, O, 10]], 0, 'car', true),
    ],
    fx: [{ type: 'beam', keys: [[0, 'high'], [0.3, 'low'], [0.72, 'high']] }],
    hud: [
      { t0: 0, t1: 0.3, text: '◉ High beam · auto', level: 'info' },
      { t0: 0.3, t1: 0.72, text: '◎ Low beam · oncoming vehicle', level: 'warn' },
      { t0: 0.72, t1: 1, text: '◉ High beam restored', level: 'info' },
    ],
    kmh: 0.6,
    stepAt: [0.3, 0.72],
  },

  daw: {
    road: divided(),
    dusk: true,
    camera: { follow: true, size: 40, lead: 8 },
    actors: [
      ego([
        [0, K, 0], [0.2, K, -24], [0.3, -4.5, -36], [0.4, -5.8, -48], [0.5, -4.4, -60],
        [0.6, -5.9, -72], [0.7, -4.6, -84], [0.8, K, -96], [1, K, -120],
      ]),
      car('a', [[0, F, -10], [1, F, -150]], 2),
      car('o', [[0, O, -140], [1, O, 40]], 1),
    ],
    fx: [{ type: 'trail', t0: 0.15, t1: 1 }],
    hud: [
      { t0: 0, t1: 0.3, text: 'Attention level ▮▮▮▮▮ · 2 h 40 min', level: 'info' },
      { t0: 0.3, t1: 0.55, text: 'Attention level ▮▮▯▯▯', level: 'warn' },
      { t0: 0.55, t1: 1, text: '☕ Consider taking a break', level: 'alert' },
    ],
    kmh: 0.8,
    stepAt: [0.25, 0.55],
  },

  ldw: {
    road: divided(),
    camera: { follow: true, size: 32, lead: 7 },
    actors: [
      ego([[0, K, 0], [0.3, K, -24], [0.48, -3.6, -40], [0.68, K, -58], [1, K, -86]]),
      car('a', [[0, F, 12], [1, F, -70]], 2),
      car('o', [[0, O, -80], [1, O, 40]], 1),
    ],
    fx: [{ type: 'lane', x: -3.5, t0: 0.36, t1: 0.6 }],
    hud: [
      { t0: 0, t1: 0.36, text: 'Lane lines detected', level: 'info' },
      { t0: 0.36, t1: 0.6, text: '⚠ Lane departure · right', level: 'warn' },
      { t0: 0.6, t1: 1, text: 'Back in lane', level: 'info' },
    ],
    kmh: 0.6,
    stepAt: [0.34, 0.6],
  },

  lka: {
    road: divided(),
    camera: { follow: true, size: 32, lead: 7 },
    actors: [
      ego([[0, K, 0], [0.3, K, -24], [0.46, -4.25, -38], [0.62, K, -52], [1, K, -84]]),
      car('a', [[0, F, 14], [1, F, -66]], 3),
      car('o', [[0, O, -80], [1, O, 40]], 1),
    ],
    fx: [
      { type: 'lane', x: -3.5, t0: 0.38, t1: 0.56 },
      { type: 'nudge', t0: 0.4, t1: 0.6, dir: 'L' },
    ],
    hud: [
      { t0: 0, t1: 0.38, text: 'Lane Keeping Assist · active', level: 'info' },
      { t0: 0.38, t1: 0.6, text: '↶ Steering correction', level: 'warn' },
      { t0: 0.6, t1: 1, text: 'Back in lane', level: 'info' },
    ],
    kmh: 0.6,
    stepAt: [0.36, 0.5],
  },
}
