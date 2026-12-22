// A car's own page inside the app: photos, price, price history and what its
// variant gets. A centred window on desktop, a full-screen sheet on phones.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { CatalogueModel, Flag, Listing, ModelVersion } from '../types'
import type { DataStore } from '../lib/store'
import { daysAgo, km, ordinal, rupees, SOURCE_NAME, TRANSMISSION_SHORT } from '../lib/format'
import { useRefresh } from '../lib/refresh'
import { highlights, variantStory } from '../lib/variants'
import { PriceChart } from './PriceChart'
import { RefreshButton } from './RefreshButton'
import { StockImage } from './StockImage'
import type { StockPhoto } from '../lib/stock'
import { IconChevron, IconClose, IconExternal, IconLayers, IconPin } from './Icons'


const STATUS_LABEL: Record<Listing['status'], string> = {
  available: 'Available',
  reserved: 'Booked by someone',
  sold: 'Sold',
  removed: 'No longer listed',
}

interface Props {
  listing: Listing
  /** Every listing of this same car, best first (just this one when listed once). */
  copies: Listing[]
  /** Show another listing of the same car in this window. */
  onSwitch: (l: Listing) => void
  /** The maker's picture to show when the listing has no photos. */
  stock?: StockPhoto | null
  flag?: Flag
  model?: CatalogueModel
  store: DataStore
  reload: () => Promise<void>
  onClose: () => void
}

