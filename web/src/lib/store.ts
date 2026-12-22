// Data access for the website.
//
// Two interchangeable back ends:
//  * SupabaseStore: the real thing, used when VITE_SUPABASE_URL is set.
//  * DemoStore: keeps watches in this browser and shows a snapshot of real
//    listings from public/demo/listings.json. Used for previews and for
//    trying the app before the database exists.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Flag, Listing, ModelGeneration, ModelVersion, PricePoint, Profile, Watch } from '../types'
import { flagFor } from './flags'

export interface DataStore {
  readonly mode: 'demo' | 'live'
  currentUser(): Promise<{ id: string; email: string } | null>
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, name: string): Promise<void>
  signOut(): Promise<void>
  getProfile(): Promise<Profile | null>
  saveProfile(p: Profile): Promise<void>
  listWatches(): Promise<Watch[]>
  saveWatch(w: Watch): Promise<Watch>
  deleteWatch(id: string): Promise<void>
  /** Listings for the models the user watches, with price history. */
  listListings(watches: Watch[]): Promise<Listing[]>
  /** Flags for the user's watches, best first. */
  listFlags(watches: Watch[], listings: Listing[]): Promise<Flag[]>
  /** Current versions of a model with their equipment (empty if not read yet). */
  modelVersions(make: string, model: string): Promise<ModelVersion[]>
  /** Generations with stock pictures for these models, keyed "Make|Model", newest first. */
  modelGenerations(watches: Watch[]): Promise<Record<string, ModelGeneration[]>>
  /**
   * Ask for fresh data now: these cars only, or (no ids) all of the person's
   * watches. Returns when the request was accepted; the data arrives a minute
   * or two later, see refreshDone.
   */
  requestRefresh(listingIds?: string[]): Promise<string>
  /** True once the refresh started at `since` has saved its results. */
  refreshDone(since: string, listingIds?: string[]): Promise<boolean>
  /** A link that lets someone else add a copy of this watch (and its results) to their account. */
  shareLink(w: Watch): Promise<string>
  /** What a share link holds, or null if it no longer works. */
  previewShare(code: string): Promise<SharedWatch | null>
  /** Add a copy of a shared watch, with its current results, to the signed-in person. */
  importShare(code: string): Promise<void>
}

export interface SharedWatch {
  watch: Watch
  /** First name of the person who shared it. */
  sharedBy: string
  /** Cars the watch has found so far. */
  results: number
  /** True when it is the signed-in person's own watch. */
  own: boolean
}

