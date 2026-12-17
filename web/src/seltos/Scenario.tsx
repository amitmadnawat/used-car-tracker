// Draws one scene from scenes.ts at time t (0–1) as an SVG "reference picture":
// a top-down road with the Seltos, other traffic and the ADAS effects.
// The parent decides what t is (scroll position, or a looping clock).

import { useId } from 'react'
import { curveOffset, type Actor, type Fx, type Key, type Kind, type Scene } from './scenes'

// ----------------------------------------------------------------- motion

/** Smooth curve through the keyframes for one coordinate (monotone cubic, no overshoot). */
function smooth(ts: number[], vs: number[], t: number): number {
  const n = ts.length
  if (n === 1 || t <= ts[0]) return vs[0]
  if (t >= ts[n - 1]) return vs[n - 1]
  // Slopes between keys, then tangents at each key (Fritsch–Carlson).
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i] || 1e-6))
  const m: number[] = [d[0]]
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  m.push(d[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
    } else {
      const a = m[i] / d[i]
      const b = m[i + 1] / d[i]
      const s = a * a + b * b
      if (s > 9) {
        const k = 3 / Math.sqrt(s)
        m[i] = k * a * d[i]
        m[i + 1] = k * b * d[i]
      }
    }
  }
  let i = 0
  while (t > ts[i + 1]) i++
  const h = ts[i + 1] - ts[i]
  const u = (t - ts[i]) / h
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h * m[i + 1]
}

const xy = (keys: Key[], t: number) => ({
  x: smooth(keys.map((k) => k[0]), keys.map((k) => k[1]), t),
  y: smooth(keys.map((k) => k[0]), keys.map((k) => k[2]), t),
})

/** Position and heading of an actor at time t. */
export function pose(a: Actor, t: number): { x: number; y: number; rot: number } {
  const p = xy(a.keys, t)
  if (a.keys.some((k) => k[3] !== undefined)) {
    // Explicit rotations: blend between keys (used for reversing).
    const rots = a.keys.map((k, i) => k[3] ?? a.keys.slice(0, i).reverse().find((q) => q[3] !== undefined)?.[3] ?? 0)
    return { ...p, rot: smooth(a.keys.map((k) => k[0]), rots, t) }
  }
  // Otherwise face the direction of travel (look back/ahead if standing still).
  for (const e of [0.01, 0.04, 0.12, 0.3, 1]) {
    const a0 = xy(a.keys, Math.max(0, t - e))
    const a1 = xy(a.keys, Math.min(1, t + e))
    const dx = a1.x - a0.x
    const dy = a1.y - a0.y
    if (Math.hypot(dx, dy) > 0.05) return { ...p, rot: (Math.atan2(dx, -dy) * 180) / Math.PI }
  }
  return { ...p, rot: 0 }
}

/** Speed in metres per unit of t. */
function speed(a: Actor, t: number) {
  const e = 0.006
  const p0 = xy(a.keys, Math.max(0, t - e))
  const p1 = xy(a.keys, Math.min(1, t + e))
  return Math.hypot(p1.x - p0.x, p1.y - p0.y) / (Math.min(1, t + e) - Math.max(0, t - e))
}

const on = (t: number, t0: number, t1: number) => t >= t0 && t <= t1
/** 0 → 1 → 0 envelope for fading effects in and out. */
const fade = (t: number, t0: number, t1: number, edge = 0.03) =>
  t < t0 || t > t1 ? 0 : Math.min(1, (t - t0) / edge, (t1 - t) / edge)

// ----------------------------------------------------------------- sprites

const SIZE: Record<Kind, [number, number]> = {
  ego: [1.8, 4.4],
  car: [1.75, 4.0],
  suv: [1.85, 4.5],
  truck: [2.4, 7.4],
  bus: [2.6, 11],
  auto: [1.35, 2.7],
  scooter: [0.7, 1.8],
  cyclist: [0.55, 1.7],
  ped: [0.6, 0.4],
}

