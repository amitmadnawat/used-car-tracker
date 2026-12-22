# Used Car Tracker

**Live site:** https://used-car-tracker.amitmadnawat.workers.dev

A small, private web app that watches India's used car marketplaces for the cars you care about. It flags new listings and price drops at or near your target price, and sends an alert by email or Telegram.

---

## Features

- **Watches.** Describe a car with marketplace-style filters: city, brand, model, variant, year range, fuel, transmission type, body type, kilometres, owners, seller type, colour and must-have features.
- **Car catalogue.** The dropdowns cover the top 20 brands sold in India (under ₹50 lakh) with their models and variants from the last 20 years. The catalogue is built from the marketplaces' own filter menus, so names match the sites, and it refreshes weekly.
- **Budget slider with an alert marker.** Set the price range you're interested in, then drag a marker to the price that should trigger an alert. A configurable "close" band (for example 10% above the marker) catches cars that are nearly there.
- **New listings, price drops and removals.** Every listing seen is stored with its price and availability history.
- **Car detail view.** Tapping a car opens it in a window (a full-screen sheet on phones): a photo carousel, key facts, a price-history chart since tracking began, booked/sold status, and what its variant adds over the trim below and lacks against the trim above.
- **One card per car.** The same car listed on two sites, or relisted under a new ID, is grouped into one card. Its window lists every copy with its price and status, so the cheapest one is easy to spot. Copies are matched on year, trim, fuel, gearbox, kilometres (within 0.3%), owners, colour, registration month and RTO; any disagreement keeps them apart. A grouped car alerts once.
- **Stock photos as a fallback.** When a listing has no photo, the card shows the maker's picture of that model, as sold in the car's model year, in the nearest reported paint colour, labelled "Stock photo".
- **Cities.** Bangalore and Ranchi, plus Jamshedpur, Bokaro and Dhanbad. A Ranchi watch can also include its nearby cities. Cities are listed in `tracker/cities.py` with each site's page name; a site without pages for a city is skipped there.
- **Share a watch.** A Share button on each watch makes a link. Whoever opens it and signs in can add their own copy of the watch with the same filters, prices and current results.
- **Matches by watch.** The Matches page shows all watches together or one watch at a time.
- **Refresh on demand.** Refresh buttons on each car and on the Matches and All cars pages fetch the latest prices and status within a couple of minutes, without waiting for the schedule.
- **Light and dark mode.** Follows the device, or can be set in Profile → Appearance.
- **Priorities.** Each watch has its own check frequency: High (about every 4 hours), Normal (around 9 AM and 7 PM IST, the default) or Low (once a day).
- **Scoring.** Filters decide which cars qualify. A score then ranks flagged cars by price against the alert price and the site's market price, kilometres for age, owners and seller, with the reasons shown on each card.
- **Email and Telegram alerts.** All of a person's alerts from one run are bundled into one email and one Telegram message. A car alerts once when it first qualifies, and again only if its price falls further.
- **Self-checking readers.** Each site's results are validated on every run. Bad data is quarantined and a repair is started automatically.
- **A few users.** Each person signs in with their own profile, watches and alerts.

## How it works

```
 Website (Cloudflare)        ──►  Supabase (sign-in + database)  ◄──  Tracker (GitHub Actions, scheduled)
   watches, filters,                profiles, watches, listings,         1. load watches that are due
   flagged cars                     price history, flags                 2. read each model's pages
                                                                         3. validate per site / quarantine
                                                                         4. save listings and changes
                                                                         5. flag, score, send alerts    
```

1. **Due watches** are loaded by priority. Watches for the same model and city are grouped, so each page is read once per run however many people watch it.
2. **Model pages only.** For each model the tracker opens that model's city page on each source (for example "used Kia Sonet in Bangalore"). It never reads all-cars pages. The listing data is embedded in the page as JSON, so a plain HTTP request is enough. No browser automation is needed.
   - **Cars24** shows up to 20 cars per page. When a model has more, the tracker reads the model-and-year pages for the years its watches ask for.
   - **CarWale** returns about 24 cars per page. Further cars come from the site's own "load more" endpoint, followed until every car has been seen.
3. **Validation** (`tracker/validate.py`) checks that listing data was found, that required fields are present, that prices, years and kilometres are plausible, that transmissions are recognised, that the cars are the requested model, and that known cars haven't jumped in price implausibly since the last run. If a page fails, nothing from it is saved.
4. **Storage.** Listings are keyed by source and listing ID. A price or status change adds a row to its history. A car missing from two complete checks in a row is marked as gone.
5. **Flags and alerts** follow the rules in `tracker/flags.py`. The website mirrors them in `web/src/lib/flags.ts`.
6. **Car pages.** Matched cars' own pages are read (a few per run, `tracker/details.py`) for all photos, features and a confirmed booked/sold status. Trim features for watched models come from CarWale's new-car pages once a week (`tracker/features.py`).
7. **Refresh buttons.** The website's `/api/refresh` endpoint (`worker/index.ts`, a small Cloudflare Worker) checks the person's sign-in and starts the **Refresh** workflow, which re-reads either their watches or just the chosen cars. The website polls until the new data is saved.