/** The address someone opens to add a shared watch. */
function shareUrl(code: string): string {
  return `${window.location.origin}/?share=${encodeURIComponent(code)}`
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export function createStore(): DataStore {
  return url && anonKey ? new SupabaseStore(createClient(url, anonKey)) : new DemoStore()
}

export function newId(): string {
  return crypto.randomUUID()
}

// ---------------------------------------------------------------------------
// Demo store
// ---------------------------------------------------------------------------

const DEMO_KEY = 'uct-demo-v1'

interface DemoState {
  profile: Profile
  watches: Watch[]
}

class DemoStore implements DataStore {
  readonly mode = 'demo' as const
  private cache: Listing[] | null = null

  private load(): DemoState | null {
    const raw = localStorage.getItem(DEMO_KEY)
    return raw ? (JSON.parse(raw) as DemoState) : null
  }

  private save(state: DemoState) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(state))
  }

  async currentUser() {
    const s = this.load()
    return s ? { id: s.profile.id, email: s.profile.email } : null
  }

  async signIn(email: string) {
    const s = this.load()
    if (!s) await this.signUp(email, '', email.split('@')[0])
  }

  async signUp(email: string, _password: string, name: string) {
    const res = await fetch(`${import.meta.env.BASE_URL}demo/watches.json`)
    const watches: Watch[] = res.ok ? await res.json() : []
    this.save({
      profile: { id: newId(), name, email, alertEmail: email, emailAlerts: true, telegramLinked: false, telegramLinkCode: newId().replace(/-/g, ''), telegramAlerts: true },
      watches,
    })
  }

  async signOut() {
    localStorage.removeItem(DEMO_KEY)
  }

  async getProfile() {
    return this.load()?.profile ?? null
  }

  async saveProfile(p: Profile) {
    const s = this.load()
    if (s) this.save({ ...s, profile: p })
  }

  async listWatches() {
    return (this.load()?.watches ?? []).map((w) => ({ ...w, includeNearby: w.includeNearby ?? true }))
  }

  async saveWatch(w: Watch) {
    const s = this.load()
    if (!s) throw new Error('Not signed in')
    const others = s.watches.filter((x) => x.id !== w.id)
    this.save({ ...s, watches: [...others, w] })
    return w
  }

  async deleteWatch(id: string) {
    const s = this.load()
    if (s) this.save({ ...s, watches: s.watches.filter((w) => w.id !== id) })
  }

  // Preview mode keeps watches in this browser only, so the link carries the
  // watch itself. Its results are worked out again on the other side.
  async shareLink(w: Watch) {
    const { id: _id, createdAt: _c, ...rest } = w
    return shareUrl(`d.${toBase64Url(JSON.stringify(rest))}`)
  }

  async previewShare(code: string) {
    try {
      if (!code.startsWith('d.')) return null
      const watch = { ...(JSON.parse(fromBase64Url(code.slice(2))) as Watch), id: '' }
      const results = new Set(computeFlags([{ ...watch, id: 'preview' }], await this.listListings()).map((f) => f.listingId)).size
      return { watch, sharedBy: '', results, own: false }
    } catch {
      return null
    }
  }

  async importShare(code: string) {
    const shared = await this.previewShare(code)
    if (!shared) throw new Error('This share link no longer works')
    await this.saveWatch({ ...shared.watch, id: newId(), createdAt: new Date().toISOString() })
  }

  async listListings() {
    if (!this.cache) {
      const res = await fetch(`${import.meta.env.BASE_URL}demo/listings.json`)
      const raw: Listing[] = res.ok ? await res.json() : []
      this.cache = raw.map((l) => ({ ...l, images: l.images ?? [], details: l.details ?? {}, checkedAt: l.checkedAt ?? null, groupId: l.groupId ?? null, city: l.city || 'Bangalore' }))
    }
    return this.cache
  }

  async listFlags(watches: Watch[], listings: Listing[]) {
    return computeFlags(watches, listings)
  }

  private versions: Record<string, ModelVersion[]> | null = null

  async modelVersions(make: string, model: string) {
    if (!this.versions) {
      const res = await fetch(`${import.meta.env.BASE_URL}demo/model_features.json`)
      this.versions = res.ok ? await res.json() : {}
    }
    return this.versions?.[`${make}|${model}`] ?? []
  }

  async modelGenerations() {
    const res = await fetch(`${import.meta.env.BASE_URL}demo/model_generations.json`)
    return res.ok ? ((await res.json()) as Record<string, ModelGeneration[]>) : {}
  }

  // Preview mode has no tracker behind it: pretend the refresh took a few seconds.
  async requestRefresh() {
    return new Date().toISOString()
  }

  async refreshDone(since: string) {
    return Date.now() - Date.parse(since) > 3000
  }
}

export function computeFlags(watches: Watch[], listings: Listing[]): Flag[] {
  const flags: Flag[] = []
  for (const w of watches.filter((x) => x.active)) {
    for (const l of listings) {
      const f = flagFor(w, l)
      if (f) flags.push(f)
    }
  }
  return flags.sort((a, b) => b.score - a.score)
}

// ---------------------------------------------------------------------------
// Supabase store
// ---------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */

function watchToRow(w: Watch, userId: string) {
  return {
    id: w.id,
    user_id: userId,
    name: w.name,
    active: w.active,
    priority: w.priority,
    city: w.city,
    include_nearby: w.includeNearby,
    make: w.make,
    model: w.model,
    variants: w.variants,
    year_from: w.yearFrom,
    year_to: w.yearTo,
    fuels: w.fuels,
    transmissions: w.transmissions,
    body_types: w.bodyTypes,
    km_max: w.kmMax,
    owners_max: w.ownersMax,
    seller_types: w.sellerTypes,
    colours: w.colours,
    must_have: w.mustHave,
    price_min: w.priceMin,
    price_max: w.priceMax,
    alert_price: w.alertPrice,
    close_band_pct: w.closeBandPct,
  }
}

