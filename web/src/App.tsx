// The whole website: sign-in, then four sections.
//   Matches      cars at or near your alert price, best deals first
//   Watches      your saved searches
//   All cars     every listing seen for your watched models
//   Profile      name, alert settings (email, Telegram) and appearance
//
// Tapping a car opens it in a window (ListingModal) with its photos, price
// history and variant details. Refresh buttons fetch the latest data on demand.
//
// Layout: a sidebar on wide screens, a top bar plus bottom tab bar on phones.

import './index.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Catalogue, Flag, Listing, ModelGeneration, Profile, Watch } from './types'
import { createStore } from './lib/store'
import type { StockPhoto } from './lib/stock'
import { WatchEditor } from './components/WatchEditor'
import { CarCard } from './components/CarCard'
import { ListingModal } from './components/ListingModal'
import { ImportDialog, ShareDialog } from './components/Share'
import { capturePendingShare, clearPendingShare, pendingShare } from './lib/share'
import { stockPhoto } from './lib/stock'
import { bestFirst, carKey, copiesByCar, onePerCar } from './lib/groups'
import { RefreshButton } from './components/RefreshButton'
import { useRefresh } from './lib/refresh'
import { isDark, useTheme, type Theme } from './lib/theme'
import { matchesFilters } from './lib/flags'
import { PRIORITY_LABEL, rupees, lakh } from './lib/format'
import { APP_NAME } from './lib/brand'
import { IconBell, IconGrid, IconPlus, IconSpark, IconUser, IconMail, IconTelegram, Logo, IconCar, IconSun, IconMoon, IconShare } from './components/Icons'

const store = createStore()
type Tab = 'flagged' | 'watches' | 'all' | 'profile'

const TABS: { id: Tab; label: string; icon: typeof IconSpark }[] = [
  { id: 'flagged', label: 'Matches', icon: IconSpark },
  { id: 'watches', label: 'Watches', icon: IconBell },
  { id: 'all', label: 'All cars', icon: IconGrid },
  { id: 'profile', label: 'Profile', icon: IconUser },
]

// A ?share=… link is kept until the person has signed in and answered it.
capturePendingShare()

