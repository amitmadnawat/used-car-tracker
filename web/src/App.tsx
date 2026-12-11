// The whole website: sign-in, then four sections.
//   Matches      cars at or near your alert price, best deals first
//   Watches      your saved searches
//   All cars     every listing seen for your watched models
//   Profile      name and alert settings (email, Telegram)
//
// Layout: a sidebar on wide screens, a top bar plus bottom tab bar on phones.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Catalogue, Flag, Listing, Profile, Watch } from './types'
import { createStore } from './lib/store'
import { WatchEditor } from './components/WatchEditor'
import { CarCard } from './components/CarCard'
import { matchesFilters } from './lib/flags'
import { PRIORITY_LABEL, rupees, lakh } from './lib/format'
import { APP_NAME } from './lib/brand'
import { IconBell, IconGrid, IconPlus, IconSpark, IconUser, IconMail, IconTelegram, Logo, IconCar } from './components/Icons'

const store = createStore()
type Tab = 'flagged' | 'watches' | 'all' | 'profile'

const TABS: { id: Tab; label: string; icon: typeof IconSpark }[] = [
  { id: 'flagged', label: 'Matches', icon: IconSpark },
  { id: 'watches', label: 'Watches', icon: IconBell },
  { id: 'all', label: 'All cars', icon: IconGrid },
  { id: 'profile', label: 'Profile', icon: IconUser },
]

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

  // Scroll to the top when switching sections, like a native app.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab, editing])

  if (user === undefined || !catalogue)
    return (
      <div className="splash">
        <Logo size={48} />
      </div>
    )
  if (!user) return <SignIn onDone={() => store.currentUser().then(setUser)} />

  const saveWatch = async (w: Watch) => {
    await store.saveWatch(w)
    setEditing(null)
    setTab('watches')
    refresh()
  }
  const flaggedCars = new Set(flags.map((f) => f.listingId)).size
  const go = (t: Tab) => {
    setEditing(null)
    setTab(t)
  }

  return (
    <div className="shell">
      {/* Sidebar (tablet and desktop) */}
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <span>{APP_NAME}</span>
        </div>
        <button className="primary new-watch" onClick={() => setEditing('new')}>
          <IconPlus width={18} height={18} /> New watch
        </button>
        <nav className="side-nav">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={!editing && tab === id ? 'on' : ''} onClick={() => go(id)}>
              <Icon />
              <span>{label}</span>
              {id === 'flagged' && flaggedCars > 0 && <span className="pill">{flaggedCars}</span>}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className="avatar">{(profile?.name || user.email || '?').slice(0, 1).toUpperCase()}</div>
          <div className="who">
            <strong>{profile?.name || 'You'}</strong>
            <span>Bangalore</span>
          </div>
        </div>
      </aside>

      {/* Top bar (phones) */}
      <header className="topbar">
        <div className="brand">
          <Logo size={28} />
          <span>{APP_NAME}</span>
        </div>
        <button className="icon-btn primary" aria-label="New watch" onClick={() => setEditing('new')}>
          <IconPlus width={20} height={20} />
        </button>
      </header>

      <main className="content">
        {store.mode === 'demo' && (
          <div className="banner">
            <strong>Preview mode.</strong> Watches are saved in this browser and the cars are a snapshot of real Bangalore listings.
          </div>
        )}
        {error && (
          <div className="banner error" role="alert" onClick={() => setError(null)}>
            {error}
          </div>
        )}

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
          <FlaggedView profile={profile} flags={flags} listings={listings} watches={watches} onNew={() => setEditing('new')} />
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

      {/* Bottom tab bar (phones) */}
      {!editing && (
        <nav className="tabbar">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>
              <span className="tab-icon">
                <Icon />
                {id === 'flagged' && flaggedCars > 0 && <span className="dot-count">{flaggedCars}</span>}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

/** Time-appropriate greeting; late night and very early morning get a neutral one. */
function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 22) return 'Good evening'
  return 'Welcome back'
}

function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {children}
    </div>
  )
}

