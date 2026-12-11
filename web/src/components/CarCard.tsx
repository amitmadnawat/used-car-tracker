// One listing: photo, price, key facts, why it was flagged and its price trend.

import { useState } from 'react'
import type { Flag, Listing } from '../types'
import { daysAgo, km, ordinal, rupees, TRANSMISSION_SHORT } from '../lib/format'
import { Sparkline } from './Sparkline'
import { IconArrow, IconCar, IconDown, IconPin } from './Icons'

const SOURCE_NAME: Record<string, string> = { cars24: 'Cars24', carwale: 'CarWale', cardekho: 'CarDekho', olx: 'OLX', manual: 'Added by hand' }

export function CarCard({ listing: l, flag }: { listing: Listing; flag?: Flag }) {
  const [imgOk, setImgOk] = useState(true)
  const drop = l.originalPrice && l.price && l.originalPrice > l.price ? l.originalPrice - l.price : 0
  const live = l.history.map((p) => p.price)
  const firstPrice = live.length > 1 ? live[0] : null
  const fell = firstPrice && l.price && firstPrice > l.price ? firstPrice - l.price : 0
  // Reasons that are already shown elsewhere on the card are skipped.
  const reasons = (flag?.reasons ?? []).filter((r) => !/your alert price/.test(r))

  return (
    <article className={`car ${flag?.kind ?? ''}`}>
      <a className="car-photo" href={l.url} target="_blank" rel="noreferrer" aria-label={`Open on ${SOURCE_NAME[l.source] ?? l.source}`}>
        {l.imageUrl && imgOk ? (
          <img src={l.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
        ) : (
          <div className="car-placeholder">
            <IconCar width={44} height={44} />
          </div>
        )}
        <div className="photo-tags">
          {flag && <span className={`tag ${flag.kind}`}>{flag.kind === 'in_range' ? 'In your range' : 'Close to your price'}</span>}
          {l.status === 'reserved' && <span className="tag reserved">Reserved</span>}
        </div>
        {flag && (
          <span className="score" title="Deal score, 0 to 100">
            {flag.score}
          </span>
        )}
        <span className="source">{SOURCE_NAME[l.source] ?? l.source}</span>
      </a>

      <div className="car-body">
        <div className="car-title">
          <h3>
            {l.year} {l.make} {l.model}
          </h3>
          <span className="variant">{l.variant}</span>
        </div>

        <div className="car-price">
          <span className="now">{rupees(l.price)}</span>
          {drop > 0 && <span className="was">{rupees(l.originalPrice)}</span>}
          {fell > 0 && (
            <span className="fell">
              <IconDown width={14} height={14} /> {rupees(fell)}
            </span>
          )}
        </div>

        <div className="specs">
          <span>{km(l.km)}</span>
          <span>{l.fuel ?? '—'}</span>
          <span>{TRANSMISSION_SHORT[l.transmission]}</span>
          <span>{ordinal(l.owners)} owner</span>
        </div>

        {reasons.length > 0 && (
          <ul className="reasons">
            {reasons.slice(0, 3).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}

        <div className="car-foot">
          <span className="where">
            <IconPin width={14} height={14} /> {l.area ?? 'Bangalore'} · {daysAgo(l.firstSeen)}
          </span>
          <Sparkline points={l.history} />
          <a href={l.url} target="_blank" rel="noreferrer" className="open">
            View <IconArrow width={14} height={14} />
          </a>
        </div>
      </div>
    </article>
  )
}