export default function App() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null)
  const [user, setUser] = useState<{ id: string; email: string } | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('flagged')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [watches, setWatches] = useState<Watch[]>([])
  const [listings, setListings] = useState<Listing[]>([])
  const [flags, setFlags] = useState<Flag[]>([])
  // Maker's pictures per model generation and paint colour, for listings without a photo.
  const [generations, setGenerations] = useState<Record<string, ModelGeneration[]>>({})
  const [editing, setEditing] = useState<Watch | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The car open in the detail window, and the watch flag it was opened from.
  // "Show sold cars" / "Show older listings": off by default, remembered on this device.
  const [past, setPastState] = useState<PastFilter>(() => JSON.parse(localStorage.getItem('uct-show-past') ?? '{"sold":false,"older":false}'))
  const setPast = (p: PastFilter) => {
    localStorage.setItem('uct-show-past', JSON.stringify(p))
    setPastState(p)
  }
  const [opened, setOpened] = useState<{ id: string; flag?: Flag; snapshot: Listing } | null>(null)
  // Sharing: the watch being shared, and a share link waiting to be answered.
  const [sharing, setSharing] = useState<Watch | null>(null)
  const [importCode, setImportCode] = useState<string | null>(() => pendingShare())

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
      store.modelGenerations(ws).then(setGenerations, () => {})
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
  // Copies of the same car (on two sites, or relisted) count and show as one car.
  const cars = copiesByCar(listings)
  const stockFor = (l: Listing) => stockPhoto(l, generations[`${l.make}|${l.model}`])
  const keyOfId = new Map(listings.map((l) => [l.id, carKey(l)]))
  const flaggedCars = new Set(flags.map((f) => keyOfId.get(f.listingId) ?? f.listingId)).size
  const openCar = (l: Listing, flag?: Flag) => setOpened({ id: l.id, flag, snapshot: l })
  // After a refresh the car may drop out of the list (no longer listed): keep showing it.
  const openedCar = opened ? (listings.find((l) => l.id === opened.id) ?? opened.snapshot) : undefined
  const modelOf = (l: Listing) =>
    catalogue.brands.find((b) => b.name.toLowerCase() === l.make.toLowerCase())?.models.find((m) => m.name.toLowerCase() === l.model.toLowerCase())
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
          <ThemeToggle />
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
            <span>{[...new Set(watches.map((w) => w.city))].join(', ') || 'Bangalore'}</span>
          </div>
        </div>
      </aside>

      {/* Top bar (phones) */}
      <header className="topbar">
        <div className="brand">
          <Logo size={28} />
          <span>{APP_NAME}</span>
        </div>
        <div className="topbar-actions">
          <ThemeToggle />
          <button className="icon-btn primary" aria-label="New watch" onClick={() => setEditing('new')}>
            <IconPlus width={20} height={20} />
          </button>
        </div>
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
          <FlaggedView profile={profile} flags={flags} listings={listings} watches={watches} onNew={() => setEditing('new')} onOpen={openCar} cars={cars} stockFor={stockFor} reload={refresh} past={past} setPast={setPast} />
        ) : tab === 'watches' ? (
          <WatchesView watches={watches} flags={flags} onEdit={setEditing} onNew={() => setEditing('new')} onShare={setSharing} />
        ) : tab === 'all' ? (
          <AllView listings={listings} watches={watches} onOpen={openCar} cars={cars} stockFor={stockFor} reload={refresh} past={past} setPast={setPast} />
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

      {sharing && <ShareDialog watch={sharing} store={store} onClose={() => setSharing(null)} />}
      {importCode && (
        <ImportDialog
          code={importCode}
          store={store}
          onClose={() => {
            clearPendingShare()
            setImportCode(null)
          }}
          onDone={() => {
            clearPendingShare()
            setImportCode(null)
            go('watches')
            refresh()
          }}
        />
      )}

      {openedCar && (
        <ListingModal
          key={carKey(openedCar)}
          listing={openedCar}
          stock={stockFor(openedCar)}
          copies={[...(cars.get(carKey(openedCar)) ?? [openedCar])].sort(bestFirst)}
          onSwitch={(l) => setOpened({ id: l.id, flag: flags.find((f) => f.listingId === l.id && (!opened?.flag || f.watchId === opened.flag.watchId)), snapshot: l })}
          flag={opened?.flag}
          model={modelOf(openedCar)}
          store={store}
          reload={refresh}
          onClose={() => setOpened(null)}
        />
      )}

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

interface PastFilter {
  sold: boolean // cars confirmed sold
  older: boolean // cars that disappeared from the site (delisted)
}

interface CarListProps {
  /** Every listing of each car, by carKey. */
  cars: Map<string, Listing[]>
  /** The stock picture to show when a listing has no photo. */
  stockFor: (l: Listing) => StockPhoto | null
  onOpen: (l: Listing, flag?: Flag) => void
  reload: () => Promise<void>
  past: PastFilter
  setPast: (p: PastFilter) => void
}

/** Live cars always show; sold and delisted ones only when their box is ticked. */
function visible(l: Listing | undefined, past: PastFilter): boolean {
  if (!l) return false
  if (l.status === 'sold') return past.sold
  if (l.status === 'removed') return past.older
  return true
}
const isLive = (l: Listing | undefined) => !!l && l.status !== 'sold' && l.status !== 'removed'
const gone = (l: Listing | undefined) => (isLive(l) ? 0 : 1)

function PastToggles({ past, setPast, listings }: { past: PastFilter; setPast: (p: PastFilter) => void; listings: Listing[] }) {
  const sold = listings.filter((l) => l.status === 'sold').length
  const older = listings.filter((l) => l.status === 'removed').length
  return (
    <div className="past-toggles">
      <label className="check">
        <input type="checkbox" checked={past.sold} onChange={(e) => setPast({ ...past, sold: e.target.checked })} />
        <span>Show sold cars ({sold})</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={past.older} onChange={(e) => setPast({ ...past, older: e.target.checked })} />
        <span>Show older listings no longer on the site ({older})</span>
      </label>
    </div>
  )
}

function FlaggedView({ profile, flags: allFlags, listings, watches, onNew, onOpen, cars, stockFor, reload, past, setPast }: { profile: Profile | null; flags: Flag[]; listings: Listing[]; watches: Watch[]; onNew: () => void } & CarListProps) {
  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings])
  const pageRefresh = useRefresh(store, reload)
  const raw = (profile?.name || '').trim().split(' ')[0]
  const first = raw ? raw[0].toUpperCase() + raw.slice(1) : ''
  const greeting = greetingFor(new Date().getHours())
  // Which watch the page shows: 'all' or one watch id. Remembered on this device.
  const [focusId, setFocusId] = useState<string>(() => localStorage.getItem('uct-matches-watch') ?? 'all')
  const focus = watches.find((w) => w.id === focusId)
  const pickFocus = (id: string) => {
    setFocusId(id)
    localStorage.setItem('uct-matches-watch', id)
  }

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

  // With one watch picked, everything below (numbers and cars) is for that watch only.
  const inView = watches.filter((w) => !focus || w.id === focus.id)
  const viewFlags = focus ? allFlags.filter((f) => f.watchId === focus.id) : allFlags
  const keyOf = (f: Flag) => {
    const l = byId.get(f.listingId)
    return l ? carKey(l) : f.listingId
  }
  const countCars = (fs: Flag[]) => new Set(fs.map(keyOf)).size
  const liveCount = (id: string) => countCars(allFlags.filter((f) => f.watchId === id && isLive(byId.get(f.listingId))))
  // Numbers count cars you can still buy; the list can also show past matches.
  const flags = viewFlags.filter((f) => isLive(byId.get(f.listingId)))
  const shown = viewFlags.filter((f) => visible(byId.get(f.listingId), past))
  const pastMatches = listings.filter((l) => !isLive(l) && viewFlags.some((f) => f.listingId === l.id))
  const inRange = flags.filter((f) => f.kind === 'in_range')
  const best = [...flags].sort((a, b) => b.score - a.score)[0]
  const bestCar = best ? byId.get(best.listingId) : undefined
  const tracked = new Set(listings.filter((l) => isLive(l) && inView.some((w) => matchesFilters(w, l))).map(carKey)).size

  return (
    <>
      <PageHead title={`${greeting}${first ? `, ${first}` : ''}`} sub={flags.length ? 'Here are the cars worth a look right now.' : undefined}>
        <RefreshButton state={pageRefresh.state} onClick={pageRefresh.start} label="Refresh all" />
      </PageHead>
      {watches.length > 1 && (
        <div className="watch-tabs" role="tablist" aria-label="Show matches for">
          <button role="tab" aria-selected={!focus} className={`chip${!focus ? ' on' : ''}`} onClick={() => pickFocus('all')}>
            All watches
          </button>
          {watches.map((w) => (
            <button key={w.id} role="tab" aria-selected={focus?.id === w.id} className={`chip${focus?.id === w.id ? ' on' : ''}`} onClick={() => pickFocus(w.id)}>
              {w.name || `${w.make} ${w.model}`}
              <span className="tab-count">{liveCount(w.id)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="stats">
        <div className="stat">
          <span className="stat-num">{countCars(inRange)}</span>
          <span className="stat-label">In your range</span>
        </div>
        <div className="stat">
          <span className="stat-num">{countCars(flags.filter((f) => f.kind === 'close'))}</span>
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

      {pastMatches.length > 0 && <PastToggles past={past} setPast={setPast} listings={pastMatches} />}

      {inView
        .filter((w) => shown.some((f) => f.watchId === w.id))
        .map((w) => (
          <section key={w.id} className="group">
            <div className="group-head">
              <h2>{w.name || `${w.make} ${w.model}`}</h2>
              <span className="muted">Alert at {rupees(w.alertPrice)}</span>
            </div>
            <div className="cards">
              {onePerCar(
                shown.filter((f) => f.watchId === w.id),
                (f) => byId.get(f.listingId),
              )
                .sort((a, b) => gone(byId.get(a.listingId)) - gone(byId.get(b.listingId)) || b.score - a.score)
                .map((f) => {
                  const l = byId.get(f.listingId)
                  return l ? <CarCard key={f.listingId} listing={l} copies={cars.get(carKey(l))} stock={stockFor(l)} flag={f} onOpen={() => onOpen(l, f)} /> : null
                })}
            </div>
          </section>
        ))}
    </>
  )
}

function WatchesView({ watches, flags, onEdit, onNew, onShare }: { watches: Watch[]; flags: Flag[]; onEdit: (w: Watch) => void; onNew: () => void; onShare: (w: Watch) => void }) {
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
            <div key={w.id} className="watch-item">
            <button onClick={() => onEdit(w)} className={`watch-card ${w.active ? '' : 'paused'}`}>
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
            <button type="button" className="watch-share" onClick={() => onShare(w)} aria-label={`Share ${w.name || `${w.make} ${w.model}`}`} title="Share this watch">
              <IconShare width={16} height={16} /> Share
            </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

function AllView({ listings, watches, onOpen, cars, stockFor, reload, past, setPast }: { listings: Listing[]; watches: Watch[] } & CarListProps) {
  const pageRefresh = useRefresh(store, reload)
  const [watchId, setWatchId] = useState<string>(watches[0]?.id ?? '')
  const [sort, setSort] = useState<'price' | 'km' | 'year' | 'new'>('price')
  const w = watches.find((x) => x.id === watchId)
  const forWatch = listings.filter((l) => (w ? matchesFilters(w, l) : true))
  const order = (a: Listing, b: Listing) =>
    sort === 'price' ? (a.price ?? 0) - (b.price ?? 0) : sort === 'km' ? (a.km ?? 0) - (b.km ?? 0) : sort === 'year' ? (b.year ?? 0) - (a.year ?? 0) : b.firstSeen.localeCompare(a.firstSeen)
  // Cars still for sale first; sold and delisted ones (when shown) after them.
  const rows = onePerCar(
    forWatch.filter((l) => visible(l, past)).sort((a, b) => gone(a) - gone(b) || order(a, b)),
    (l) => l,
  )
  const live = new Set(forWatch.filter(isLive).map(carKey)).size
  return (
    <>
      <PageHead title="All cars" sub={`${live} cars for sale on Cars24 and CarWale`}>
        <RefreshButton state={pageRefresh.state} onClick={pageRefresh.start} label="Refresh all" />
      </PageHead>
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
      <PastToggles past={past} setPast={setPast} listings={forWatch} />
      <div className="cards">
        {rows.map((l) => (
          <CarCard key={l.id} listing={l} copies={cars.get(carKey(l))} stock={stockFor(l)} onOpen={() => onOpen(l)} />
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

      <Appearance />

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

/** Sun / moon switch in the corner: flips between light and dark. */
function ThemeToggle() {
  const [theme, setTheme] = useTheme()
  const dark = isDark(theme)
  return (
    <button type="button" className="theme-toggle" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>
      {dark ? <IconSun width={18} height={18} /> : <IconMoon width={18} height={18} />}
    </button>
  )
}

/** Light / Dark / Automatic. Applies at once and is remembered on this device. */
function Appearance() {
  const [theme, setTheme] = useTheme()
  const options: { id: Theme; label: string; icon?: typeof IconSun }[] = [
    { id: 'system', label: 'Automatic' },
    { id: 'light', label: 'Light', icon: IconSun },
    { id: 'dark', label: 'Dark', icon: IconMoon },
  ]
  return (
    <section className="panel">
      <h3>Appearance</h3>
      <div className="segmented" role="radiogroup" aria-label="Appearance">
        {options.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={theme === id}
            className={theme === id ? 'on' : ''}
            onClick={() => setTheme(id)}
          >
            {Icon && <Icon width={16} height={16} />} {label}
          </button>
        ))}
      </div>
      <p className="hint">Automatic follows your phone or computer's setting. Saved on this device.</p>
    </section>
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
          <p>We watch used car sites in Bangalore, Ranchi and nearby cities for the exact car you want, and alert you by email or Telegram the moment one hits your price.</p>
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
          <p className="muted">
            {pendingShare() ? 'Someone shared a car watch with you. Sign in or create an account to add it.' : mode === 'in' ? 'Sign in to see your matches.' : 'It takes less than a minute.'}
          </p>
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