## Sources

| Source | Status | Notes |
| --- | --- | --- |
| Cars24 | Active | States reserved ("booked") status. Generic "AT" variants are resolved to a specific transmission type from `reference/transmissions.json`. |
| CarWale | Active | States the exact transmission type, CarWale's market valuation and the new car's on-road price. CarTrade shows the same stock. |
| CarDekho | Planned | Also carries Cars24 stock, so its listings will need de-duplication. |
| OLX | Planned | Listing cards omit fuel and transmission. |
| Manual entry | Planned | For sources that are not read automatically. |

### Responsible use

- Only public pages are read, for a handful of specific models, a few times a day, for personal use.
- Sources whose terms forbid automated access are never read automatically. They are available only through manual entry.
- Requests to a site are sequential and spaced 2–4 seconds apart.
- Test fixtures hold only the small slice of embedded listing data the readers parse, never whole pages. Photos are not stored.

## Tech stack

| Part | Technology | Hosting |
| --- | --- | --- |
| Website | TypeScript, React 19, Vite; installable to the home screen | Cloudflare Workers static assets (free) |
| Sign-in and database | Supabase: PostgreSQL, Auth, row level security | Supabase free plan |
| Tracker | Python 3.12, `requests` | GitHub Actions scheduled workflows |
| Notifications | Email over SMTP (for example Gmail with an app password); Telegram Bot API | Free |
| Repairs | Claude Code scheduled task working from GitHub issues | Anthropic cloud |

Running cost is ₹0. A scheduled run takes under a minute, which keeps the tracker well inside the GitHub Actions allowance for private repositories. The regular runs also keep the Supabase project active, since free projects pause after a week without activity.

## Repository layout

```
.
├── web/                         React website
│   ├── src/App.tsx              Sign-in and the four tabs: Flagged, Watches, All tracked, Profile
│   ├── src/components/          Watch editor, budget slider, car card, chips, sparkline
│   ├── src/lib/                 Data store (Supabase or preview), flag rules, formatting
│   └── public/demo/             Sample data for preview mode
├── worker/index.ts              Cloudflare Worker: /api/refresh starts the Refresh workflow
├── tracker/                     Python tracker
│   ├── sources/                 One reader per marketplace (cars24.py, carwale.py)
│   ├── collect.py               Reads every listing of a model from each site
│   ├── validate.py              Per-site checks
│   ├── flags.py                 Matching, scoring and alert rules
│   ├── store.py                 Supabase REST access (and an in-memory store for tests)
│   ├── notify.py                Email and Telegram alerts
│   ├── repair.py                Quarantine of bad pages
│   ├── run.py                   One scheduled run, or a Refresh for one person or a few cars
│   ├── cities.py                Supported cities, site page names and nearby cities
│   ├── dedupe.py                Groups copies of the same car across sites and relists
│   ├── details.py               Reads single car pages (photos, features, booked/sold)
│   ├── features.py              Trim features for the variant comparison
│   ├── health.py                Reader health check (weekly)
│   ├── catalogue_build.py       Builds catalogue/catalogue.json from the sites' filters
│   ├── demo_data.py             Builds the website's preview data from saved pages
│   └── tests/                   Tests against saved page data in tests/fixtures/
├── catalogue/catalogue.json     Brands, models, variants and filter options
├── reference/                   Transmission rules and variant features
├── supabase/migrations/         Database schema and security rules
└── .github/workflows/           Tracker schedule, CI, database migrations, weekly check
```

## Data model

| Table | Purpose |
| --- | --- |
| `profiles` | Name, alert email, Telegram link and alert preferences, one row per user |
| `watches` | Saved searches: filters, price range, alert price, close band, priority |
| `listings` | One row per car per source, with current price, status, details and `group_id` (shared by copies of the same car) |
| `listing_prices` | Price history, marked `live` or `imported` |
| `listing_status` | Availability history (available, reserved, sold, removed) |
| `flags` | Listings matching a watch, with reasons, score and the last alerted price |
| `watch_shares` | Share links for watches; copies are made by the `import_shared_watch` database function |
| `source_runs` | Per-page read results and problems, used by checks and repairs |
| `model_features` | Equipment of every current version of a watched model (for the variant comparison) and its generations with dates and stock pictures per paint colour |

Row level security lets each person see only their own profile, watches and flags. Listings are readable by any signed-in user. Only the tracker writes listings, using the project's secret key.

## Reference data