function rowToWatch(r: any): Watch {
  return {
    id: r.id,
    name: r.name,
    active: r.active,
    priority: r.priority,
    city: r.city,
    includeNearby: r.include_nearby ?? true,
    make: r.make,
    model: r.model,
    variants: r.variants ?? [],
    yearFrom: r.year_from,
    yearTo: r.year_to,
    fuels: r.fuels ?? [],
    transmissions: r.transmissions ?? [],
    bodyTypes: r.body_types ?? [],
    kmMax: r.km_max,
    ownersMax: r.owners_max,
    sellerTypes: r.seller_types ?? [],
    colours: r.colours ?? [],
    mustHave: r.must_have ?? [],
    priceMin: r.price_min,
    priceMax: r.price_max,
    alertPrice: r.alert_price,
    closeBandPct: Number(r.close_band_pct),
    createdAt: r.created_at,
  }
}

function rowToListing(r: any, history: PricePoint[]): Listing {
  return {
    id: r.id,
    source: r.source,
    sourceId: r.source_id,
    city: r.city ?? '',
    url: r.url,
    make: r.make,
    model: r.model,
    variant: r.variant ?? '',
    year: r.year,
    price: r.price,
    originalPrice: r.original_price,
    km: r.km,
    fuel: r.fuel,
    transmission: r.transmission,
    owners: r.owners,
    area: r.area,
    sellerType: r.seller_type,
    sellerName: r.seller_name,
    status: r.status,
    imageUrl: r.image_url,
    marketPrice: r.market_price,
    newPrice: r.new_price,
    features: r.features ?? [],
    firstSeen: r.first_seen,
    lastSeen: r.last_seen,
    history,
    images: r.images ?? [],
    details: r.details ?? {},
    checkedAt: r.checked_at ?? null,
    groupId: r.group_id ?? null,
  }
}

class SupabaseStore implements DataStore {
  readonly mode = 'live' as const
  private db: SupabaseClient
  constructor(db: SupabaseClient) {
    this.db = db
  }

  private async uid(): Promise<string> {
    const { data } = await this.db.auth.getUser()
    if (!data.user) throw new Error('Not signed in')
    return data.user.id
  }

  async currentUser() {
    const { data } = await this.db.auth.getUser()
    return data.user ? { id: data.user.id, email: data.user.email ?? '' } : null
  }

