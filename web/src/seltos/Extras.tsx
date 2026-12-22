// The non-ADAS parts of the showcase: gearboxes, what the (A) trim adds,
// the HTX cabin, and why all this matters in Bangalore traffic.

import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { SceneClock, useSceneTime } from './clock'
import { Hud } from './Scenario'
import { Scene3D } from './Scene3D'
import { byId } from './features'
import { SCENES, type Scene } from './scenes'
import { reducedMotion, scrollToId, useScrollFrame } from './scroll'

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** A looping scene inside a card. */
function LoopScene({ id, scene, ms = 9000, hud = false }: { id: string; scene: Scene; ms?: number; hud?: boolean }) {
  const clock = useMemo(() => new SceneClock(ms), [ms])
  const [shown, setShown] = useState(false)
  return (
    <div className="loop">
      <Scene3D id={id} scene={scene} clock={clock} small onVisible={setShown} />
      {hud && <LoopHud scene={scene} clock={clock} active={shown} />}
    </div>
  )
}

function LoopHud({ scene, clock, active }: { scene: Scene; clock: SceneClock; active: boolean }) {
  return <Hud scene={scene} t={useSceneTime(clock, active)} />
}

/** 0 → 1 over and over while the element is on screen, about 20 times a second. */
function useLoop(ms: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [t, setT] = useState(0.5)
  useEffect(() => {
    if (reducedMotion() || !ref.current) return
    let id = 0
    const start = performance.now()
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(id)
      if (e.isIntersecting) id = window.setInterval(() => setT(((performance.now() - start) % ms) / ms), 50)
    })
    io.observe(ref.current)
    return () => {
      window.clearInterval(id)
      io.disconnect()
    }
  }, [ms])
  return { ref, t }
}

// ----------------------------------------------------------------- powertrain

