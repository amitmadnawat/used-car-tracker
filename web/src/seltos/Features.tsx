// One full-screen "fold" per ADAS feature, plus the big title card that opens
// each usefulness tier. The animation on the right plays as you scroll.

import { useEffect, useRef, useState } from 'react'
import { CATEGORIES, numbered, type AnchorId, type Category } from './features'
import { PaintPicker } from './PaintPicker'
import { Hud } from './Scenario'
import { Scene3D } from './Scene3D'
import { SCENES } from './scenes'
import { scrollToId, useProgress } from './scroll'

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

export function FeatureFold({ f }: { f: (typeof numbered)[number] }) {
  const ref = useRef<HTMLElement>(null)
  const p = useProgress(ref)
  const [tab, setTab] = useState<'city' | 'limits'>('city')
  const scene = SCENES[f.id]
  const t = clamp((p - 0.04) / 0.86)
  const step = t < scene.stepAt[0] ? 0 : t < scene.stepAt[1] ? 1 : 2

  // The 3D scene reads the time from here, so it can redraw without re-rendering React.
  const time = useRef(0)
  useEffect(() => {
    time.current = t
  }, [t])

  // The stage swings in slightly as it arrives, like a turning display case.
  const turn = (0.5 - p) * 7
  const enter = clamp(p * 8)

  const jump = (i: number) => {
    const el = ref.current!
    const travel = el.offsetHeight - window.innerHeight
    const target = i === 0 ? 0.06 : scene.stepAt[i - 1] + 0.02
    const top = el.getBoundingClientRect().top + window.scrollY + travel * (0.04 + target * 0.86)
    window.scrollTo({ top, behavior: 'smooth' })
  }

  return (
    <section ref={ref} className={`fold ${f.category}`} id={`f-${f.id}`} style={{ ['--p' as string]: p }}>
      <div className="fold-sticky">
        <div className="fold-num" aria-hidden="true" style={{ transform: `translateY(${(0.5 - p) * 30}vh)` }}>
          {String(f.n).padStart(2, '0')}
        </div>

        <div className="fold-text" style={{ opacity: 0.2 + enter * 0.8, transform: `translateY(${(1 - enter) * 40}px)` }}>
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
          <div className="stage-3d" style={{ transform: `rotateY(${turn}deg) rotateX(${2 - p * 3}deg)` }}>
            <div className="stage-frame">
              <Scene3D id={f.id} scene={scene} time={time} />
              <div className="stage-scan" />
            </div>
          </div>
          <div className="stage-chrome">
            <span className="rec">● SIM</span>
            <span>{f.code} · rendered reference</span>
            <PaintPicker compact />
          </div>
          <Hud scene={scene} t={t} />
          <ol className="steps">
            {f.steps.map((s, i) => (
              <li key={i} className={i === step ? 'on' : i < step ? 'done' : ''}>
                <button onClick={() => jump(i)}>
                  <b>{i + 1}</b>
                  <span>{s}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

/** Giant title card that opens each tier, with its features streaming past. */
export function TierIntro({ category }: { category: Category }) {
  const ref = useRef<HTMLElement>(null)
  const p = useProgress(ref, 0.004)
  const c = CATEGORIES[category]
  const list = numbered.filter((f) => f.category === category)
  return (
    <section ref={ref} className={`tier-intro ${category}`} id={`tier-${category}`}>
      <div className="tier-sticky">
        <div className="tier-count" aria-hidden="true" style={{ transform: `translate3d(0, ${(0.5 - p) * 40}vh, 0) scale(${0.8 + p * 0.5})` }}>
          {list.length}
        </div>
        <div className="tier-copy" style={{ transform: `translateY(${(0.5 - p) * 12}vh)` }}>
          <span className="eyebrow">
            {c.kicker} · {list.length} feature{list.length > 1 ? 's' : ''}
          </span>
          <h2>{c.title}</h2>
          <p>{c.blurb}</p>
        </div>
        <div className="tier-marquee" aria-hidden="true">
          <div style={{ transform: `translateX(${-p * 60}%)` }}>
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
}