- `reference/transmissions.json` maps variants that a site labels only "AT" to the specific type (torque converter, DCT, CVT), by model, fuel and engine.
- `reference/features.json` lists known equipment per variant and year, used for must-have features that listings rarely state.
- Optional price notes (prices recorded before tracking began) are kept outside the repository, in a local `reference/price-notes.json` or the `PRICE_NOTES_JSON` secret. They are attached as `imported` history only to the exact listing they were recorded for, and only after the tracker has seen that listing live.

## Self-repair

1. A page that fails validation is quarantined. Its data is not saved, and the raw page and a report are written to `quarantine/`.
2. The tracker workflow uploads `quarantine/` as a run artifact and opens (or updates) a GitHub issue labelled `repair`.
3. A Claude Code scheduled task picks up open `repair` issues. It adds the page's listing data as a test fixture (`python -m tracker.tests.slim_fixture` keeps only the embedded data, not the whole page), fixes the reader until every test passes on both old and new pages, commits the fix and closes the issue with a summary. If `REPAIR_TRIGGER_URL` is set, the workflow starts this at once.
4. The weekly check rebuilds the catalogue and probes every source, even ones no watch used that week.

## Getting started

### Website (preview mode)

```bash
cd web
npm install
npm run dev
```

Without Supabase settings, the site runs in preview mode on real listings saved in `web/public/demo/`, and watches are kept in the browser.

### Tracker

```bash
pip install -r tracker/requirements.txt
python -m pytest -q tracker/tests                  # tests on saved pages
python -m tracker.health                           # live check of every reader
python -m tracker.run --local db.json --dry-run    # a run without a database or messages
```

### Configuration

| Name | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | `web/.env.production` | Website connection to Supabase (project URL and publishable key; public values) |
| `SUPABASE_URL` | GitHub Actions variable (defaults to the project URL in `tracker.yml`) | Supabase project URL |
| `SITE_URL` | GitHub Actions variable (defaults to the production site in `tracker.yml`) | Website link included in alerts |
| `SUPABASE_SECRET_KEY` | GitHub Actions secret | Tracker write access (the project's `sb_secret_…` key) |
| `SUPABASE_DB_URL` | GitHub Actions secret | Database connection string for migrations |
| `PRICE_NOTES_JSON` | GitHub Actions secret (optional) | Earlier price notes to import |
| `SMTP_USER`, `SMTP_PASSWORD` | GitHub Actions secrets | Account that sends alert emails (Gmail address and app password) |
| `SMTP_HOST`, `SMTP_PORT` | GitHub Actions variables (optional) | Another mail server; default `smtp.gmail.com:465` |
| `TELEGRAM_BOT_TOKEN` | GitHub Actions secret | Telegram bot that sends alerts |
| `VITE_TELEGRAM_BOT` | `web/.env.production` | The bot's username, for the Connect Telegram button |
| `REPAIR_TRIGGER_URL`, `REPAIR_TRIGGER_TOKEN` | GitHub Actions secrets (optional) | Start a repair immediately |
| `GITHUB_ACTIONS_TOKEN` | Cloudflare Worker secret | Lets the Refresh buttons start the Refresh workflow (fine-grained token, this repository, Actions: read and write) |

Each person chooses their alert email and connects Telegram on the website's Profile page.

## Deployment

1. **Supabase.** Create a project. Under Authentication, turn off email confirmation. Add `SUPABASE_DB_URL` as a secret and run the **Database** workflow to create the tables.
2. **GitHub.** Add the variables and secrets above. The **Tracker** workflow then runs on its schedule. It can also be started by hand from the Actions tab.
3. **Cloudflare.** Import the repository under Workers & Pages. Set the build command to `cd web && npm ci && npm run build` and keep the deploy command `npx wrangler deploy`; `wrangler.jsonc` points Cloudflare at `web/dist`. The public Supabase settings come from `web/.env.production`.
4. **Refresh buttons.** Create a fine-grained GitHub token for this repository with *Actions: Read and write* and add it to the Worker as the secret `GITHUB_ACTIONS_TOKEN` (Worker → Settings → Variables and Secrets).
5. **Alerts.** Add the SMTP secrets for email. For Telegram, create a bot with @BotFather, add its token as `TELEGRAM_BOT_TOKEN` and its username as `VITE_TELEGRAM_BOT`.

## Roadmap

- [x] Car catalogue from the marketplaces' filters
- [x] Website with watches, budget slider, flagged cars, preview mode
- [x] Cars24 and CarWale readers with validation, quarantine and tests
- [x] Database schema with row level security
- [x] Scheduled runs, price history, flags, email and Telegram alerts
- [x] Production deployment (Cloudflare)
- [x] Car detail view with photos, price history and variant comparison; on-demand refresh; dark mode
- [ ] CarDekho and OLX readers with cross-site de-duplication
- [ ] Manual entry of listings from other sources
- [ ] More cities

## Licence

Private project. All rights reserved.
