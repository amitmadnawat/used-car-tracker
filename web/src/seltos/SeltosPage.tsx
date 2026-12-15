// The Kia Seltos 2026 HTX(A) showcase, served at /seltos.
// A standalone page with its own look and its own light/dark switch; it shares
// nothing with the tracker app except the website it lives on.

import { Fragment, useEffect, useRef, useState } from 'react'
import { Bangalore, Interior, OnlyA, Powertrain } from './Extras'
import { FeatureFold, TierIntro } from './Features'
import { CATEGORIES, numbered, type Category } from './features'
import { Hero } from './Hero'
import { Sensors } from './Sensors'
import { scrollToId, subscribe, useReveal } from './scroll'
import './seltos.css'

const THEME_KEY = 'seltos-theme'

function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  useEffect(() => {
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#05060a' : '#f4f6fb'))
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    document.documentElement.style.background = dark ? '#05060a' : '#f4f6fb'
  }, [dark])
  return [
    dark,
    () =>
      setDark((d) => {
        localStorage.setItem(THEME_KEY, d ? 'light' : 'dark')
        return !d
      }),
  ]
}

export default function SeltosPage() {
  const [dark, toggle] = useTheme()
  const root = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<string | null>(null)
  const [bar, setBar] = useState(0)
  useReveal(root)

  useEffect(() => {
    document.title = 'Kia Seltos 2026 HTX(A) · ADAS showcase'
    // Which feature is on screen (for the side rail), and overall page progress.
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          const id = e.target.id.replace(/^f-/, '')
          if (e.isIntersecting) setActive(id)
          else setActive((a) => (a === id ? null : a))
        }),
      { rootMargin: '-45% 0px -45% 0px' },
    )
    document.querySelectorAll('.fold').forEach((f) => io.observe(f))
    const off = subscribe(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setBar(max > 0 ? window.scrollY / max : 0)
    })
    return () => {
      io.disconnect()
      off()
    }
  }, [])

  const tiers: Category[] = ['daily', 'sometimes', 'rarely']

  return (
    <div ref={root} className={`seltos ${dark ? 'dark' : 'light'}`}>
      <div className="grain" aria-hidden="true" />
      <div className="topbar-progress" style={{ transform: `scaleX(${bar})` }} />
      <nav className="snav">
        <a className="snav-brand" href="#top" onClick={(e) => (e.preventDefault(), scrollToId('top', 0))}>
          <span className="mark">
            <i />
          </span>
          <span>
            SELTOS <small>HTX(A)</small>
          </span>
        </a>
        <div className="snav-links">
          <button onClick={() => scrollToId('sensors', 0)}>Sensors</button>
          <button onClick={() => scrollToId('power', 0)}>Powertrain</button>
          <button onClick={() => scrollToId('tier-daily', 0)}>ADAS</button>
          <button onClick={() => scrollToId('interior', 0)}>Interior</button>
          <button onClick={() => scrollToId('bangalore', 0)}>Bangalore</button>
        </div>
        <div className="snav-right">
          <button className="theme-btn" onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <span className={`knob ${dark ? 'd' : 'l'}`}>{dark ? '☾' : '☀'}</span>
          </button>
          <a className="snav-back" href="/">
            Car Tracker ↗
          </a>
        </div>
      </nav>

      <aside className="rail" aria-label="ADAS features">
        {numbered.map((f) => (
          <button key={f.id} className={`${f.category} ${active === f.id ? 'on' : ''}`} onClick={() => scrollToId(`f-${f.id}`)} title={f.name}>
            <span className="tick" />
            <span className="rail-tip">
              {String(f.n).padStart(2, '0')} · {f.code}
            </span>
          </button>
        ))}
      </aside>

      <Hero dark={dark} />

      <div className="ticker" aria-hidden="true">
        <div>
          {Array.from({ length: 2 }, (_, k) => (
            <Fragment key={k}>
              {['Level 2 ADAS', '21 features', '360° camera', 'Blind View Monitor', 'Smart Cruise Stop & Go', 'IVT', '7DCT turbo', 'Trinity panoramic display', 'Bose 8 speakers', 'Ventilated seats', 'Panoramic sunroof'].map((w) => (
                <span key={w + k}>{w}</span>
              ))}
            </Fragment>
          ))}
        </div>
      </div>

      <Sensors dark={dark} />
      <Powertrain />
      <OnlyA />

      {tiers.map((c) => (
        <Fragment key={c}>
          <TierIntro category={c} />
          {numbered
            .filter((f) => f.category === c)
            .map((f) => (
              <FeatureFold key={f.id} f={f} />
            ))}
        </Fragment>
      ))}

      <Interior />
      <Bangalore />

      <footer className="sfoot">
        <div className="outro rv">
          <span className="eyebrow">Kia Seltos 2026 · HTX(A)</span>
          <h2>
            Safer in the <em>chaos</em>.
          </h2>
          <div className="outro-tiers">
            {tiers.map((c) => (
              <button key={c} className={c} onClick={() => scrollToId(`tier-${c}`, 0)}>
                <b>{numbered.filter((f) => f.category === c).length}</b>
                {CATEGORIES[c].title}
              </button>
            ))}
          </div>
          <button className="cta" onClick={() => scrollToId('top', 0)}>
            Back to the top ↑
          </button>
        </div>
        <div className="fine">
          <p>
            A personal, unofficial showcase. Every picture on this page is a rendered simulation, not a photo of the real car; for official photos see{' '}
            <a href="https://www.kia.com/in/cars/seltos.html" target="_blank" rel="noreferrer">
              kia.com/in
            </a>
            . Feature list from Kia India's 2026 Seltos brochure (ADAS Level 2, 21 features, on HTX(A) and GTX(A)); what each trim adds from{' '}
            <a href="https://www.autocarindia.com/auto-features/new-kia-seltos-variants-and-features-explained-439635" target="_blank" rel="noreferrer">
              Autocar India
            </a>
            . The "how useful in Bangalore" tiers are our opinion. ADAS assists the driver and does not replace them; behaviour depends on speed, weather and road markings. Kia and Seltos are trademarks of Kia Corporation.
          </p>
        </div>
      </footer>
    </div>
  )
}