export function ListingModal({ listing: l, copies, onSwitch, stock, flag, model, store, reload, onClose }: Props) {
  const closeBtn = useRef<HTMLButtonElement>(null)
  const [versions, setVersions] = useState<ModelVersion[]>([])
  const refresh = useRefresh(store, reload, [l.id])
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  // Close on Escape and on the phone's Back button; keep the page behind still.
  // Tied to the car (the window is keyed by it), so switching copies keeps it open.
  const [opened] = useState(l.id)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    const onPop = () => closeRef.current()
    window.history.pushState({ modal: opened }, '')
    window.addEventListener('keydown', onKey)
    window.addEventListener('popstate', onPop)
    document.body.classList.add('modal-open')
    closeBtn.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('popstate', onPop)
      document.body.classList.remove('modal-open')
      if (window.history.state?.modal === opened) window.history.back()
    }
  }, [opened])

  useEffect(() => {
    let alive = true
    store.modelVersions(l.make, l.model).then((v) => {
      if (alive) setVersions(v)
    })
    return () => {
      alive = false
    }
  }, [store, l.make, l.model])

  const story = useMemo(() => variantStory(l, model, versions), [l, model, versions])
  const own = l.details.features ?? []
  const has = own.length ? highlights(own) : []
  const photos = l.images.length ? l.images : l.imageUrl ? [l.imageUrl] : []
  const reasons = (flag?.reasons ?? []).filter((r) => !/your alert price/.test(r))
  const facts: [string, string][] = [
    ['Driven', km(l.km)],
    ['Fuel', l.fuel ?? '—'],
    ['Gearbox', TRANSMISSION_SHORT[l.transmission] ?? '—'],
    ['Owner', l.owners ? `${ordinal(l.owners)} owner` : '—'],
    ...Object.entries(l.details.facts ?? {})
      .filter(([, v]) => v && !/^not available$/i.test(v))
      .slice(0, 4),
  ]

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`${l.year} ${l.make} ${l.model} ${l.variant}`}>
        <button ref={closeBtn} type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <IconClose width={20} height={20} />
        </button>

        <Carousel key={l.id} photos={photos} status={l.status} stock={stock} />

        <div className="modal-body">
          <div className="modal-head">
            <span className={`status-badge ${l.status}`}>{STATUS_LABEL[l.status]}</span>
            {flag && (
              <span className={`match ${flag.kind}`}>
                <i className="dot" aria-hidden="true" />
                {flag.kind === 'in_range' ? 'In your range' : 'Close to your price'}
              </span>
            )}
            <h2>
              {l.year} {l.make} {l.model}
            </h2>
            <span className="variant">{l.variant}</span>
            <div className="car-price big">
              <span className="now">{rupees(l.price)}</span>
              {l.originalPrice && l.price && l.originalPrice > l.price && <span className="was">{rupees(l.originalPrice)}</span>}
            </div>
            <span className="muted where">
              <IconPin width={14} height={14} /> {l.area ?? 'Bangalore'} · listed {daysAgo(l.firstSeen)} · {SOURCE_NAME[l.source] ?? l.source}
            </span>
          </div>

          <div className="modal-actions">
            <a className="button primary" href={l.url} target="_blank" rel="noreferrer">
              Open on {SOURCE_NAME[l.source] ?? l.source} <IconExternal width={16} height={16} />
            </a>
            <RefreshButton state={refresh.state} onClick={refresh.start} />
          </div>
          {(l.status === 'sold' || l.status === 'removed') && (
            <p className="gone-note">
              {l.status === 'sold' ? 'Sold' : 'Taken off the site'} · last seen {daysAgo(l.lastSeen)}. The link above is the car's original page; the site may now show
              a "sold" notice or similar cars instead.
            </p>
          )}
          <p className="checked muted">{l.checkedAt ? `Price and status checked ${timeAgo(l.checkedAt)}.` : `Last seen in search ${timeAgo(l.lastSeen)}.`}</p>

          {copies.length > 1 && <Copies copies={copies} current={l} onSwitch={onSwitch} />}

          <dl className="facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {reasons.length > 0 && (
            <ul className="reasons">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}

          <section className="modal-section">
            <h3>Price history</h3>
            <PriceChart points={l.history} current={l.price} until={l.status === 'sold' || l.status === 'removed' ? l.lastSeen : undefined} />
          </section>

          {(story || has.length > 0) && (
            <section className="modal-section">
              <h3>About the {story?.trim ?? 'variant'}</h3>
              {has.length > 0 && (
                <>
                  <div className="label">This car has</div>
                  <ul className="feature-list">
                    {has.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </>
              )}
              {story?.below && story.below.gains.length > 0 && <Diff title={`Over the ${story.below.trim}`} kind="plus" items={story.below.gains} />}
              {story?.above && story.above.misses.length > 0 && <Diff title={`The ${story.above.trim} adds`} kind="minus" items={story.above.misses} />}
              {story && <p className="hint">Compared using today's {l.model} line-up on CarWale; older model years can differ slightly.</p>}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * The same car listed more than once (on another site, or relisted).
 * Each row shows that listing's price and status; tap to view it here.
 */
function Copies({ copies, current, onSwitch }: { copies: Listing[]; current: Listing; onSwitch: (l: Listing) => void }) {
  const prices = copies.filter((c) => c.price && (c.status === 'available' || c.status === 'reserved')).map((c) => c.price!)
  const low = prices.length ? Math.min(...prices) : null
  return (
    <section className="copies-box">
      <div className="label">
        <IconLayers width={14} height={14} /> Listed {copies.length} times
      </div>
      <ul>
        {copies.map((c) => (
          <li key={c.id} className={c.id === current.id ? 'on' : ''}>
            <button type="button" onClick={() => onSwitch(c)} aria-current={c.id === current.id}>
              <span className="copy-site">
                {SOURCE_NAME[c.source] ?? c.source}
                <span className="muted">
                  {[c.sellerName, c.status === 'sold' || c.status === 'removed' ? `last seen ${daysAgo(c.lastSeen)}` : `listed ${daysAgo(c.firstSeen)}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className="copy-price">
                {rupees(c.price)}
                {c.price && low && c.price === low && prices.length > 1 && <em>Lowest</em>}
              </span>
              <span className={`avail ${c.status}`}>
                <i className="dot" aria-hidden="true" />
                {SHORT[c.status]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">Matched on year, variant, kilometres and owners. Prices often differ between sites.</p>
    </section>
  )
}

const SHORT: Record<Listing['status'], string> = { available: 'Available', reserved: 'Booked', sold: 'Sold', removed: 'Gone' }

function Diff({ title, kind, items }: { title: string; kind: 'plus' | 'minus'; items: string[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, 5)
  return (
    <div className={`diff ${kind}`}>
      <div className="label">{title}</div>
      <ul>
        {shown.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {items.length > 5 && (
        <button type="button" className="link" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `${items.length - 5} more`}
        </button>
      )}
    </div>
  )
}

function Carousel({ photos, status, stock }: { photos: string[]; status: Listing['status']; stock?: StockPhoto | null }) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState<Set<number>>(new Set())

  const go = (i: number) => {
    const el = track.current
    if (!el) return
    const next = (i + photos.length) % photos.length
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }

  // Arrow keys move between photos on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1)
      if (e.key === 'ArrowLeft') go(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={`carousel ${status !== 'available' ? 'dimmed' : ''}`}>
      <div className="carousel-track" ref={track} onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {(photos.length === 0 || broken.size === photos.length) && <StockImage stock={stock} className="slide" iconSize={56} />}
        {photos.map((src, i) =>
          broken.has(i) ? (
            broken.size === photos.length ? null : (
              <StockImage key={src} stock={stock} className="slide" iconSize={56} />
            )
          ) : (
            <img key={src} className="slide" src={src} alt={`Photo ${i + 1} of ${photos.length}`} loading={i < 2 ? 'eager' : 'lazy'} referrerPolicy="no-referrer" onError={() => setBroken(new Set(broken).add(i))} />
          ),
        )}
      </div>
      {photos.length > 1 && broken.size < photos.length && (
        <>
          <button type="button" className="carousel-arrow left" onClick={() => go(index - 1)} aria-label="Previous photo">
            <IconChevron dir="left" width={20} height={20} />
          </button>
          <button type="button" className="carousel-arrow right" onClick={() => go(index + 1)} aria-label="Next photo">
            <IconChevron width={20} height={20} />
          </button>
          <span className="carousel-count">
            {index + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  )
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  return daysAgo(iso)
}
