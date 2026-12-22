// The maker's picture of the model, shown when a listing has no photo,
// with a clear "Stock photo" label so it isn't mistaken for the real car.

import { useState } from 'react'
import type { StockPhoto } from '../lib/stock'
import { stockNote } from '../lib/stock'
import { IconCar } from './Icons'

export function StockImage({ stock, className = '', iconSize = 44 }: { stock: StockPhoto | null | undefined; className?: string; iconSize?: number }) {
  const [ok, setOk] = useState(true)
  if (!stock || !ok)
    return (
      <div className={`car-placeholder ${className}`}>
        <IconCar width={iconSize} height={iconSize} />
      </div>
    )
  return (
    <div className={`stock-photo ${className}`} title={stockNote(stock)}>
      <img src={stock.image} alt={`Stock picture of the model in ${stock.colour}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} />
      <span className="stock-label">Stock photo{stock.matched ? ` · ${stock.colour}` : ''}</span>
    </div>
  )
}
