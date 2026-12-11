// The whole website: sign-in, then four tabs.
//   Flagged      cars at or near your alert price, best deals first
//   Watches      your saved searches
//   All tracked  every listing seen for your watched models
//   Profile      name, WhatsApp number and alert consent

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Catalogue, Flag, Listing, Profile, Watch } from './types'
import { createStore } from './lib/store'
import { WatchEditor } from './components/WatchEditor'
import { CarCard } from './components/CarCard'
import { matchesFilters } from './lib/flags'
import { PRIORITY_LABEL, rupees } from './lib/format'
import { APP_NAME } from './lib/brand'

const store = createStore()
type Tab = 'flagged' | 'watches' | 'all' | 'profile'

export default function App() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null)
  const [user, setUser] = useState<{ id: string; email: string } | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('flagged')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [watches, setWatches] = useState<Watch[]>([])
  const [listings, setListings] = useState<Listing[]>([])
  const [flags, setFlags] = useState<Flag[]>([])
  const [editing, setEditing] = useState<Watch | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}catalogue.json`)
      .then((r) => r.json())
      .then(setCatalogue)
      .catch(() => setError('Could not load the car catalogue.'))
    store.currentUser().then(setUser)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [p, ws] = await Promise.all([store.getProfile(), store.listWatches()])
      const ls = await store.listListings(ws)
      setProfile(p)
      setWatches(ws)
      setListings(ls)
      setFlags(await store.listFlags(ws, ls))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    if (user) refresh()
  }, [user, refresh])

  if (user === undefined || !catalogue) return <div className="loading">Loading…</div>
  if (!user) return <SignIn onDone={() => store.currentUser().then(setUser)} />

  const saveWatch = async (w: Watch) => {
    await store.saveWatch(w)
    setEditing(null)
    refresh()
  }

  return (
    <div className="app">
      <header>
        <h1>{APP_NAME}</h1>
        <span className="city">Bangalore</span>
      </header>
      {store.mode === 'demo' && (
        <div className="banner">Preview mode: watches are saved in this browser, and listings are a snapshot of real Bangalore listings.</div>
      )}
      {error && (
        <div className="banner error" onClick={() => setError(null)}>
          {error}
        </div>
      )}

      <main>
        {editing ? (
          <WatchEditor
            catalogue={catalogue}
            initial={editing === 'new' ? undefined : editing}
            onSave={saveWatch}
            onCancel={() => setEditing(null)}
            onDelete={
              editing !== 'new'
                ? async () => {
                    await store.deleteWatch(editing.id)
                    setEditing(null)
                    refresh()
                  }
                : undefined
            }
          />
        ) : tab === 'flagged' ? (
          <FlaggedView flags={flags} listings={listings} watches={watches} onNew={() => setEditing('new')} />
        ) : tab === 'watches' ? (
          <WatchesView watches={watches} flags={flags} onEdit={setEditing} onNew={() => setEditing('new')} />
        ) : tab === 'all' ? (
          <AllView listings={listings} watches={watches} />
        ) : (
          <ProfileView
            profile={profile}
            onSave={async (p) => {
              await store.saveProfile(p)
              refresh()
            }}
            onSignOut={async () => {
              await store.signOut()
              setUser(null)
            }}
          />
        )}
      </main>

      {!editing && (
        <nav>
          {(
            [
              ['flagged', `Flagged${flags.length ? ` (${new Set(flags.map((f) => f.listingId)).size})` : ''}`],
              ['watches', 'Watches'],
              ['all', 'All tracked'],
              ['profile', 'Profile'],
            ] as [Tab, string][]
          ).map(([t, label]) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

function FlaggedView({ flags, listings, watches, onNew }: { flags: Flag[]; listings: Listing[]; watches: Watch[]; onNew: () => void }) {
  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings])
  if (!watches.length)
    return (
      <Empty title="No watches yet" body="Create a watch to start tracking a car.">
        <button className="primary" onClick={onNew}>
          New watch
        </button>
      </Empty>
    )
  if (!flags.length) return <Empty title="Nothing flagged yet" body="No current listing is at or near your alert prices. You'll get a WhatsApp message when one appears." />
  return (
    <div>
      {watches
        .filter((w) => flags.some((f) => f.watchId === w.id))
        .map((w) => (
          <section key={w.id}>
            <h2>
              {w.name} <small>alert at {rupees(w.alertPrice)}</small>
            </h2>
            <div className="cards">
              {flags
                .filter((f) => f.watchId === w.id)
                .map((f) => {
                  const l = byId.get(f.listingId)
                  return l ? <CarCard key={f.listingId} listing={l} flag={f} /> : null
                })}
            </div>
          </section>
        ))}
    </div>
  )
}

function WatchesView({ watches, flags, onEdit, onNew }: { watches: Watch[]; flags: Flag[]; onEdit: (w: Watch) => void; onNew: () => void }) {
  return (
    <div>
      <div className="row">
        <h2>Watches</h2>
        <span className="spacer" />
        <button className="primary" onClick={onNew}>
          New watch
        </button>
      </div>
      {!watches.length && <Empty title="No watches yet" body="A watch is a saved search with an alert price." />}
      <ul className="watch-list">
        {watches.map((w) => {
          const n = flags.filter((f) => f.watchId === w.id).length
          return (
            <li key={w.id} onClick={() => onEdit(w)} className={w.active ? '' : 'paused'}>
              <div>
                <strong>{w.name}</strong>
                <div className="muted">
                  {w.make} {w.model} · {w.yearFrom}–{w.yearTo} · alert at {rupees(w.alertPrice)} (+{w.closeBandPct}%)
                </div>
                <div className="muted">{w.active ? PRIORITY_LABEL[w.priority] : 'Paused'}</div>
              </div>
              <span className={`count ${n ? 'hot' : ''}`}>{n}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AllView({ listings, watches }: { listings: Listing[]; watches: Watch[] }) {
  const [watchId, setWatchId] = useState<string>(watches[0]?.id ?? '')
  const [sort, setSort] = useState<'price' | 'km' | 'year' | 'new'>('price')
  const w = watches.find((x) => x.id === watchId)
  const rows = listings
    .filter((l) => (w ? matchesFilters({ ...w, transmissions: w.transmissions }, l) : true))
    .sort((a, b) =>
      sort === 'price' ? (a.price ?? 0) - (b.price ?? 0) : sort === 'km' ? (a.km ?? 0) - (b.km ?? 0) : sort === 'year' ? (b.year ?? 0) - (a.year ?? 0) : b.firstSeen.localeCompare(a.firstSeen),
    )
  return (
    <div>
      <div className="row">
        <select value={watchId} onChange={(e) => setWatchId(e.target.value)}>
          <option value="">All watched models</option>
          {watches.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="price">Cheapest first</option>
          <option value="km">Lowest km first</option>
          <option value="year">Newest year first</option>
          <option value="new">Recently listed first</option>
        </select>
      </div>
      <p className="muted">{rows.length} listings</p>
      <div className="cards">
        {rows.map((l) => (
          <CarCard key={l.id} listing={l} />
        ))}
      </div>
    </div>
  )
}

function ProfileView({ profile, onSave, onSignOut }: { profile: Profile | null; onSave: (p: Profile) => void; onSignOut: () => void }) {
  const [p, setP] = useState<Profile | null>(profile)
  useEffect(() => setP(profile), [profile])
  if (!p) return null
  const set = (patch: Partial<Profile>) => setP({ ...p, ...patch })
  return (
    <div className="editor">
      <h2>Profile</h2>
      <label>
        Name
        <input value={p.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label>
        WhatsApp number
        <input value={p.whatsapp} placeholder="+91 98xxx xxxxx" onChange={(e) => set({ whatsapp: e.target.value })} />
      </label>
      <label className="inline consent">
        <input type="checkbox" checked={p.whatsappConsent} onChange={(e) => set({ whatsappConsent: e.target.checked })} />
        Send WhatsApp alerts to this number for new listings and price changes on my watches.
      </label>
      <section className="howto">
        <h3>Turn on WhatsApp alerts (one time, 2 minutes)</h3>
        <ol>
          <li>
            Save <strong>+34 621 34 34 03</strong> in your phone's contacts (the free CallMeBot alert service).
          </li>
          <li>
            Send it this WhatsApp message: <code>I allow callmebot to send me messages</code>
          </li>
          <li>Paste the API key it replies with below.</li>
        </ol>
        <label>
          CallMeBot API key
          <input value={p.callmebotKey} onChange={(e) => set({ callmebotKey: e.target.value.trim() })} />
        </label>
      </section>
      <div className="actions">
        <button className="danger" onClick={onSignOut}>
          Sign out
        </button>
        <span className="spacer" />
        <button className="primary" onClick={() => onSave(p)}>
          Save
        </button>
      </div>
    </div>
  )
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    try {
      if (mode === 'in') await store.signIn(email, password)
      else {
        await store.signUp(email, password, name, whatsapp)
        if (store.mode === 'live') setMsg('Check your email to confirm your account, then sign in.')
      }
      onDone()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
    }
  }
  return (
    <div className="signin">
      <h1>{APP_NAME}</h1>
      <p className="muted">Track used cars in Bangalore and get a WhatsApp alert when one hits your price.</p>
      <form onSubmit={submit}>
        {mode === 'up' && (
          <>
            <label>
              Name
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              WhatsApp number
              <input required value={whatsapp} placeholder="+91 98xxx xxxxx" onChange={(e) => setWhatsapp(e.target.value)} />
            </label>
            <p className="hint">This number will only be used to send you WhatsApp alerts about new listings and price changes on your watches.</p>
          </>
        )}
        <label>
          Email
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {store.mode === 'live' && (
          <label>
            Password
            <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <button className="primary wide" type="submit">
          {mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      {msg && <p className="banner">{msg}</p>}
      <button className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
    </div>
  )
}

function Empty({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p className="muted">{body}</p>
      {children}
    </div>
  )
}
