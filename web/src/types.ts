// Shared data shapes for the website. They mirror the database tables
// described in supabase/migrations and the tracker's Listing model.

export type Priority = 'high' | 'normal' | 'low'

export type Transmission = 'TC_AT' | 'DCT' | 'CVT' | 'AMT' | 'EV' | 'AT_UNKNOWN' | 'IMT' | 'MT'

/** A saved search: "tell me when a car like this is at or near this price". */
export interface Watch {
  id: string
  name: string
  active: boolean
  priority: Priority
  city: string
  /** Also watch the city's nearby cities (e.g. Jamshedpur for Ranchi). */
  includeNearby: boolean
  make: string
  model: string
  variants: string[] // empty = any variant
  yearFrom: number
  yearTo: number
  fuels: string[] // empty = any
  transmissions: Transmission[] // empty = any
  bodyTypes: string[]
  kmMax: number | null
  ownersMax: number | null // 1 = first owner only
  sellerTypes: string[]
  colours: string[]
  mustHave: string[] // features the car must have (checked against the reference catalogue)
  priceMin: number // the slider's range, in rupees
  priceMax: number
  alertPrice: number // the movable marker: alert at or below this
  closeBandPct: number // also flag up to this % above the marker
  createdAt: string
}

export interface PricePoint {
  date: string // YYYY-MM-DD
  price: number
  origin: 'live' | 'imported' // imported = from the owner's earlier notes
}

export interface Listing {
  id: string // "<source>:<source_id>"
  source: string
  city: string
  sourceId: string
  url: string
  make: string
  model: string
  variant: string
  year: number | null
  price: number | null
  originalPrice?: number | null
  km: number | null
  fuel: string | null
  transmission: Transmission
  owners: number | null
  area: string | null
  sellerType: string | null
  sellerName?: string | null
  status: 'available' | 'reserved' | 'sold' | 'removed'
  imageUrl?: string | null
  marketPrice?: number | null
  newPrice?: number | null
  features: string[]
  firstSeen: string
  lastSeen: string
  history: PricePoint[]
  /** All photos from the car's own page (empty until it has been opened once). */
  images: string[]
  /** From the car's own page: what it has, plus a few facts like insurance. */
  details: { features?: string[]; facts?: Record<string, string> }
  /** When the car's own page was last read. */
  checkedAt: string | null
  /** Shared by listings of the same car (on another site, or relisted). Null when listed once. */
  groupId: string | null
}

/** One current version of a model and its equipment, from CarWale. */
export interface ModelVersion {
  name: string // "HTK Plus Petrol 1.2L 5 Speed Manual"
  trim: string // "HTK Plus"
  fuel: string | null
  gearbox: string | null // same codes as Transmission
  price: number | null
  features: Record<string, string> // "Cruise Control" → "Yes", "Headlights" → "LED"
}

export type FlagKind = 'in_range' | 'close'

/** Why a listing showed up for a watch. */
export interface Flag {
  watchId: string
  listingId: string
  kind: FlagKind
  reasons: string[] // "New listing", "Price dropped ₹45,000", ...
  score: number
  createdAt: string
}

export interface Profile {
  id: string
  name: string
  email: string
  alertEmail: string // where email alerts go (defaults to the sign-in email)
  emailAlerts: boolean
  telegramLinked: boolean // the person has started the Telegram bot
  telegramLinkCode: string // private code in their bot link
  telegramAlerts: boolean
}

export interface CatalogueModel {
  name: string
  listings: number
  variants: string[] // ordered from the entry trim to the top trim
  variant_info?: Record<string, { from: number | null; current: boolean; other?: boolean; combos?: [string, string][] }> // combos: [fuel, gearbox] pairs it is sold with
  slugs: { carwale: string | null; cars24: string | null }
}

export interface CatalogueBrand {
  name: string
  listings: number
  luxury: boolean
  models: CatalogueModel[]
}

export interface Catalogue {
  generated: string
  brands: CatalogueBrand[]
  filters: {
    fuel: string[]
    transmission: { value: Transmission; label: string }[]
    body_type: string[]
    owners: { value: number; label: string }[]
    seller_type: { value: string; label: string }[]
    colour: string[]
    km_max: number[]
    year_range: [number, number]
    price_range: [number, number]
    features: string[]
  }
}

/** A paint colour of a model, with the maker's stock picture of it. */
export interface StockColour {
  name: string
  hex: string | null
  image: string
}

/** One generation (or facelift) of a model, with the dates it was sold and its stock pictures. */
export interface ModelGeneration {
  slug: string
  name: string
  /** "YYYY-MM-DD" launch date. */
  from: string | null
  /** "YYYY-MM-DD" end date; null while still on sale. */
  to: string | null
  image: string | null
  colours: StockColour[]
}