function Sprite({ kind, color = "#8a93a3", braking, lights }: { kind: Kind; color?: string; braking: number; lights?: boolean }) {
  const [w, l] = SIZE[kind]
  const hw = w / 2
  const hl = l / 2
  const brake = <rect x={-hw + 0.15} y={hl - 0.18} width={w - 0.3} height={0.14} rx={0.07} fill="#ff2a3d" opacity={0.35 + braking * 0.65} />
  const heads = lights && (
    <g className="sc-heads">
      <circle cx={-hw + 0.35} cy={-hl + 0.1} r={0.32} fill="#fff6d6" />
      <circle cx={hw - 0.35} cy={-hl + 0.1} r={0.32} fill="#fff6d6" />
    </g>
  )
  switch (kind) {
    case 'ego':
      return (
        <g>
          {braking > 0.2 && <rect x={-hw - 0.3} y={hl - 0.2} width={w + 0.6} height={1.6} rx={0.6} fill="url(#brakeGlow)" opacity={braking} />}
          <rect x={-hw - 0.08} y={-hl - 0.08} width={w + 0.16} height={l + 0.16} rx={0.6} className="sc-ego-halo" />
          <rect x={-hw} y={-hl} width={w} height={l} rx={0.55} className="sc-ego-body" />
          {/* Bonnet crease lines, windscreen, panoramic roof, rear glass. */}
          <path d={`M${-hw + 0.35} ${-hl + 0.4} L${-hw + 0.45} ${-0.95} M${hw - 0.35} ${-hl + 0.4} L${hw - 0.45} ${-0.95}`} className="sc-ego-crease" />
          <path d={`M${-hw + 0.18} -0.9 Q0 -1.25 ${hw - 0.18} -0.9 L${hw - 0.24} -0.1 L${-hw + 0.24} -0.1 Z`} className="sc-glass" />
          <rect x={-hw + 0.28} y={0} width={w - 0.56} height={1.25} rx={0.18} className="sc-roof" />
          <path d={`M${-hw + 0.26} 1.4 L${hw - 0.26} 1.4 L${hw - 0.36} 1.85 Q0 1.98 ${-hw + 0.36} 1.85 Z`} className="sc-glass" />
          <rect x={-hw - 0.22} y={-0.95} width={0.24} height={0.32} rx={0.08} className="sc-ego-body" />
          <rect x={hw - 0.02} y={-0.95} width={0.24} height={0.32} rx={0.08} className="sc-ego-body" />
          {/* Star Map LED light bar and vertical headlamps. */}
          <rect x={-hw + 0.12} y={-hl + 0.02} width={w - 0.24} height={0.09} rx={0.04} className="sc-led" />
          <rect x={-hw + 0.06} y={-hl + 0.05} width={0.16} height={0.6} rx={0.06} className="sc-led" />
          <rect x={hw - 0.22} y={-hl + 0.05} width={0.16} height={0.6} rx={0.06} className="sc-led" />
          <rect x={-hw + 0.1} y={hl - 0.12} width={w - 0.2} height={0.08} rx={0.04} fill="#ff2a3d" opacity={0.55 + braking * 0.45} />
          {heads}
        </g>
      )
    case 'bus':
      return (
        <g>
          <rect x={-hw} y={-hl} width={w} height={l} rx={0.35} fill={kind === 'bus' ? '#2b6f6a' : color} />
          <rect x={-hw + 0.2} y={-hl + 0.2} width={w - 0.4} height={0.8} rx={0.2} className="sc-glass" />
          <rect x={-0.6} y={-2.5} width={1.2} height={1.6} rx={0.2} fill="#d7e3e1" opacity={0.7} />
          <rect x={-0.6} y={1.2} width={1.2} height={1.6} rx={0.2} fill="#d7e3e1" opacity={0.7} />
          <rect x={-hw + 0.1} y={-hl + 3} width={w - 0.2} height={0.12} fill="#f2c94c" opacity={0.85} />
          {brake}
          {heads}
        </g>
      )
    case 'truck':
      return (
        <g>
          <rect x={-hw} y={-hl} width={w} height={2.1} rx={0.3} fill={color} />
          <rect x={-hw + 0.15} y={-hl + 0.15} width={w - 0.3} height={0.6} rx={0.15} className="sc-glass" />
          <rect x={-hw - 0.05} y={-hl + 2.3} width={w + 0.1} height={l - 2.3} rx={0.2} fill="#c9a227" />
          <path d={`M${-hw + 0.3} ${-hl + 2.8} H${hw - 0.3} M${-hw + 0.3} ${-hl + 4} H${hw - 0.3} M${-hw + 0.3} ${-hl + 5.2} H${hw - 0.3}`} stroke="#00000033" strokeWidth={0.1} />
          {brake}
          {heads}
        </g>
      )
    case 'auto':
      return (
        <g>
          <path d={`M0 ${-hl} Q${hw} ${-hl + 0.3} ${hw} 0 L${hw} ${hl - 0.1} L${-hw} ${hl - 0.1} L${-hw} 0 Q${-hw} ${-hl + 0.3} 0 ${-hl}`} fill="#1f8a4c" />
          <rect x={-hw + 0.05} y={-0.5} width={w - 0.1} height={1.6} rx={0.3} fill="#141414" />
          <rect x={-hw + 0.1} y={-hl + 0.35} width={w - 0.2} height={0.4} rx={0.1} fill="#f4c20d" />
          {brake}
        </g>
      )
    case 'scooter':
      return (
        <g>
          <rect x={-0.18} y={-hl} width={0.36} height={l} rx={0.18} fill="#1d1f24" />
          <rect x={-hw} y={-0.6} width={w} height={1.3} rx={0.3} fill={color} />
          <circle cx={0} cy={0.05} r={0.3} fill="#f8fafc" stroke="#111" strokeWidth={0.05} />
          <rect x={-0.45} y={-0.75} width={0.9} height={0.1} rx={0.05} fill="#111" />
          {lights && <circle cx={0} cy={-hl} r={0.25} fill="#fff6d6" />}
        </g>
      )
    case 'cyclist':
      return (
        <g transform="scale(1.35)">
          <circle r={1.5} className="sc-vru" />
          <line x1={0} y1={-hl} x2={0} y2={hl} stroke="#111" strokeWidth={0.12} strokeLinecap="round" />
          <ellipse cx={0} cy={0} rx={0.32} ry={0.22} fill={color} />
          <circle cx={0} cy={-0.05} r={0.17} fill="#fbbf24" />
          <rect x={-0.35} y={-0.62} width={0.7} height={0.08} rx={0.04} fill="#111" />
        </g>
      )
    case 'ped':
      // People are tiny from above, so draw them larger with a halo.
      return (
        <g transform="scale(1.8)">
          <circle r={0.9} className="sc-vru" />
          <ellipse cx={0} cy={0} rx={0.34} ry={0.2} fill={color} />
          <circle cx={0} cy={0} r={0.15} fill="#3b2a20" />
        </g>
      )
    default:
      // car and suv
      return (
        <g>
          <rect x={-hw} y={-hl} width={w} height={l} rx={0.5} fill={color} />
          <path d={`M${-hw + 0.18} -0.75 Q0 -1.05 ${hw - 0.18} -0.75 L${hw - 0.24} -0.05 L${-hw + 0.24} -0.05 Z`} className="sc-glass" />
          <rect x={-hw + 0.25} y={0.05} width={w - 0.5} height={1.05} rx={0.15} fill="#ffffff" opacity={0.12} />
          <path d={`M${-hw + 0.24} 1.25 L${hw - 0.24} 1.25 L${hw - 0.34} 1.6 L${-hw + 0.34} 1.6 Z`} className="sc-glass" />
          {brake}
          {heads}
        </g>
      )
  }
}

