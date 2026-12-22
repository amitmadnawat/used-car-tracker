// One listing: photo, price, key facts, why it was flagged and its price trend.
// Tapping it opens the car's detail window (onOpen).

import { useState } from 'react'
import type { Flag, Listing } from '../types'
import { copiesNote } from '../lib/groups'
import { daysAgo, km, ordinal, rupees, SOURCE_NAME, TRANSMISSION_SHORT } from '../lib/format'
import { IconArrow, IconDown, IconLayers, IconPin } from './Icons'
import { StockImage } from './StockImage'
import type { StockPhoto } from '../lib/stock'

const STATUS_SHORT: Record<Listing['status'], string> = { available: 'Available', reserved: 'Booked', sold: 'Sold', removed: 'No longer listed' }

export function CarCard({ listing: l, copies, flag, stock, onOpen }: { listing: Listing; copies?: Listing[]; flag?: Flag; stock?: StockPhoto | null; onOpen: () => void }) {
  const also = copiesNote(l, copies)
  const [imgOk, setImgOk] = useState(true)
  const drop = l.originalPrice && l.price && l.originalPrice > l.price ? l.originalPrice - l.price : 0
  const live = l.history.map((p) => p.price)
  const firstPrice = live.length > 1 ? live[0] : null
  const fell = firstPrice && l.price && firstPrice > l.price ? firstPrice - l.price : 0
  // Reasons that are already shown elsewhere on the card are skipped.
  const reasons = (flag?.reasons ?? []).filter((r) => !/your alert price/.test(r))

  return (
    <article className={`car ${flag?.kind ?? ''} ${l.status !== 'available' ? 'unavailable' : ''}`} onClick={onOpen}>
      <button type="button" className="car-photo" aria-label={`Details of ${l.year} ${l.make} ${l.model} ${l.variant}`}>
        {l.imageUrl && imgOk ? (
          <img src={l.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
        ) : (
          <StockImage stock={stock} />
        )}
        {flag && (
          <span className="score" title="Deal score, 0 to 100">
            {flag.score}
          </span>
        )}
        <span className="source">{SOURCE_NAME[l.source] ?? l.source}</span>
      </button>

      <div className="car-body">
        <div className="car-status">
          {flag && (
            <span className={`match ${flag.kind}`}>
              <i className="dot" aria-hidden="true" />
              {flag.kind === 'in_range' ? 'In your range' : 'Close to your price'}
            </span>
          )}
          {also && (
            <span className="copies" title="The same car, listed more than once. Open it to compare.">
              <IconLayers width={14} height={14} /> {also}
            </span>
          )}
          {l.status !== 'available' && (
            <span className={`avail ${l.status}`}>
              <i className="dot" aria-hidden="true" />
              {STATUS_SHORT[l.status]}
            </span>
          )}
        </div>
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
            <IconPin width={14} height={14} /> {l.area ?? 'Bangalore'} · {l.status === 'sold' || l.status === 'removed' ? `last seen ${daysAgo(l.lastSeen)}` : daysAgo(l.firstSeen)}
          </span>
          <span className="open">
            Details <IconArrow width={14} height={14} />
          </span>
        </div>
      </div>
    </article>
  )
}