  async signIn(email: string, password: string) {
    const { error } = await this.db.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async signUp(email: string, password: string, name: string) {
    // emailRedirectTo: the confirmation link returns to this same site.
    const { error } = await this.db.auth.signUp({
      email,
      password,
      options: { data: { name }, emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
    })
    if (error) throw error
  }

  async signOut() {
    await this.db.auth.signOut()
  }

  async getProfile(): Promise<Profile | null> {
    const id = await this.uid()
    const { data: user } = await this.db.auth.getUser()
    const { data } = await this.db.from('profiles').select('*').eq('id', id).maybeSingle()
    if (!data) return null
    return {
      id,
      name: data.name ?? '',
      email: user.user?.email ?? '',
      alertEmail: data.alert_email || user.user?.email || '',
      emailAlerts: !!data.email_alerts,
      telegramLinked: !!data.telegram_chat_id,
      telegramLinkCode: data.telegram_link_code ?? '',
      telegramAlerts: !!data.telegram_alerts,
    }
  }

  async saveProfile(p: Profile) {
    // Only these columns are editable by the person; the Telegram chat id
    // and link code are managed by the tracker.
    const { error } = await this.db
      .from('profiles')
      .update({ name: p.name, alert_email: p.alertEmail, email_alerts: p.emailAlerts, telegram_alerts: p.telegramAlerts })
      .eq('id', p.id)
    if (error) throw error
  }

  async listWatches() {
    const { data, error } = await this.db.from('watches').select('*').order('created_at')
    if (error) throw error
    return (data ?? []).map(rowToWatch)
  }

  async saveWatch(w: Watch) {
    const { data, error } = await this.db.from('watches').upsert(watchToRow(w, await this.uid())).select().single()
    if (error) throw error
    return rowToWatch(data)
  }

  async deleteWatch(id: string) {
    const { error } = await this.db.from('watches').delete().eq('id', id)
    if (error) throw error
  }

  async shareLink(w: Watch) {
    // One link per watch: reuse it if it already exists.
    const { data: found, error } = await this.db.from('watch_shares').select('code').eq('watch_id', w.id).maybeSingle()
    if (error) throw error
    if (found) return shareUrl(found.code)
    const { data, error: insertError } = await this.db.from('watch_shares').insert({ watch_id: w.id }).select('code').single()
    if (insertError) throw insertError
    return shareUrl(data.code)
  }

  async previewShare(code: string) {
    const { data, error } = await this.db.rpc('preview_shared_watch', { share_code: code })
    if (error || !data) return null
    return { watch: rowToWatch({ ...data.watch, id: '' }), sharedBy: data.shared_by ?? '', results: Number(data.results ?? 0), own: !!data.own }
  }

  async importShare(code: string) {
    const { error } = await this.db.rpc('import_shared_watch', { share_code: code })
    if (error) throw new Error(error.message)
  }

  async listListings(watches: Watch[]) {
    const models = [...new Set(watches.map((w) => w.model))]
    if (!models.length) return []
    const { data, error } = await this.db.from('listings').select('*').in('model', models)
    if (error) throw error
    const rows = data ?? []
    const ids = rows.map((r: any) => r.id)
    const history: Record<string, PricePoint[]> = {}
    for (let i = 0; i < ids.length; i += 200) {
      const { data: prices } = await this.db
        .from('listing_prices')
        .select('listing_id, price, seen_at, origin')
        .in('listing_id', ids.slice(i, i + 200))
        .order('seen_at')
      for (const p of prices ?? []) {
        ;(history[p.listing_id] ??= []).push({ date: p.seen_at.slice(0, 10), price: p.price, origin: p.origin })
      }
    }
    return rows.map((r: any) => rowToListing(r, history[r.id] ?? []))
  }

  async listFlags(watches: Watch[], listings: Listing[]) {
    // The tracker stores flags; if none exist yet (fresh setup), compute them
    // in the browser with the same rules so the page is never empty.
    const { data } = await this.db.from('flags').select('*').in('watch_id', watches.map((w) => w.id))
    if (!data || !data.length) return computeFlags(watches, listings)
    return data
      .map((r: any) => ({
        watchId: r.watch_id,
        listingId: r.listing_id,
        kind: r.kind,
        reasons: r.reasons ?? [],
        score: r.score,
        createdAt: r.created_at,
      }))
      .sort((a: Flag, b: Flag) => b.score - a.score)
  }

  async modelVersions(make: string, model: string) {
    const { data } = await this.db.from('model_features').select('versions').eq('make', make).eq('model', model).maybeSingle()
    return (data?.versions ?? []) as ModelVersion[]
  }

  async modelGenerations(watches: Watch[]) {
    const models = [...new Set(watches.map((w) => w.model))]
    if (!models.length) return {}
    const { data } = await this.db.from('model_features').select('make, model, generations').in('model', models)
    return Object.fromEntries((data ?? []).map((r: any) => [`${r.make}|${r.model}`, (r.generations ?? []) as ModelGeneration[]]))
  }

  async requestRefresh(listingIds?: string[]) {
    // The site's own /api/refresh endpoint starts the tracker on GitHub Actions.
    const { data } = await this.db.auth.getSession()
    const res = await fetch('/api/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ listings: listingIds ?? [] }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.message || body.error || `Refresh failed (${res.status})`)
    return body.started as string
  }

  async refreshDone(since: string, listingIds?: string[]) {
    if (listingIds?.length) {
      const { data } = await this.db.from('listings').select('checked_at').in('id', listingIds)
      return (data ?? []).every((r: any) => r.checked_at && Date.parse(r.checked_at) >= Date.parse(since))
    }
    const { data } = await this.db.from('watches').select('last_checked_at').eq('active', true)
    return (data ?? []).every((r: any) => r.last_checked_at && Date.parse(r.last_checked_at) >= Date.parse(since))
  }
}

// Unicode-safe base64url, for preview-mode share links.
function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}
