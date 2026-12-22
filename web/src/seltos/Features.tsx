// One full-screen "fold" per ADAS feature, plus the big title card that opens
// each usefulness tier. The animation on the right loops by itself or follows
// the scroll position; see playback.ts.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SceneClock, useSceneTime } from './clock'
import { CATEGORIES, numbered, type AnchorId, type Category } from './features'
import { PaintPicker } from './PaintPicker'
import { setPlayback, usePlayback } from './playback'
import { Hud } from './Scenario'
import { Scene3D } from './Scene3D'
import { SCENES, type Scene } from './scenes'
import { scrollToId, useScrollFrame } from './scroll'

const SENSOR_NAME: Record<AnchorId, string> = {
  frontRadar: 'Front radar + camera',
  frontCam: 'Front camera',
  headlamp: 'Front camera + LED headlamps',
  cabin: 'Steering & lane data',
  rearRadarL: 'Rear corner radars',
  rearRadarR: 'Rear corner radars',
  mirrorCam: 'Mirror cameras + cluster',
  door: 'Rear corner radars',
  rearSensors: 'Rear sensors + camera',
  roofCam: 'Four surround cameras',
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

export const FeatureFold = memo(function FeatureFold({ f }: { f: (typeof numbered)[number] }) {
  const ref = useRef<HTMLElement>(null)
  const num = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState<'city' | 'limits'>('city')
  const [shown, setShown] = useState(false)
  const [seen, setSeen] = useState(false)
  const scene = SCENES[f.id]
  const clock = useMemo(() => new SceneClock(9000), [])
  const mode = usePlayback()

  // In "scroll" mode the section is taller and its position drives the scene.
  useScrollFrame(ref, (p) => {
    clock.drive(mode === 'scroll' ? clamp((p - 0.03) / 0.9) : null)
    if (mode !== 'scroll') return
    if (num.current) num.current.style.transform = `translate3d(0, ${(0.5 - p) * 30}vh, 0)`
    // The stage turns slightly as you scroll, like a display case.
    if (stage.current) stage.current.style.transform = `rotateY(${(0.5 - p) * 7}deg) rotateX(${2 - p * 3}deg)`
  })
  useEffect(() => {
    if (mode === 'auto') {
      clock.drive(null)
      num.current?.style.removeProperty('transform')
      stage.current?.style.removeProperty('transform')
    }
  }, [mode, clock])

  const show = (v: boolean) => {
    setShown(v)
    if (v) setSeen(true)
  }

  const jump = useCallback(
    (i: number) => {
      const target = i === 0 ? 0.02 : scene.stepAt[i - 1] + 0.02
      if (mode === 'auto') return clock.seek(target)
      const el = ref.current!
      const travel = el.offsetHeight - window.innerHeight
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + travel * (0.03 + target * 0.9), behavior: 'smooth' })
    },
    [mode, clock, scene],
  )

  return (
    <section ref={ref} className={`fold ${f.category} play-${mode} ${shown ? 'shown' : ''} ${seen ? 'seen' : ''}`} id={`f-${f.id}`}>
      <div className="fold-sticky">
        <div ref={num} className="fold-num" aria-hidden="true">
          {String(f.n).padStart(2, '0')}
        </div>

        <div className="fold-text">
          <div className="fold-meta">
            <span className={`tier ${f.category}`}>{CATEGORIES[f.category].kicker}</span>
            <span className="code">{f.code}</span>
            <span className="sensor">{SENSOR_NAME[f.anchor]}</span>
          </div>
          <h2>{f.name}</h2>
          <p className="tagline">{f.tagline}</p>
          <p className="what">{f.what}</p>
          <div className="fold-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'city'} onClick={() => setTab('city')}>
              In Bangalore
            </button>
            <button role="tab" aria-selected={tab === 'limits'} onClick={() => setTab('limits')}>
              Watch out for
            </button>
          </div>
          <div className="fold-cards">
            <div className={`card city ${tab === 'city' ? 'sel' : ''}`}>
              <h4>In Bangalore</h4>
              <p>{f.bangalore}</p>
            </div>
            <div className={`card limits ${tab === 'limits' ? 'sel' : ''}`}>
              <h4>Watch out for</h4>
              <p>{f.limits}</p>
            </div>
          </div>
        </div>

        <div className="fold-stage">
          <div ref={stage} className="stage-3d">
            <div className="stage-frame">
              <Scene3D id={f.id} scene={scene} clock={clock} onVisible={show} />
              <div className="stage-scan" />
            </div>
          </div>
          <div className="stage-chrome">
            <span className="rec">● SIM</span>
            <span className="stage-name">{f.code}</span>
            <PlaybackSwitch />
            <PaintPicker compact />
          </div>
          <FoldStatus scene={scene} steps={f.steps} clock={clock} active={shown} jump={jump} />
        </div>
      </div>
    </section>
  )
})