/** Sweeps the gauge from 0 to full (with a little overshoot) when it comes into view or the engine changes. */
function useRev(ref: RefObject<HTMLElement | null>, key: number) {
  // With reduced motion the gauge simply starts full and never animates.
  const [v, setV] = useState(() => (reducedMotion() ? 1 : 0))
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    let raf = 0
    const run = () => {
      cancelAnimationFrame(raf)
      const start = performance.now()
      const step = (now: number) => {
        const k = clamp((now - start) / 1600)
        // Ease out with a small bounce past the end, like a revving needle.
        setV(k < 1 ? 1 - Math.pow(1 - k, 3) + Math.sin(k * Math.PI) * 0.12 : 1)
        if (k < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }
    const io = new IntersectionObserver(([en]) => en.isIntersecting && run(), { threshold: 0.4 })
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [ref, key])
  return v
}

const ENGINES = [
  {
    id: 'ivt',
    name: '1.5 Smartstream petrol',
    box: 'IVT',
    boxLong: 'Intelligent Variable Transmission',
    ps: 115,
    nm: 144,
    pitch: 'Seamless, no gear shifts, no jerks. The calm choice for crawling city traffic and the easiest partner for Stop & Go cruise.',
  },
  {
    id: 'dct',
    name: '1.5 T-GDi turbo petrol',
    box: '7DCT',
    boxLong: '7-speed dual-clutch',
    ps: 160,
    nm: 253,
    pitch: 'Lightning-quick shifts and real shove for overtakes on the expressway. The enthusiast pick.',
  },
]

export const Powertrain = memo(function Powertrain() {
  const ref = useRef<HTMLElement>(null)
  const [pick, setPick] = useState(0)
  const e = ENGINES[pick]
  const fill = useRev(ref, pick)
  return (
    <section ref={ref} className="power" id="power">
      <div className="power-inner">
        <div className="power-head rv">
          <span className="eyebrow">Two automatics. Zero clutch pedal.</span>
          <h2>
            Pick your <em>pulse</em>.
          </h2>
        </div>
        <div className="power-switch rv" role="tablist">
          {ENGINES.map((x, i) => (
            <button key={x.id} role="tab" aria-selected={pick === i} onClick={() => setPick(i)}>
              {x.box}
            </button>
          ))}
          <span className="power-pill" style={{ transform: `translateX(${pick * 100}%)` }} />
        </div>
        {/* Keyed so the swap animation replays; no .rv here, or the remounted card would stay hidden. */}
        <div className="power-body" key={e.id}>
          <div className="gauge">
            <svg viewBox="0 0 200 120">
              <defs>
                <linearGradient id="gg" x1="0" x2="1">
                  <stop offset="0" stopColor="var(--a1)" />
                  <stop offset="1" stopColor="var(--a2)" />
                </linearGradient>
              </defs>
              <path d="M20 110 A80 80 0 0 1 180 110" className="g-track" />
              <path d="M20 110 A80 80 0 0 1 180 110" className="g-val" style={{ strokeDasharray: `${(e.ps / 180) * 251 * fill} 400` }} />
              {Array.from({ length: 19 }, (_, i) => {
                const a = Math.PI - (i / 18) * Math.PI
                return <line key={i} x1={100 + Math.cos(a) * 68} y1={110 - Math.sin(a) * 68} x2={100 + Math.cos(a) * (i % 3 ? 72 : 76)} y2={110 - Math.sin(a) * (i % 3 ? 72 : 76)} className="g-tick" />
              })}
              <line x1="100" y1="110" x2={100 + Math.cos(Math.PI - (e.ps / 180) * Math.PI * fill) * 62} y2={110 - Math.sin(Math.PI - (e.ps / 180) * Math.PI * fill) * 62} className="g-needle" />
              <circle cx="100" cy="110" r="5" className="g-hub" />
            </svg>
            <div className="g-read">
              <b>{Math.round(e.ps * Math.min(1, fill))}</b>
              <span>PS</span>
            </div>
          </div>
          <div className="power-copy">
            <h3>{e.name}</h3>
            <p className="box">
              {e.box} · {e.boxLong}
            </p>
            <div className="power-nums">
              <div>
                <b>{e.ps}</b>
                <span>PS power</span>
              </div>
              <div>
                <b>{e.nm}</b>
                <span>Nm torque</span>
              </div>
              <div>
                <b>A</b>
                <span>ADAS trim</span>
              </div>
            </div>
            <p>{e.pitch}</p>
            <p className="fine">Figures from Kia India. A diesel automatic also exists; check with the dealer which engines a given HTX(A) comes with.</p>
          </div>
        </div>
      </div>
    </section>
  )
})

// ----------------------------------------------------------------- the (A) extras

const SIDE_SENSORS: Scene = {
  road: { floor: 'concrete', pillars: [[-2.3, -10], [-2.3, -22]], bays: [{ x0: 4, x1: 16, y0: -30, y1: 6, w: 3 }] },
  camera: { x: 0, y: -12, size: 26 },
  actors: [{ id: 'ego', kind: 'ego', keys: [[0, 0.2, 4], [0.5, -0.4, -10], [1, 0.4, -26]] }],
  fx: [{ type: 'sonar', where: 'side', t0: 0, t1: 1, levels: [[0, 0], [0.25, 1], [0.38, 2], [0.45, 3], [0.6, 1], [0.7, 0], [0.82, 2], [0.9, 1]] }],
  hud: [
    { t0: 0, t1: 0.3, text: 'Side sensors · on', level: 'info' },
    { t0: 0.3, t1: 0.62, text: '⚠ Pillar · left side 30 cm', level: 'warn' },
    { t0: 0.62, t1: 1, text: 'Clear', level: 'info' },
  ],
  kmh: 0.1,
  stepAt: [0.3, 0.6],
}

export const OnlyA = memo(function OnlyA() {
  return (
    <section className="only-a" id="only-a">
      <div className="only-head rv">
        <span className="eyebrow">HTX vs HTX(A)</span>
        <h2>
          What the <em>(A)</em> adds.
        </h2>
        <p>The (A) trim takes the HTX and adds five things. Together they are the reason to buy it.</p>
      </div>
      <div className="bento">
        <div className="tile big rv">
          <Cluster />
          <div className="tile-copy">
            <h3>12.3″ digital driver display</h3>
            <p>Joins the 12.3″ touchscreen and the 5″ climate screen into one sweeping Trinity panoramic display. It shows what the ADAS sees: lanes, the car ahead, warnings.</p>
          </div>
        </div>
        <button className="tile rv" onClick={() => scrollToId('tier-daily')}>
          <div className="tile-art adas-art">
            <span>L2</span>
          </div>
          <div className="tile-copy">
            <h3>Level 2 ADAS</h3>
            <p>All 21 features below: camera and radar working together.</p>
          </div>
        </button>
        <button className="tile rv" onClick={() => scrollToId('f-cam360')}>
          <LoopScene id="cam360" scene={SCENES.cam360} ms={10000} />
          <div className="tile-copy">
            <h3>360° camera</h3>
            <p>Four cameras, one bird's-eye view.</p>
          </div>
        </button>
        <button className="tile rv" onClick={() => scrollToId('f-bvm')}>
          <LoopScene id="bvm" scene={SCENES.bvm} ms={9000} />
          <div className="tile-copy">
            <h3>Blind View Monitor</h3>
            <p>Live side camera inside the cluster.</p>
          </div>
        </button>
        <div className="tile rv">
          <LoopScene id="side" scene={SIDE_SENSORS} ms={8000} />
          <div className="tile-copy">
            <h3>Side parking sensors</h3>
            <p>Two on each side, for pillars and walls you cannot see.</p>
          </div>
        </div>
      </div>
    </section>
  )
})

/** The 12.3″ cluster, drawn live: speed sweep, lanes, the car ahead, a warning. */
function Cluster() {
  const { ref, t } = useLoop(7000)
  const sp = Math.round(40 + Math.sin(t * Math.PI * 2) * 22)
  const gap = 0.5 + Math.sin(t * Math.PI * 2 + 1) * 0.25
  const warn = t > 0.55 && t < 0.7
  return (
    <div className="cluster" ref={ref}>
      <svg viewBox="0 0 600 220">
        <defs>
          <linearGradient id="cl-bg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#0b1220" />
            <stop offset="1" stopColor="#05070c" />
          </linearGradient>
          <linearGradient id="cl-lane" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#37d4ff" stopOpacity="0" />
            <stop offset="1" stopColor="#37d4ff" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <rect width="600" height="220" rx="22" fill="url(#cl-bg)" />
        {/* speed arc */}
        <circle cx="110" cy="115" r="78" fill="none" stroke="#1b2433" strokeWidth="10" />
        <circle cx="110" cy="115" r="78" fill="none" stroke="#37d4ff" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(sp / 140) * 490} 490`} transform="rotate(135 110 115)" />
        <text x="110" y="122" textAnchor="middle" fill="#fff" fontSize="44" fontWeight="800">{sp}</text>
        <text x="110" y="146" textAnchor="middle" fill="#7d8aa0" fontSize="13">km/h</text>
        {/* ADAS view */}
        <path d="M240 200 L285 40 M360 200 L315 40" stroke="url(#cl-lane)" strokeWidth="5" />
        <path d="M480 200 L345 40" stroke="url(#cl-lane)" strokeWidth="3" strokeDasharray="10 10" opacity="0.5" />
        <g transform={`translate(300 ${180 - gap * 110}) scale(${1.25 - gap * 0.6})`}>
          <rect x="-22" y="-14" width="44" height="28" rx="7" fill={warn ? '#ff3b4a' : '#9aa6b8'} />
          <rect x="-16" y="-10" width="32" height="8" rx="3" fill="#0b1220" />
        </g>
        <path d={`M262 190 L338 190 L${300 + 14} ${190 - (1 - gap) * 40} L${300 - 14} ${190 - (1 - gap) * 40} Z`} fill="#37d4ff" opacity="0.25" />
        <g transform="translate(300 196)">
          <rect x="-16" y="-10" width="32" height="20" rx="6" fill="#e8f9ff" />
        </g>
        {/* status */}
        <text x="430" y="70" fill="#7d8aa0" fontSize="13">SMART CRUISE</text>
        <text x="430" y="96" fill="#fff" fontSize="22" fontWeight="700">60 km/h</text>
        <text x="430" y="130" fill="#7d8aa0" fontSize="13">GAP</text>
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={430 + i * 22} y="140" width="16" height="10" rx="3" fill={i < 3 ? '#37d4ff' : '#1b2433'} />
        ))}
        {warn && (
          <g>
            <rect x="200" y="12" width="200" height="30" rx="15" fill="#ff3b4a" />
            <text x="300" y="32" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800">⚠ COLLISION WARNING</text>
          </g>
        )}
        <circle cx="560" cy="30" r="9" fill="none" stroke="#22e07a" strokeWidth="3" />
        <path d="M554 30 l4 4 l7 -8" stroke="#22e07a" strokeWidth="3" fill="none" />
      </svg>
    </div>
  )
}

// ----------------------------------------------------------------- interior

const AMBIENT = Array.from({ length: 64 }, (_, i) => `hsl(${Math.round((i / 64) * 360)} 95% 60%)`)

const CABIN = [
  { icon: '◐', title: '64-colour ambient lighting', text: 'Pick a mood: lines of light across the dash and doors. Try the slider.' },
  { icon: '❄', title: 'Ventilated front seats', text: 'Cool air through perforated leatherette. Bangalore afternoons, sorted.' },
  { icon: '♫', title: 'Bose, 8 speakers', text: 'Premium sound tuned for the cabin.' },
  { icon: '⇄', title: 'Dual-zone climate', text: 'You at 22°, your dad at 25°. No more arguments.' },
  { icon: '☀', title: 'Dual-pane panoramic sunroof', text: 'A glass roof over both rows.' },
  { icon: '▭', title: '12.3″ touchscreen + Kia Connect 2.0', text: 'Connected-car features and over-the-air updates.' },
  { icon: '⚡', title: 'Wireless phone charger', text: 'Drop it in, it charges.' },
  { icon: '◑', title: 'Auto-dimming mirror', text: 'No more headlight glare from behind.' },
  { icon: '⌁', title: 'Power driver seat with relaxation mode', text: 'On the automatics: eases back for a break.' },
  { icon: '▤', title: '60:40 rear seat with recline', text: 'Comfortable for the family, folds for luggage.' },
]

export const Interior = memo(function Interior() {
  const ref = useRef<HTMLElement>(null)
  const cabin = useRef<HTMLDivElement>(null)
  const [hue, setHue] = useState(36)
  const color = AMBIENT[hue]
  // The layers of the drawing move at different speeds, which gives it depth.
  useScrollFrame(ref, (p) => {
    const el = cabin.current
    if (!el) return
    el.style.transform = `scale(${1 + clamp(p * 1.4) * 0.18})`
    const move = (name: string, v: string) => el.querySelector(`[data-layer="${name}"]`)?.setAttribute('transform', v)
    move('skyline', `translate(${-p * 160} ${p * 30})`)
    move('dash', `translate(0 ${(0.5 - p) * 20})`)
    move('wheel', `translate(${330 + (0.5 - p) * 30} ${520 + (0.5 - p) * 60}) rotate(${Math.sin(p * 6) * 8})`)
  })
  return (
    <section ref={ref} className="interior" id="interior" style={{ ['--amb' as string]: color }}>
      <div className="interior-sticky">
        <div className="cabin" ref={cabin}>
          <svg viewBox="0 0 1200 640" className="cabin-svg" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--sky1)" />
                <stop offset="1" stopColor="var(--sky2)" />
              </linearGradient>
              <linearGradient id="dash" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#2a2622" />
                <stop offset="1" stopColor="#141210" />
              </linearGradient>
              <linearGradient id="screen" x1="0" x2="1">
                <stop offset="0" stopColor="#070b14" />
                <stop offset="1" stopColor="#0d1424" />
              </linearGradient>
              <filter id="glow">
                <feGaussianBlur stdDeviation="6" />
              </filter>
            </defs>
            {/* View through the windscreen: a Bangalore skyline that drifts as you scroll. */}
            <rect width="1200" height="640" fill="url(#sky)" />
            <g data-layer="skyline" className="skyline">
              {Array.from({ length: 26 }, (_, i) => {
                const h = 60 + ((i * 53) % 110)
                return <rect key={i} x={i * 60 - 40} y={300 - h} width={46 + ((i * 7) % 20)} height={h} />
              })}
              <path d="M520 190 l18 -40 l18 40 z M600 300 L600 190 Q640 150 680 190 L680 300 Z" />
            </g>
            <rect x="0" y="295" width="1200" height="40" className="road-far" />
            {/* Windscreen frame and roof */}
            <path d="M0 0 H1200 V120 Q600 40 0 120 Z" fill="#0d0c0b" />
            <path d="M0 0 L140 0 L40 420 L0 420 Z M1200 0 L1060 0 L1160 420 L1200 420 Z" fill="#100f0e" />
            {/* Dashboard with ambient strip */}
            <g data-layer="dash">
              <path d="M0 330 Q600 250 1200 330 L1200 640 L0 640 Z" fill="url(#dash)" />
              <path d="M40 400 Q600 330 1160 400" stroke="var(--amb)" strokeWidth="5" fill="none" filter="url(#glow)" />
              <path d="M40 400 Q600 330 1160 400" stroke="var(--amb)" strokeWidth="2.5" fill="none" />
              {/* Trinity panoramic display: cluster + climate + touchscreen behind one glass */}
              <path d="M210 278 Q600 236 990 278 L986 372 Q600 336 214 372 Z" fill="url(#screen)" stroke="#2c3442" strokeWidth="2" />
              <g className="tri-cluster">
                <circle cx="330" cy="320" r="34" fill="none" stroke="#1b2433" strokeWidth="6" />
                <circle cx="330" cy="320" r="34" fill="none" stroke="#37d4ff" strokeWidth="6" strokeDasharray="120 300" transform="rotate(140 330 320)" />
                <text x="330" y="327" textAnchor="middle" fill="#fff" fontSize="20" fontWeight="800">48</text>
                <path d="M420 350 L440 290 M470 350 L450 290" stroke="#37d4ff" strokeWidth="3" />
                <rect x="434" y="306" width="22" height="13" rx="4" fill="#9aa6b8" />
              </g>
              <g className="tri-climate">
                <text x="545" y="324" fill="#fff" fontSize="18" fontWeight="700">22°</text>
                <text x="620" y="322" fill="#fff" fontSize="18" fontWeight="700">25°</text>
                <rect x="588" y="306" width="18" height="18" rx="5" fill="none" stroke="#7d8aa0" />
              </g>
              <g className="tri-media">
                <rect x="700" y="290" width="270" height="62" rx="8" fill="#0c1a2e" />
                <path d="M712 340 Q760 300 800 320 T880 300 T960 310" stroke="#22e07a" strokeWidth="3" fill="none" />
                <circle cx="800" cy="320" r="5" fill="#fff" />
                <text x="712" y="306" fill="#7d8aa0" fontSize="11">Indiranagar · 18 min</text>
              </g>
              {/* Vents */}
              <rect x="470" y="384" width="90" height="26" rx="8" fill="#0a0908" />
              <rect x="640" y="384" width="90" height="26" rx="8" fill="#0a0908" />
              {/* Centre console */}
              <path d="M520 470 L680 470 L720 640 L480 640 Z" fill="#1a1715" />
              <rect x="560" y="500" width="80" height="42" rx="8" fill="#0b0a09" stroke="var(--amb)" strokeOpacity="0.6" />
              <text x="600" y="526" textAnchor="middle" fill="var(--amb)" fontSize="12">⚡ charging</text>
            </g>
            {/* Steering wheel: D-cut, moves faster for parallax */}
            <g data-layer="wheel" transform="translate(345 550)">
              <path d="M-150 0 A150 150 0 0 1 150 0 L140 70 Q0 110 -140 70 Z" fill="none" stroke="#34302c" strokeWidth="30" />
              <path d="M-140 20 Q0 60 140 20" stroke="#3d3833" strokeWidth="26" fill="none" />
              <path d="M-150 0 A150 150 0 0 1 150 0" fill="none" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="3" transform="translate(0 -12)" />
              <circle r="40" fill="#22201e" />
              <text y="8" textAnchor="middle" fill="#c9ced6" fontSize="22" fontWeight="800" letterSpacing="3">KIA</text>
            </g>
          </svg>
        </div>
        <div className="interior-copy">
          <span className="eyebrow">Inside the HTX</span>
          <h2>A lounge with a sunroof.</h2>
          <label className="amb-picker">
            <span>Ambient light · colour {hue + 1} of 64</span>
            <input type="range" min={0} max={63} value={hue} onChange={(e) => setHue(+e.target.value)} />
          </label>
        </div>
      </div>
      <div className="cabin-grid">
        {CABIN.map((c, i) => (
          <div key={c.title} className="cabin-card rv" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
            <span className="ic">{c.icon}</span>
            <h4>{c.title}</h4>
            <p>{c.text}</p>
          </div>
        ))}
      </div>
    </section>
  )
})

// ----------------------------------------------------------------- Bangalore

// Story tags are feature ids from features.ts; 'side-sensors' is not an ADAS
// feature, so it points at the "What the (A) adds" section instead.
type TagInfo = { code: string; name: string; short: string; target: string }
function tagInfo(id: string): TagInfo {
  if (id === 'side-sensors')
    return { code: 'Side sensors', name: 'Side parking sensors', short: 'Two on each side, for pillars and walls you cannot see', target: 'only-a' }
  const f = byId(id)
  return { code: f.code, name: f.name, short: f.short, target: `f-${f.id}` }
}

const STORIES = [
  { scene: 'scc', title: 'The Silk Board crawl', text: 'Ninety minutes of brake, creep, brake. Smart Cruise with Stop & Go and the departure alert do the foot work.', tags: ['scc', 'lvda', 'fca-car'] },
  { scene: 'bcw', title: 'Scooters on both sides', text: 'Outer Ring Road at 6 pm: two-wheelers in every gap. Blind-spot warning lights the mirror, the Blind View Monitor shows you the gap.', tags: ['bcw', 'bvm', 'bca'] },
  { scene: 'fca-ped', title: 'Bus stops and markets', text: 'People step out from behind a stopped BMTC bus. The camera spots them and the car brakes.', tags: ['fca-ped', 'fca-cyc', 'fcw'] },
  { scene: 'pcar', title: 'Basement parking', text: 'Pillars, ramps and people walking behind you. Sensors, the 360° view and reverse auto-braking make it a non-event.', tags: ['cam360', 'pcar', 'side-sensors'] },
  { scene: 'sew', title: 'Getting out on the road', text: 'A scooter comes up fast as you open the door. Safe Exit Warning says wait.', tags: ['sew', 'rccw'] },
  { scene: 'hba', title: 'Weekend highway runs', text: 'Mysuru expressway, NICE road, a night drive back. Lane following, auto high beam and the break reminder earn their keep.', tags: ['lfa', 'hba', 'daw'] },
]

export const Bangalore = memo(function Bangalore() {
  const ref = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  useScrollFrame(ref, (p) => {
    if (track.current) track.current.style.transform = `translate3d(calc(${-p} * (100% - 100vw + 8vw)), 0, 0)`
    if (bar.current) bar.current.style.transform = `scaleX(${p})`
  })
  // Tag tooltip. It is drawn outside the sideways-moving track (which would clip
  // it and shift fixed positioning), placed above the hovered tag.
  const [tip, setTip] = useState<(TagInfo & { x: number; y: number }) | null>(null)
  const showTip = (el: HTMLElement, t: TagInfo) => {
    const r = el.getBoundingClientRect()
    const x = Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150)
    setTip({ ...t, x, y: r.top })
  }
  // The track moves while you scroll, so drop the tooltip rather than leave it floating.
  useEffect(() => {
    if (!tip) return
    const hide = () => setTip(null)
    window.addEventListener('scroll', hide, { passive: true })
    return () => window.removeEventListener('scroll', hide)
  }, [tip])
  return (
    <section ref={ref} className="blr" id="bangalore">
      <div className="blr-sticky">
        <div className="blr-head">
          <span className="eyebrow">Why it matters here</span>
          <h2>
            Built for <em>Bengaluru</em> chaos.
          </h2>
        </div>
        <div className="blr-track" ref={track}>
          {STORIES.map((s, i) => (
            <article key={s.title} className="blr-card" style={{ ['--i' as string]: i }}>
              <LoopScene id={s.scene} scene={SCENES[s.scene]} ms={9000 + i * 500} hud />
              <div className="blr-copy">
                <span className="blr-n">{String(i + 1).padStart(2, '0')}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <div className="blr-tags">
                  {s.tags.map((id) => {
                    const t = tagInfo(id)
                    return (
                      <button
                        key={id}
                        aria-label={`${t.name}: ${t.short}. Go to this feature.`}
                        onMouseEnter={(e) => showTip(e.currentTarget, t)}
                        onFocus={(e) => showTip(e.currentTarget, t)}
                        onMouseLeave={() => setTip(null)}
                        onBlur={() => setTip(null)}
                        onClick={() => {
                          setTip(null)
                          scrollToId(t.target)
                        }}
                      >
                        {t.code}
                      </button>
                    )
                  })}
                </div>
              </div>
            </article>
          ))}
          <article className="blr-card honest">
            <div className="blr-copy">
              <span className="blr-n">!</span>
              <h3>The honest bit</h3>
              <ul>
                <li>Faded or missing lane paint switches the lane features off.</li>
                <li>Potholes, speed breakers, cattle and handcarts are not what it is trained for.</li>
                <li>Bikes cutting into your gap will make Smart Cruise brake often.</li>
                <li>It is Level 2: your hands stay on the wheel and your eyes on the road.</li>
                <li>Keep the windscreen camera area and bumper sensors clean.</li>
              </ul>
            </div>
          </article>
        </div>
        {tip && (
          <div className="blr-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
            <b>{tip.name}</b>
            <span>{tip.short}</span>
            <i>Click to jump to it ↓</i>
          </div>
        )}
        <div className="blr-progress">
          <span ref={bar} />
        </div>
      </div>
    </section>
  )
})
