// The website's small server part, running on Cloudflare Workers next to the
// static site. It has one job: when someone presses Refresh, start the
// tracker's "Refresh" GitHub Actions workflow for them.
//
//   POST /api/refresh   body: {"listings": ["cars24:123", ...]}  (optional)
//   Authorization: Bearer <the person's Supabase session token>
//
// Everything else is served from the built site (web/dist).
//
// Settings (Cloudflare dashboard → the Worker → Settings → Variables and Secrets):
//   GITHUB_ACTIONS_TOKEN  secret: a fine-grained GitHub token for this repository
//                 with "Actions: Read and write" permission
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, GITHUB_REPO: set in wrangler.jsonc

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> }
  GITHUB_ACTIONS_TOKEN?: string
  GITHUB_TOKEN?: string // older name, still accepted
  GITHUB_REPO: string
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

const LISTING_ID = /^(cars24|carwale):[A-Za-z0-9_-]{1,40}$/
const MAX_LISTINGS = 60

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/refresh') return refresh(request, env)
    return env.ASSETS.fetch(request)
  },
}

async function refresh(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Use POST' })
  const githubToken = (env.GITHUB_ACTIONS_TOKEN || env.GITHUB_TOKEN || '').trim()
  if (!githubToken) return json(503, { error: 'not_configured', message: 'Refresh is not set up yet (GITHUB_ACTIONS_TOKEN missing).' })

  // Only signed-in people can start a refresh: check their session with Supabase.
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'Sign in first' })
  const who = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
  })
  if (!who.ok) return json(401, { error: 'Sign in again' })
  const user = (await who.json()) as { id?: string }
  if (!user.id) return json(401, { error: 'Sign in again' })

  let listings: string[] = []
  try {
    const body = (await request.json()) as { listings?: unknown }
    if (Array.isArray(body.listings)) listings = body.listings.filter((x): x is string => typeof x === 'string')
  } catch {
    // no body: refresh all of the person's watches
  }
  if (listings.some((id) => !LISTING_ID.test(id))) return json(400, { error: 'Bad listing id' })
  listings = [...new Set(listings)].slice(0, MAX_LISTINGS)

  const gh = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/refresh.yml/dispatches`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${githubToken}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'used-car-tracker-site',
      'x-github-api-version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main', inputs: { user: user.id, listings: listings.join(',') } }),
  })
  if (!gh.ok) return json(502, { error: 'github', message: `GitHub said ${gh.status}` })
  return json(202, { started: new Date().toISOString(), listings: listings.length })
}
