// One listing, with why it was flagged and its price history.

import type { Flag, Listing } from '../types'
import { daysAgo, km, ordinal, rupees, TRANSMISSION_SHORT } from '../lib/format'
import { Sparkline } from './Sparkline'

const SOURCE_NAME: Record<string, string> = { cars24: 'Cars24', carwale: 'CarWale', cardekho: 'CarDekho', olx: 'OLX', manual: 'Added by hand' }

export function CarCard({ listing: l, flag }: { listing: Listing; flag?: Flag }) {
  const drop = l.originalPrice && l.price && l.originalPrice > l.price ? l.originalPrice - l.price : 0
  return (
    <article className={`card ${flag?.kind ?? ''}`}>
      {l.imageUrl && <img src={l.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer"
          onError={(e) => (e.currentTarget.style.display = 'none')} />}
      <div className="card-body">
        <div className="card-top">
          <h4>
            {l.year} {l.make} {l.model}
          </h4>
          {flag && <span className={`badge ${flag.kind}`}>{flag.kind === 'in_range' ? 'In range' : 'Close'}</span>}
          {l.status === 'reserved' && <span className="badge reserved">Reserved</span>}
        </div>
        <div className="variant">{l.variant}</div>
        <div className="price">
          {rupees(l.price)}
          {drop > 0 && <span className="was">{rupees(l.originalPrice)}</span>}
        </div>
        <div className="facts">
          {km(l.km)} · {l.fuel ?? '—'} · {TRANSMISSION_SHORT[l.transmission]} · {ordinal(l.owners)} owner
        </div>
        <div className="facts muted">
          {SOURCE_NAME[l.source] ?? l.source} · {l.area ?? 'Bangalore'} · first seen {daysAgo(l.firstSeen)}
        </div>
        {flag && (
          <ul className="reasons">
            {flag.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        <div className="card-foot">
          <Sparkline points={l.history} />
          {flag && <span className="score" title="Deal score, 0 to 100">{flag.score}</span>}
          <a href={l.url} target="_blank" rel="noreferrer">
            View listing ↗
          </a>
        </div>
      </div>
    </article>
  )
}