function FlaggedView({ profile, flags, listings, watches, onNew }: { profile: Profile | null; flags: Flag[]; listings: Listing[]; watches: Watch[]; onNew: () => void }) {
  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings])
  const raw = (profile?.name || '').trim().split(' ')[0]
  const first = raw ? raw[0].toUpperCase() + raw.slice(1) : ''
  const greeting = greetingFor(new Date().getHours())

  if (!watches.length)
    return (
      <>
        <PageHead title={`${greeting}${first ? `, ${first}` : ''}`} />
        <Empty icon={<IconCar width={36} height={36} />} title="Start with a watch" body="Tell us the car you want and the price you'd pay. We'll check Cars24 and CarWale for you and alert you when one fits.">
          <button className="primary" onClick={onNew}>
            <IconPlus width={18} height={18} /> Create a watch
          </button>
        </Empty>
      </>
    )

  const inRange = flags.filter((f) => f.kind === 'in_range')
  const best = [...flags].sort((a, b) => b.score - a.score)[0]
  const bestCar = best ? byId.get(best.listingId) : undefined
  const tracked = listings.filter((l) => watches.some((w) => matchesFilters(w, l))).length

  return (
    <>
      <PageHead title={`${greeting}${first ? `, ${first}` : ''}`} sub={flags.length ? 'Here are the cars worth a look right now.' : undefined} />
      <div className="stats">
        <div className="stat">
          <span className="stat-num">{new Set(inRange.map((f) => f.listingId)).size}</span>
          <span className="stat-label">In your range</span>
        </div>
        <div className="stat">
          <span className="stat-num">{new Set(flags.filter((f) => f.kind === 'close').map((f) => f.listingId)).size}</span>
          <span className="stat-label">Close to it</span>
        </div>
        <div className="stat">
          <span className="stat-num">{tracked}</span>
          <span className="stat-label">Matching cars tracked</span>
        </div>
        <div className="stat accent">
          <span className="stat-num">{bestCar?.price ? lakh(bestCar.price) : '—'}</span>
          <span className="stat-label">Top deal{bestCar ? `: ${bestCar.year} ${bestCar.model}` : ''}</span>
        </div>
      </div>

      {!flags.length && <Empty title="Nothing at your price yet" body="No current listing is at or near your alert prices. We'll alert you the moment one appears." />}

      {watches
        .filter((w) => flags.some((f) => f.watchId === w.id))
        .map((w) => (
          <section key={w.id} className="group">
            <div className="group-head">
              <h2>{w.name || `${w.make} ${w.model}`}</h2>
              <span className="muted">Alert at {rupees(w.alertPrice)}</span>
            </div>
            <div className="cards">
              {flags
                .filter((f) => f.watchId === w.id)
                .sort((a, b) => b.score - a.score)
                .map((f) => {
                  const l = byId.get(f.listingId)
                  return l ? <CarCard key={f.listingId} listing={l} flag={f} /> : null
                })}
            </div>
          </section>
        ))}
    </>
  )
}

function WatchesView({ watches, flags, onEdit, onNew }: { watches: Watch[]; flags: Flag[]; onEdit: (w: Watch) => void; onNew: () => void }) {
  return (
    <>
      <PageHead title="Watches" sub="Saved searches. Tap one to change filters, price or priority.">
        <button className="primary hide-phone" onClick={onNew}>
          <IconPlus width={18} height={18} /> New watch
        </button>
      </PageHead>
      {!watches.length && <Empty icon={<IconBell width={36} height={36} />} title="No watches yet" body="A watch is a saved search with an alert price." />}
      <div className="watch-grid">
        {watches.map((w) => {
          const n = new Set(flags.filter((f) => f.watchId === w.id).map((f) => f.listingId)).size
          return (
            <button key={w.id} onClick={() => onEdit(w)} className={`watch-card ${w.active ? '' : 'paused'}`}>
              <div className="watch-top">
                <span className={`prio prio-${w.priority}`}>{w.active ? PRIORITY_LABEL[w.priority].split(' ·')[0] : 'Paused'}</span>
                <span className={`count ${n ? 'hot' : ''}`}>{n ? `${n} match${n > 1 ? 'es' : ''}` : 'No matches'}</span>
              </div>
              <strong className="watch-name">{w.name || `${w.make} ${w.model}`}</strong>
              <span className="muted">
                {w.make} {w.model} · {w.yearFrom}–{w.yearTo}
              </span>
              <div className="watch-price">
                <span>
                  Alert at <strong>{lakh(w.alertPrice)}</strong>
                </span>
                <span className="muted">+{w.closeBandPct}% close band</span>
              </div>
            </button>
          )
        })}
      </div>
    </>
  )
}

function AllView({ listings, watches }: { listings: Listing[]; watches: Watch[] }) {
  const [watchId, setWatchId] = useState<string>(watches[0]?.id ?? '')
  const [sort, setSort] = useState<'price' | 'km' | 'year' | 'new'>('price')
  const w = watches.find((x) => x.id === watchId)
  const rows = listings
    .filter((l) => (w ? matchesFilters(w, l) : true))
    .sort((a, b) =>
      sort === 'price' ? (a.price ?? 0) - (b.price ?? 0) : sort === 'km' ? (a.km ?? 0) - (b.km ?? 0) : sort === 'year' ? (b.year ?? 0) - (a.year ?? 0) : b.firstSeen.localeCompare(a.firstSeen),
    )
  return (
    <>
      <PageHead title="All cars" sub={`${rows.length} listings on Cars24 and CarWale`} />
      <div className="toolbar">
        <select value={watchId} onChange={(e) => setWatchId(e.target.value)} aria-label="Filter by watch">
          <option value="">All watched models</option>
          {watches.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name || `${x.make} ${x.model}`}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
          <option value="price">Cheapest first</option>
          <option value="km">Lowest km first</option>
          <option value="year">Newest year first</option>
          <option value="new">Recently listed first</option>
        </select>
      </div>
      <div className="cards">
        {rows.map((l) => (
          <CarCard key={l.id} listing={l} />
        ))}
      </div>
    </>
  )
}