/** The parts that follow the scene's clock: the dial with its message, and the three steps. */
function FoldStatus({ scene, steps, clock, active, jump }: { scene: Scene; steps: readonly string[]; clock: SceneClock; active: boolean; jump: (i: number) => void }) {
  const t = useSceneTime(clock, active)
  const marks = [0, scene.stepAt[0], scene.stepAt[1], 1]
  const step = t < marks[1] ? 0 : t < marks[2] ? 1 : 2
  return (
    <>
      <Hud scene={scene} t={t} />
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={i === step ? 'on' : i < step ? 'done' : ''}>
            <button onClick={() => jump(i)}>
              <b>{i + 1}</b>
              <span>{s}</span>
              <i className="step-bar" style={{ transform: `scaleX(${clamp((t - marks[i]) / (marks[i + 1] - marks[i]))})` }} />
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}

/** Lets the visitor choose between looping scenes and scroll-driven ones. */
function PlaybackSwitch() {
  const mode = usePlayback()
  return (
    <span className="play-switch" role="radiogroup" aria-label="How the scenes play">
      <button role="radio" aria-checked={mode === 'auto'} onClick={() => setPlayback('auto')}>
        Auto-play
      </button>
      <button role="radio" aria-checked={mode === 'scroll'} onClick={() => setPlayback('scroll')}>
        On scroll
      </button>
    </span>
  )
}

/** Giant title card that opens each tier, with its features streaming past. */
export const TierIntro = memo(function TierIntro({ category }: { category: Category }) {
  const ref = useRef<HTMLElement>(null)
  const count = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  useScrollFrame(ref, (p) => {
    if (count.current) count.current.style.transform = `translate3d(0, ${(0.5 - p) * 24}vh, 0) scale(${0.8 + p * 0.4})`
    if (copy.current) copy.current.style.transform = `translate3d(0, ${(0.5 - p) * 8}vh, 0)`
    if (stream.current) stream.current.style.transform = `translate3d(${-p * 45}%, 0, 0)`
  })
  const c = CATEGORIES[category]
  const list = numbered.filter((f) => f.category === category)
  return (
    <section ref={ref} className={`tier-intro ${category}`} id={`tier-${category}`}>
      <div className="tier-sticky">
        <div ref={count} className="tier-count" aria-hidden="true">
          {list.length}
        </div>
        <div ref={copy} className="tier-copy">
          <span className="eyebrow">
            {c.kicker} · {list.length} feature{list.length > 1 ? 's' : ''}
          </span>
          <h2>{c.title}</h2>
          <p>{c.blurb}</p>
        </div>
        <div className="tier-marquee" aria-hidden="true">
          <div ref={stream}>
            {[...list, ...list, ...list].map((f, i) => (
              <span key={i}>{f.code}</span>
            ))}
          </div>
        </div>
        <div className="tier-list">
          {list.map((f) => (
            <button key={f.id} onClick={() => scrollToId(`f-${f.id}`)}>
              <b>{String(f.n).padStart(2, '0')}</b> {f.name}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
})