// ----------------------------------------------------------------- the scene

export function Scenario({ scene, t, className }: { scene: Scene; t: number; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const egoActor = scene.actors.find((a) => a.id === 'ego')!
  const E = pose(egoActor, t)
  const cam = scene.camera
  const S = cam.size
  const cx = cam.follow ? (scene.road.curve ? E.x + 1 : (cam.x ?? -1.2)) : cam.x!
  const cy = cam.follow ? E.y - (cam.lead ?? 6) : cam.y!
  const vb = `${cx - S / 2} ${cy - S / 2} ${S} ${S}`
  const y0 = cy - S
  const y1 = cy + S
  const road = scene.road
  const off = (y: number) => (road.curve ? curveOffset(y, road.curve) : 0)
  // Polyline along the road at lateral position x (follows the curve if any).
  const along = (x: number) => {
    const pts: string[] = []
    for (let y = Math.floor(y0 / 2) * 2; y <= y1; y += 2) pts.push(`${(x + off(y)).toFixed(2)},${y}`)
    return pts.join(' ')
  }

  const egoSpeed = speed(egoActor, t)
  const egoBraking = (() => {
    if (scene.fx.some((f) => f.type === 'brake' && on(t, f.t0, f.t1))) return 1
    const before = speed(egoActor, Math.max(0, t - 0.02))
    if (egoSpeed < 1) return 0.8
    return before - egoSpeed > 3 ? 0.8 : 0
  })()

  const posesById = new Map(scene.actors.map((a) => [a.id, pose(a, t)]))
  const mph = Math.round(egoSpeed * scene.kmh)
  const night = !!scene.night

  return (
    <svg viewBox={vb} className={`scenario ${night ? 'is-night' : ''} ${scene.dusk ? 'is-dusk' : ''} ${className ?? ''}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="brakeGlow">
          <stop offset="0" stopColor="#ff2a3d" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ff2a3d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`radar${uid}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="var(--sc-sensor)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--sc-sensor)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`beam${uid}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#fff3c4" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff3c4" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`fan${uid}`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(18)">
          <stop offset="0" stopColor="var(--sc-sensor)" stopOpacity="0.5" />
          <stop offset="1" stopColor="var(--sc-sensor)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`fanHot${uid}`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(18)">
          <stop offset="0" stopColor="var(--sc-amber)" stopOpacity="0.7" />
          <stop offset="1" stopColor="var(--sc-amber)" stopOpacity="0" />
        </radialGradient>
        <pattern id={`grid${uid}`} width="2" height="2" patternUnits="userSpaceOnUse">
          <path d="M2 0H0V2" fill="none" stroke="var(--sc-sensor)" strokeOpacity="0.25" strokeWidth="0.05" />
        </pattern>
      </defs>

      {/* Ground */}
      <rect x={cx - S} y={y0} width={S * 2} height={S * 2} className={road.floor === 'concrete' ? 'sc-concrete' : road.floor === 'asphalt' ? 'sc-asphalt' : 'sc-ground'} />

      {/* Straight or curved road */}
      {road.left !== undefined && road.right !== undefined && (
        <>
          {road.curve ? (
            <polygon className="sc-footpath" points={`${along(road.left - 3)} ${along(road.right + 3).split(' ').reverse().join(' ')}`} />
          ) : (
            <rect className="sc-footpath" x={road.left - 3} y={y0} width={road.right - road.left + 6} height={S * 2} />
          )}
          {road.curve ? (
            <polygon className="sc-asphalt" points={`${along(road.left)} ${along(road.right).split(' ').reverse().join(' ')}`} />
          ) : (
            <rect className="sc-asphalt" x={road.left} y={y0} width={road.right - road.left} height={S * 2} />
          )}
          <polyline points={along(road.left + 0.25)} className="sc-line" fill="none" />
          <polyline points={along(road.right - 0.25)} className="sc-line" fill="none" />
          {road.lines?.map((ln, i) =>
            ln.kind === 'median' ? (
              road.curve ? (
                <polyline key={i} points={along(ln.x)} className="sc-median" fill="none" />
              ) : (
                <rect key={i} x={ln.x - 0.45} y={y0} width={0.9} height={S * 2} className="sc-median-r" />
              )
            ) : road.curve ? (
              <polyline key={i} points={along(ln.x)} className={ln.kind === 'dash' ? 'sc-line sc-dash' : 'sc-line'} fill="none" />
            ) : (
              <line key={i} x1={ln.x} x2={ln.x} y1={Math.floor(y0 / 8) * 8} y2={y1} className={ln.kind === 'dash' ? 'sc-line sc-dash' : 'sc-line'} />
            ),
          )}
          {road.trees &&
            [road.left - 4.5, road.right + 4.5].flatMap((tx) =>
              Array.from({ length: Math.ceil((S * 2) / 11) + 2 }, (_, i) => {
                const ty = Math.floor(y0 / 11) * 11 + i * 11 + (tx < 0 ? 0 : 5)
                return (
                  <g key={`${tx}-${ty}`} transform={`translate(${tx + off(ty)} ${ty})`}>
                    <circle r={2.3} className="sc-tree" />
                    <circle r={1.3} cx={-0.5} cy={-0.5} className="sc-tree-hi" />
                  </g>
                )
              }),
            )}
        </>
      )}

      {/* Junction */}
      {road.cross && (
        <>
          <rect className="sc-footpath" x={cx - S} y={road.cross.y - road.cross.half - 3} width={S * 2} height={road.cross.half * 2 + 6} />
          <rect className="sc-asphalt" x={cx - S} y={road.cross.y - road.cross.half} width={S * 2} height={road.cross.half * 2} />
          <rect className="sc-asphalt" x={road.left!} y={road.cross.y - road.cross.half - 3.2} width={road.right! - road.left!} height={road.cross.half * 2 + 6.4} />
          <line x1={cx - S} x2={road.left! - 3} y1={road.cross.y} y2={road.cross.y} className="sc-line sc-dash" />
          <line x1={road.right! + 3} x2={cx + S} y1={road.cross.y} y2={road.cross.y} className="sc-line sc-dash" />
        </>
      )}
      {road.zebra?.map((zy) =>
        Array.from({ length: Math.round((road.right! - road.left!) / 1.2) }, (_, i) => (
          <rect key={`${zy}-${i}`} x={road.left! + 0.3 + i * 1.2} y={zy - 1.5} width={0.6} height={3} className="sc-zebra" />
        )),
      )}
      {road.stopLine && <line x1={road.stopLine.x0} x2={road.stopLine.x1} y1={road.stopLine.y} y2={road.stopLine.y} className="sc-line" strokeWidth={0.5} />}
      {road.signal && (
        <g transform={`translate(${road.signal.x} ${road.signal.y})`}>
          <rect x={-0.7} y={-1.9} width={1.4} height={3.8} rx={0.4} fill="#111" />
          <circle cy={-1.1} r={0.45} fill={t < road.signal.greenAt ? '#ff3344' : '#3a1010'} className={t < road.signal.greenAt ? 'sc-lamp' : ''} />
          <circle cy={0} r={0.45} fill="#3a300c" />
          <circle cy={1.1} r={0.45} fill={t >= road.signal.greenAt ? '#22e07a' : '#0c2a18'} className={t >= road.signal.greenAt ? 'sc-lamp' : ''} />
        </g>
      )}

      {/* Car park */}
      {road.bays?.map((b, i) => (
        <g key={i} className="sc-bays">
          <line x1={b.x0} x2={b.x1} y1={b.y0} y2={b.y0} />
          {Array.from({ length: Math.round((b.x1 - b.x0) / b.w) + 1 }, (_, k) => (
            <line key={k} x1={b.x0 + k * b.w - b.w / 2} x2={b.x0 + k * b.w - b.w / 2} y1={b.y0} y2={b.y1} />
          ))}
        </g>
      ))}
      {road.pillars?.map(([px, py], i) => (
        <g key={i} transform={`translate(${px} ${py})`}>
          <rect x={-0.6} y={-0.6} width={1.2} height={1.2} className="sc-pillar" />
          <path d="M-0.6 0.6 L0.6 -0.6 M-0.6 0 L0 -0.6 M0 0.6 L0.6 0" stroke="#f5c518" strokeWidth={0.12} />
        </g>
      ))}

      {/* Effects drawn in the world, under the cars */}
      {scene.fx.map((f, i) => (
        <WorldFx key={i} f={f} t={t} E={E} off={off} egoActor={egoActor} />
      ))}

      {/* Effects attached to the Seltos, under it */}
      <g transform={`translate(${E.x} ${E.y}) rotate(${E.rot})`}>
        {scene.fx.map((f, i) => (
          <EgoFx key={i} f={f} t={t} uid={uid} />
        ))}
      </g>

      {/* Vehicles */}
      {scene.actors.map((a) => {
        const p = posesById.get(a.id)!
        if (Math.abs(p.y - cy) > S || Math.abs(p.x - cx) > S) return null
        const braking = a.id === 'ego' ? egoBraking : speed(a, t) < speed(a, Math.max(0, t - 0.03)) - 2 || speed(a, t) < 0.5 ? 0.8 : 0
        return (
          <g key={a.id} transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`}>
            {night && a.lights && a.id !== 'ego' && <path d="M-1 -2 L-6 -26 L6 -26 L1 -2 Z" fill={`url(#beam${uid})`} opacity={0.6} />}
            <Sprite kind={a.kind} color={a.color} braking={braking} lights={a.lights} />
          </g>
        )
      })}

      {/* Effects drawn above the cars */}
      {scene.fx.map((f, i) => (
        <TopFx key={i} f={f} t={t} poses={posesById} E={E} />
      ))}

      {/* Seltos speed tag */}
      <g transform={`translate(${E.x} ${E.y + 4.2})`} className="sc-tag">
        <rect x={-2.1} y={-0.7} width={4.2} height={1.4} rx={0.7} />
        <text y={0.42} textAnchor="middle">{mph} km/h</text>
      </g>
    </svg>
  )
}

// Effects in world coordinates (lane flashes, trails, lane centring).
function WorldFx({ f, t, E, off, egoActor }: { f: Fx; t: number; E: { x: number; y: number }; off: (y: number) => number; egoActor: Actor }) {
  if (f.type === 'lane' && on(t, f.t0, f.t1)) {
    const pts: string[] = []
    for (let y = E.y - 14; y <= E.y + 8; y += 1) pts.push(`${f.x + off(y)},${y}`)
    return <polyline points={pts.join(' ')} className="sc-lane-flash" fill="none" opacity={fade(t, f.t0, f.t1)} />
  }
  if (f.type === 'center' && on(t, f.t0, f.t1)) {
    const mk = (dx: number) => {
      const pts: string[] = []
      for (let y = E.y - 22; y <= E.y + 5; y += 1) pts.push(`${-5.25 + dx + off(y)},${y}`)
      return pts.join(' ')
    }
    return (
      <g opacity={fade(t, f.t0, f.t1)}>
        <polyline points={mk(-1.6)} className="sc-center-edge" fill="none" />
        <polyline points={mk(1.6)} className="sc-center-edge" fill="none" />
        <polyline points={mk(0)} className="sc-center-mid" fill="none" />
      </g>
    )
  }
  if (f.type === 'trail' && t > f.t0) {
    const pts: string[] = []
    for (let s = f.t0; s <= t; s += 0.01) {
      const p = pose(egoActor, s)
      pts.push(`${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    }
    return <polyline points={pts.join(' ')} className="sc-trail" fill="none" />
  }
  return null
}

// Effects in the Seltos' own frame, under the car (sensor cones, zones, beams).
function EgoFx({ f, t, uid }: { f: Fx; t: number; uid: string }) {
  switch (f.type) {
    case 'radar': {
      if (!on(t, f.t0, f.t1)) return null
      const L = 30
      const a = Math.tan((9 * Math.PI) / 180) * L
      const c = Math.tan((26 * Math.PI) / 180) * 16
      return (
        <g opacity={fade(t, f.t0, f.t1)}>
          <path d={`M0 -2.2 L${-c} ${-2.2 - 16} L${c} ${-2.2 - 16} Z`} fill={`url(#radar${uid})`} opacity={0.35} />
          <path d={`M0 -2.2 L${-a} ${-2.2 - L} L${a} ${-2.2 - L} Z`} fill={`url(#radar${uid})`} />
          <path d={`M${-a * 0.5} ${-2.2 - L * 0.5} Q0 ${-2.2 - L * 0.56} ${a * 0.5} ${-2.2 - L * 0.5}`} className="sc-sweep" />
        </g>
      )
    }
    case 'zone': {
      if (!on(t, f.t0, f.t1)) return null
      const s = f.side === 'R' ? 1 : -1
      const hot = f.hot && on(t, f.hot[0], f.hot[1])
      return (
        <path
          d={`M${s * 1.1} -0.6 L${s * 4.6} -0.6 L${s * 4.6} 8 L${s * 1.1} 4 Z`}
          className={hot ? 'sc-zone hot' : 'sc-zone'}
          opacity={fade(t, f.t0, f.t1)}
        />
      )
    }
    case 'cross': {
      if (!on(t, f.t0, f.t1)) return null
      const hot = f.hot && on(t, f.hot[0], f.hot[1])
      const fan = (s: number) => {
        const r = 18
        const a0 = (s < 0 ? 180 : 0) * (Math.PI / 180)
        const a1 = (s < 0 ? 100 : 80) * (Math.PI / 180)
        return `M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 ${s < 0 ? 0 : 1} ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`
      }
      return (
        <g opacity={fade(t, f.t0, f.t1)}>
          <path d={fan(-1)} transform="translate(-0.8 2.1)" fill={`url(#${hot ? 'fanHot' : 'fan'}${uid})`} className={hot ? 'sc-pulse' : ''} />
          <path d={fan(1)} transform="translate(0.8 2.1)" fill={`url(#fan${uid})`} />
        </g>
      )
    }
    case 'sonar': {
      if (!on(t, f.t0, f.t1)) return null
      const level = [...f.levels].reverse().find((l) => t >= l[0])?.[1] ?? 0
      const colors = ['var(--sc-good)', 'var(--sc-amber)', 'var(--sc-red)']
      // Rear arcs by default; 'side' turns them to face the left flank.
      return (
        <g transform={f.where === 'side' ? 'rotate(90) translate(0 -1.25)' : undefined}>
          {[0, 1, 2].map((i) => {
            const r = 3.4 - i * 0.9
            const lit = level >= 3 - i
            return (
              <path
                key={i}
                d={`M${-r} ${2.2} A${r} ${r * 0.8} 0 0 0 ${r} ${2.2}`}
                transform="translate(0 0.2)"
                fill="none"
                stroke={lit ? colors[2 - i] : 'var(--sc-faint)'}
                strokeWidth={0.32}
                strokeLinecap="round"
                className={lit ? 'sc-pulse' : ''}
              />
            )
          })}
        </g>
      )
    }
    case 'beam': {
      const mode = [...f.keys].reverse().find((k) => t >= k[0])?.[1] ?? 'high'
      return mode === 'high' ? (
        <path d="M-0.9 -2.2 L-9 -52 L9 -52 L0.9 -2.2 Z" fill={`url(#beam${uid})`} className="sc-beam" />
      ) : (
        <path d="M-0.9 -2.2 L-6.5 -18 L6.5 -18 L0.9 -2.2 Z" fill={`url(#beam${uid})`} className="sc-beam" />
      )
    }
    case 'cams': {
      if (!on(t, f.t0, f.t1)) return null
      const wedges: [number, number, number][] = [
        [0, -2.2, 0],
        [0, 2.2, 180],
        [-1, -0.8, -90],
        [1, -0.8, 90],
      ]
      const stitched = t > f.t0 + 0.25
      return (
        <g>
          {stitched && <rect x={-6} y={-7} width={12} height={14} rx={3} fill={`url(#grid${uid})`} className="sc-stitch" />}
          {wedges.map(([x, y, r], i) => {
            const o = fade(t, f.t0 + i * 0.05, f.t1, 0.05)
            return o > 0 ? (
              <path key={i} transform={`translate(${x} ${y}) rotate(${r})`} d="M0 0 L-7 -6 A9 9 0 0 1 7 -6 Z" fill={`url(#radar${uid})`} opacity={o * (stitched ? 0.5 : 0.9)} />
            ) : null
          })}
        </g>
      )
    }
    default:
      return null
  }
}

// Effects drawn on top of everything (target brackets, warnings, doors, arrows).
function TopFx({ f, t, poses, E }: { f: Fx; t: number; poses: Map<string, { x: number; y: number; rot: number }>; E: { x: number; y: number; rot: number } }) {
  switch (f.type) {
    case 'lock': {
      if (!on(t, f.t0, f.t1)) return null
      const p = poses.get(f.target)!
      const o = fade(t, f.t0, f.t1)
      const gap = Math.max(0, Math.hypot(p.x - E.x, p.y - E.y) - 4.3)
      const b = 0.8
      const w = 1.4
      const h = 2.6
      return (
        <g opacity={o}>
          <g transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`} className="sc-lock">
            <path d={`M${-w} ${-h + b} V${-h} H${-w + b} M${w - b} ${-h} H${w} V${-h + b} M${w} ${h - b} V${h} H${w - b} M${-w + b} ${h} H${-w} V${h - b}`} />
          </g>
          {f.gap && Math.abs(p.x - E.x) < 1 && (
            <g className="sc-gap">
              <line x1={E.x + 1.4} x2={p.x + 1.4} y1={E.y - 2.3} y2={p.y + 2.3} />
              <text x={E.x + 1.9} y={(E.y + p.y) / 2 + 0.4}>{gap.toFixed(1)} m</text>
            </g>
          )}
        </g>
      )
    }
    case 'warn': {
      if (!on(t, f.t0, f.t1)) return null
      const p = f.target ? poses.get(f.target)! : E
      return (
        <g transform={`translate(${p.x} ${p.y})`} opacity={fade(t, f.t0, f.t1)}>
          <circle r={3.4} className={`sc-warn ${f.level ?? 'amber'}`} />
          <circle r={3.4} className={`sc-warn-ring ${f.level ?? 'amber'}`} />
        </g>
      )
    }
    case 'brake': {
      if (!on(t, f.t0, f.t1)) return null
      return (
        <g transform={`translate(${E.x} ${E.y}) rotate(${E.rot})`} opacity={fade(t, f.t0, f.t1)} className="sc-brake">
          <path d="M-1.6 -3.2 L0 -4.2 L1.6 -3.2 M-1.6 -4.2 L0 -5.2 L1.6 -4.2" />
          <g transform="translate(0 -6.6)">
            <rect x={-2.7} y={-0.8} width={5.4} height={1.6} rx={0.4} />
            <text textAnchor="middle" y={0.45}>BRAKE</text>
          </g>
        </g>
      )
    }
    case 'blink': {
      if (!on(t, f.t0, f.t1)) return null
      const s = f.side === 'R' ? 1 : -1
      const lit = Math.floor(t * 60) % 2 === 0
      return (
        <g transform={`translate(${E.x} ${E.y}) rotate(${E.rot})`} opacity={lit ? 1 : 0.15}>
          <circle cx={s * 0.85} cy={-2.05} r={0.32} className="sc-blink" />
          <circle cx={s * 0.85} cy={2.05} r={0.32} className="sc-blink" />
        </g>
      )
    }
    case 'nudge': {
      if (!on(t, f.t0, f.t1)) return null
      const s = f.dir === 'L' ? -1 : 1
      return (
        <g transform={`translate(${E.x} ${E.y}) rotate(${E.rot})`} opacity={fade(t, f.t0, f.t1)} className="sc-nudge">
          <path d={`M${-s * 2.6} 1.5 Q${-s * 2.6} -3.5 ${s * 0.2} -4.6`} />
          <path d={`M${s * 0.2} -4.6 l${-s * 1.1} -0.6 M${s * 0.2} -4.6 l${-s * 0.9} 0.9`} />
        </g>
      )
    }
    case 'door': {
      const open = smooth(f.keys.map((k) => k[0]), f.keys.map((k) => k[1]), t)
      return (
        <g transform={`translate(${E.x} ${E.y}) rotate(${E.rot})`}>
          {/* Hinged at its front edge; a negative angle swings the back of the door outwards, away from the car. */}
          <g transform={`translate(0.9 -0.65) rotate(${-open * 62})`}>
            <rect x={-0.08} y={0} width={0.16} height={1.25} rx={0.06} className="sc-door" />
          </g>
          {open > 0.6 && <circle cx={1.9} cy={0.2} r={0.3} fill="#3b2a20" />}
        </g>
      )
    }
    default:
      return null
  }
}

// ----------------------------------------------------------------- cluster HUD

/** The little digital cluster under each scene: speed and the ADAS message. */
export function Hud({ scene, t }: { scene: Scene; t: number }) {
  const ego = scene.actors.find((a) => a.id === 'ego')!
  const kmh = Math.round(speed(ego, t) * scene.kmh)
  const msg = [...scene.hud].reverse().find((m) => t >= m.t0) ?? scene.hud[0]
  const feedOn = scene.feed && on(t, scene.feed[0], scene.feed[1])
  return (
    <div className={`hud hud-${msg.level}`}>
      <div className="hud-dial">
        {feedOn ? (
          <SideFeed scene={scene} t={t} />
        ) : (
          <>
            <svg viewBox="0 0 100 100" className="hud-ring">
              <circle cx="50" cy="50" r="42" className="hud-track" />
              <circle cx="50" cy="50" r="42" className="hud-val" style={{ strokeDasharray: `${Math.min(1, kmh / 120) * 198} 264` }} />
            </svg>
            <div className="hud-speed">
              <b>{kmh}</b>
              <span>km/h</span>
            </div>
          </>
        )}
      </div>
      <div className="hud-msg">
        <span className="hud-label">{feedOn ? 'Blind View Monitor' : 'ADAS'}</span>
        <span className="hud-text" key={msg.text}>
          {msg.text}
        </span>
      </div>
    </div>
  )
}

/** Blind View Monitor: the dial becomes a rear-facing camera on the left mirror. */
function SideFeed({ scene, t }: { scene: Scene; t: number }) {
  const ego = pose(scene.actors.find((a) => a.id === 'ego')!, t)
  const sc = scene.actors.find((a) => a.kind === 'scooter')
  const rel = sc ? pose(sc, t).y - ego.y : 99 // positive: behind us
  const visible = rel > -1.5 && rel < 40
  const scale = visible ? Math.min(2.2, 9 / (rel + 4)) : 0
  return (
    <svg viewBox="0 0 100 100" className="hud-feed">
      <rect width="100" height="100" fill="#20242c" />
      <path d="M0 62 L100 46 L100 100 L0 100 Z" fill="#33373f" />
      <path d="M100 52 L0 82" stroke="#e9e9e9" strokeWidth="1.4" strokeDasharray="8 6" />
      <path d="M100 60 L30 100" stroke="#f5c518" strokeWidth="1.2" />
      <rect x="0" y="62" width="14" height="38" fill="#cfd5dd" opacity="0.6" />
      {visible && (
        <g transform={`translate(${62 - (scale - 0.4) * 10} ${62 + scale * 6}) scale(${scale})`}>
          <rect x="-4" y="-12" width="8" height="12" rx="3" fill="#f43f5e" />
          <circle cx="0" cy="-15" r="3.4" fill="#f8fafc" stroke="#111" strokeWidth="0.6" />
          <rect x="-1.4" y="0" width="2.8" height="6" rx="1" fill="#111" />
          <circle cx="0" cy="-4" r="1.2" fill="#fff6d6" />
        </g>
      )}
      <text x="6" y="12" fontSize="8" fill="#fff" fontWeight="700">◀ LEFT</text>
      <circle cx="90" cy="9" r="3" fill="#ff3344" className="sc-rec" />
    </svg>
  )
}