const TELEGRAM_BOT = import.meta.env.VITE_TELEGRAM_BOT

function ProfileView({ profile, onSave, onSignOut }: { profile: Profile | null; onSave: (p: Profile) => void; onSignOut: () => void }) {
  const [p, setP] = useState<Profile | null>(profile)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    setP(profile)
  }, [profile])
  if (!p) return null
  const set = (patch: Partial<Profile>) => {
    setSaved(false)
    setP({ ...p, ...patch })
  }
  const emailOn = p.emailAlerts && !!p.alertEmail
  const telegramOn = p.telegramAlerts && p.telegramLinked
  return (
    <div className="narrow">
      <PageHead title="Profile" sub={p.email} />
      <section className="panel">
        <h3>About you</h3>
        <label>
          Name
          <input value={p.name} autoComplete="name" onChange={(e) => set({ name: e.target.value })} />
        </label>
      </section>

      <section className="panel">
        <div className="panel-title">
          <span className="channel mail">
            <IconMail />
          </span>
          <div>
            <h3>Email alerts</h3>
            <span className={`status ${emailOn ? 'on' : ''}`}>{emailOn ? 'On' : 'Off'}</span>
          </div>
        </div>
        <label>
          Send alerts to
          <input type="email" inputMode="email" autoComplete="email" value={p.alertEmail} onChange={(e) => set({ alertEmail: e.target.value.trim() })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={p.emailAlerts} onChange={(e) => set({ emailAlerts: e.target.checked })} />
          <span>Email me about new listings and price drops on my watches.</span>
        </label>
      </section>

      <section className="panel">
        <div className="panel-title">
          <span className="channel tg">
            <IconTelegram />
          </span>
          <div>
            <h3>Telegram alerts</h3>
            <span className={`status ${telegramOn ? 'on' : ''}`}>{p.telegramLinked ? (p.telegramAlerts ? 'On' : 'Paused') : 'Not connected'}</span>
          </div>
        </div>
        {p.telegramLinked ? (
          <label className="check">
            <input type="checkbox" checked={p.telegramAlerts} onChange={(e) => set({ telegramAlerts: e.target.checked })} />
            <span>Send alerts to my Telegram.</span>
          </label>
        ) : TELEGRAM_BOT && p.telegramLinkCode ? (
          <>
            <p className="muted">Instant alerts in the free Telegram app. Tap the button, then press Start in Telegram. Your account connects at the next check (within a few hours).</p>
            <a className="button tg-btn" href={`https://t.me/${TELEGRAM_BOT}?start=${p.telegramLinkCode}`} target="_blank" rel="noreferrer">
              <IconTelegram width={18} height={18} /> Connect Telegram
            </a>
          </>
        ) : (
          <p className="muted">Coming soon: instant alerts in the free Telegram app.</p>
        )}
      </section>

      <div className="actions">
        <button className="ghost danger" onClick={onSignOut}>
          Sign out
        </button>
        <span className="spacer" />
        {saved && <span className="saved">Saved</span>}
        <button
          className="primary"
          onClick={async () => {
            await onSave(p)
            setSaved(true)
          }}
        >
          Save changes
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
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    setBusy(true)
    try {
      if (mode === 'in') await store.signIn(email, password)
      else await store.signUp(email, password, name)
      const u = await store.currentUser()
      if (u) onDone()
      else setMsg('Account created. Check your email to confirm it, then sign in.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="brand light">
          <Logo size={36} />
          <span>{APP_NAME}</span>
        </div>
        <div className="hero-copy">
          <h1>Your next car, at your price.</h1>
          <p>We watch Bangalore's used car sites for the exact car you want, and alert you by email or Telegram the moment one hits your price.</p>
          <ul className="hero-points">
            <li>
              <IconSpark width={18} height={18} /> New listings and price drops, checked every few hours
            </li>
            <li>
              <IconBell width={18} height={18} /> Set an alert price on a simple slider
            </li>
            <li>
              <IconMail width={18} height={18} /> One message per check, never spam
            </li>
          </ul>
        </div>
      </div>
      <div className="auth-form">
        <form onSubmit={submit}>
          <h2>{mode === 'in' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="muted">{mode === 'in' ? 'Sign in to see your matches.' : 'It takes less than a minute.'}</p>
          {mode === 'up' && (
            <>
              <label>
                Name
                <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </>
          )}
          <label>
            Email
            <input required type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode === 'up' && <p className="hint">We'll email you alerts about new listings and price drops on your watches. You can switch them off any time in your profile.</p>}
          {store.mode === 'live' && (
            <label>
              Password
              <input required type="password" minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          <button className="primary wide" type="submit" disabled={busy}>
            {busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}
          </button>
          {msg && <p className="banner">{msg}</p>}
          <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
            {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}

function Empty({ icon, title, body, children }: { icon?: React.ReactNode; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      <p className="muted">{body}</p>
      {children}
    </div>
  )
}
