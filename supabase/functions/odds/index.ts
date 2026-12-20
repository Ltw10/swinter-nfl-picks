import { createClient } from 'npm:@supabase/supabase-js@2.120.1'
import { ODDS_MARKETS } from './markets.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const EVENT_CACHE_MS = 60 * 60 * 1000
/** Fetched FanDuel markets are reused for the week. Locking re-fetches the filed bets. */
const WEEK_CACHE_MS = 7 * 24 * 60 * 60 * 1000
const CREDIT_FLOOR = 30

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

interface CacheRow {
  payload: unknown
  fetched_at: string
  credits_remaining: number | null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Send a POST.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !serviceKey) return json({ error: 'The odds lookup is not set up yet.' }, 500)

  const authHeader = req.headers.get('Authorization') ?? ''
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })
  const { data: userData } = await userClient.auth.getUser()
  const user = userData.user
  if (!user) return json({ error: 'Sign in before looking up a line.' }, 401)

  const admin = createClient(url, serviceKey, { db: { schema: 'swinter' }, auth: { persistSession: false } })
  const { data: member, error: memberError } = await admin
    .from('players')
    .select('id, is_commissioner')
    .eq('auth_user_id', user.id)
    .eq('active', true)
    .maybeSingle()
  if (memberError) return json({ error: 'The pool could not be checked.' }, 500)
  if (!member) return json({ error: 'Only a pool member can look up a line.' }, 403)

  let body: { action?: string; eventId?: string; markets?: unknown; legs?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'The request was not valid.' }, 400)
  }

  const apiKey = Deno.env.get('ODDS_API_KEY')
  if (!apiKey) return json({ error: 'The odds lookup is not set up yet.' })

  if (body.action === 'games') return games(admin, apiKey)
  if (body.action === 'game' && body.eventId && /^[A-Za-z0-9]{8,80}$/.test(body.eventId)) {
    return game(admin, apiKey, body.eventId, wantedMarkets(body.markets))
  }
  if (body.action === 'refresh') {
    if (!member.is_commissioner) return json({ error: 'A commissioner has to lock picks.' }, 403)
    return refreshBets(admin, apiKey, filedLegs(body.legs))
  }
  return json({ error: 'Choose a game first.' }, 400)
})

async function readCache(admin: ReturnType<typeof createClient>, cacheKey: string): Promise<CacheRow | null> {
  const { data } = await admin.from('odds_cache').select('payload, fetched_at, credits_remaining').eq('cache_key', cacheKey).maybeSingle()
  return data
}

function fresh(row: CacheRow | null, maxAge: number): boolean {
  if (!row) return false
  return Date.now() - new Date(row.fetched_at).getTime() < maxAge
}

async function creditsLeft(admin: ReturnType<typeof createClient>): Promise<number | null> {
  const row = await readCache(admin, 'quota')
  return row?.credits_remaining ?? null
}

async function remember(
  admin: ReturnType<typeof createClient>,
  cacheKey: string,
  payload: unknown,
  creditsRemaining: number | null,
): Promise<string> {
  const fetchedAt = new Date().toISOString()
  await admin.from('odds_cache').upsert({ cache_key: cacheKey, payload, fetched_at: fetchedAt, credits_remaining: creditsRemaining })
  if (creditsRemaining != null) {
    await admin.from('odds_cache').upsert({
      cache_key: 'quota',
      payload: {},
      fetched_at: fetchedAt,
      credits_remaining: creditsRemaining,
    })
  }
  return fetchedAt
}

function remaining(response: Response): number | null {
  const header = response.headers.get('x-requests-remaining')
  if (header == null || header === '') return null
  const value = Number(header)
  return Number.isFinite(value) ? value : null
}

async function games(admin: ReturnType<typeof createClient>, apiKey: string): Promise<Response> {
  const cached = await readCache(admin, 'nfl-events')
  if (fresh(cached, EVENT_CACHE_MS)) {
    return json({ games: cached?.payload ?? [], cached: true, fetchedAt: cached?.fetched_at })
  }
  const endpoint = new URL('https://api.the-odds-api.com/v4/sports/americanfootball_nfl/events')
  endpoint.searchParams.set('apiKey', apiKey)
  endpoint.searchParams.set('dateFormat', 'iso')
  const response = await fetch(endpoint)
  if (!response.ok) return json({ error: 'The game list could not be loaded.' })
  const rows = (await response.json()) as { id?: string; home_team?: string; away_team?: string; commence_time?: string }[]
  const games = rows
    .filter((row) => row.id && row.home_team && row.away_team && row.commence_time)
    .map((row) => ({ id: row.id, homeTeam: row.home_team, awayTeam: row.away_team, commenceTime: row.commence_time }))
    .sort((a, b) => a.commenceTime.localeCompare(b.commenceTime))
  const fetchedAt = await remember(admin, 'nfl-events', games, remaining(response))
  return json({ games, cached: false, fetchedAt })
}

interface FanDuelMarket {
  key?: string
  sid?: string | number | null
  outcomes?: { sid?: string | number; price?: number; link?: string | null }[]
}

interface FanDuelBook {
  key?: string
  markets?: FanDuelMarket[]
}

interface CachedGame {
  game?: { id?: string; homeTeam?: string; awayTeam?: string; commenceTime?: string }
  bookmaker?: FanDuelBook | null
  fetchedMarkets?: string[]
}

function textSid(value: string | number | null | undefined): string | null {
  if (value == null || value === '') return null
  return String(value)
}

function idFromLink(link: string | null | undefined, key: 'marketId' | 'selectionId'): string | null {
  if (!link) return null
  try {
    const value = new URL(link).searchParams.get(key)?.trim()
    return value ? value : null
  } catch {
    return null
  }
}

function marketIdFromLink(link: string | null | undefined): string | null {
  return idFromLink(link, 'marketId')
}

function outcomeIds(market: FanDuelMarket, outcome: { sid?: string | number; link?: string | null }): { marketId: string | null; selectionId: string | null } {
  return {
    marketId: marketIdFromLink(outcome.link) ?? textSid(market.sid),
    selectionId: textSid(outcome.sid) ?? idFromLink(outcome.link, 'selectionId'),
  }
}

function legKey(marketId: string, selectionId: string): string {
  return `${marketId}\t${selectionId}`
}

/** Cached boards fetched before bet-slip links were requested cannot build a FanDuel parlay. */
function bookHasMarketIds(book: FanDuelBook | null | undefined): boolean {
  for (const market of book?.markets ?? []) {
    if (textSid(market.sid)) return true
    for (const outcome of market.outcomes ?? []) {
      if (marketIdFromLink(outcome.link)) return true
    }
  }
  return false
}

function wantedMarkets(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const allowed = new Set<string>(ODDS_MARKETS)
  const markets: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !allowed.has(item) || markets.includes(item)) continue
    markets.push(item)
  }
  return markets
}

function fetchedMarkets(cached: CachedGame, cacheFresh: boolean): Set<string> {
  if (!cacheFresh) return new Set()
  if (cached.fetchedMarkets?.length) return new Set(cached.fetchedMarkets)
  if (bookHasMarketIds(cached.bookmaker)) return new Set(ODDS_MARKETS)
  return new Set()
}

function filedLegs(value: unknown): { marketId: string; selectionId: string }[] {
  if (!Array.isArray(value)) return []
  const legs: { marketId: string; selectionId: string }[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const marketId = typeof (item as { marketId?: unknown }).marketId === 'string' ? (item as { marketId: string }).marketId.trim() : ''
    const selectionId = typeof (item as { selectionId?: unknown }).selectionId === 'string' ? (item as { selectionId: string }).selectionId.trim() : ''
    if (!/^[\w.:-]{1,80}$/.test(marketId) || !/^[\w.:-]{1,80}$/.test(selectionId)) continue
    const key = legKey(marketId, selectionId)
    if (seen.has(key)) continue
    seen.add(key)
    legs.push({ marketId, selectionId })
    if (legs.length === 40) break
  }
  return legs
}

async function pullFanDuel(
  apiKey: string,
  eventId: string,
  markets: string[],
): Promise<{ bookmaker: FanDuelBook | null; credits: number | null; game: { id: string; homeTeam: string; awayTeam: string; commenceTime: string } } | null> {
  const endpoint = new URL(`https://api.the-odds-api.com/v4/sports/americanfootball_nfl/events/${eventId}/odds`)
  endpoint.searchParams.set('apiKey', apiKey)
  endpoint.searchParams.set('regions', 'us')
  endpoint.searchParams.set('bookmakers', 'fanduel')
  endpoint.searchParams.set('oddsFormat', 'american')
  endpoint.searchParams.set('includeSids', 'true')
  endpoint.searchParams.set('includeLinks', 'true')
  endpoint.searchParams.set('markets', markets.join(','))
  const response = await fetch(endpoint)
  if (!response.ok) return null
  const event = (await response.json()) as {
    id?: string
    home_team?: string
    away_team?: string
    commence_time?: string
    bookmakers?: FanDuelBook[]
  }
  return {
    bookmaker: event.bookmakers?.find((item) => item.key === 'fanduel') ?? null,
    credits: remaining(response),
    game: {
      id: event.id ?? eventId,
      homeTeam: event.home_team ?? '',
      awayTeam: event.away_team ?? '',
      commenceTime: event.commence_time ?? '',
    },
  }
}

function mergeBook(previous: FanDuelBook | null | undefined, fresh: FanDuelBook | null): FanDuelBook | null {
  if (!fresh) return previous ?? null
  if (!previous) return fresh
  const markets = [...(previous.markets ?? [])]
  for (const market of fresh.markets ?? []) {
    const index = markets.findIndex((item) => item.key && item.key === market.key)
    if (index >= 0) markets[index] = market
    else markets.push(market)
  }
  return { ...previous, markets }
}

async function game(admin: ReturnType<typeof createClient>, apiKey: string, eventId: string, markets: string[]): Promise<Response> {
  if (markets.length === 0) return json({ error: 'Choose a bet first.' }, 400)
  const cacheKey = `nfl-event:${eventId}`
  const cached = await readCache(admin, cacheKey)
  const cachedGame = (cached?.payload ?? {}) as CachedGame
  const cacheFresh = fresh(cached, WEEK_CACHE_MS)
  const already = fetchedMarkets(cachedGame, cacheFresh)
  const missing = markets.filter((market) => !already.has(market))
  if (missing.length === 0 && cached?.payload) {
    return json({ ...(cached.payload as object), cached: true, fetchedAt: cached.fetched_at, creditsRemaining: cached.credits_remaining })
  }
  const left = await creditsLeft(admin)
  if (left != null && left < CREDIT_FLOOR) {
    if (cached?.payload && missing.length < markets.length) {
      return json({ ...(cached.payload as object), cached: true, fetchedAt: cached.fetched_at, creditsRemaining: cached.credits_remaining })
    }
    return json({ error: 'FanDuel lines are paused until the monthly odds allowance resets. Type the pick instead.' })
  }
  const pulled = await pullFanDuel(apiKey, eventId, missing)
  if (!pulled) return json({ error: 'FanDuel lines for that game could not be loaded.' })
  const bookmaker = cacheFresh ? mergeBook(cachedGame.bookmaker, pulled.bookmaker) : pulled.bookmaker
  const payload = {
    game: cachedGame.game ?? pulled.game,
    bookmaker,
    fetchedMarkets: cacheFresh ? [...new Set([...(cachedGame.fetchedMarkets ?? [...already]), ...missing])] : missing,
  }
  const fetchedAt = await remember(admin, cacheKey, payload, pulled.credits)
  return json({ ...payload, cached: false, fetchedAt, creditsRemaining: pulled.credits })
}

/** Re-price the filed bets. Other markets on a saved game stay as they were. */
async function refreshBets(
  admin: ReturnType<typeof createClient>,
  apiKey: string,
  legs: { marketId: string; selectionId: string }[],
): Promise<Response> {
  if (legs.length === 0) return json({ updates: [] })
  const wanted = new Set(legs.map((leg) => legKey(leg.marketId, leg.selectionId)))
  const { data: rows, error } = await admin.from('odds_cache').select('cache_key, payload').like('cache_key', 'nfl-event:%')
  if (error) return json({ error: 'The saved lines could not be read.' })

  const events = new Map<string, { payload: CachedGame; markets: Set<string> }>()
  for (const row of rows ?? []) {
    const eventId = String(row.cache_key).slice('nfl-event:'.length)
    const payload = (row.payload ?? {}) as CachedGame
    const markets = new Set<string>()
    for (const market of payload.bookmaker?.markets ?? []) {
      const used = market.outcomes?.some((outcome) => {
        const ids = outcomeIds(market, outcome)
        return ids.marketId != null && ids.selectionId != null && wanted.has(legKey(ids.marketId, ids.selectionId))
      })
      if (used && market.key) markets.add(market.key)
    }
    if (markets.size > 0) events.set(eventId, { payload, markets })
  }

  const updates: { marketId: string; selectionId: string; americanOdds: number }[] = []
  let missed = false
  for (const [eventId, saved] of events) {
    const pulled = await pullFanDuel(apiKey, eventId, [...saved.markets])
    if (!pulled) {
      missed = true
      continue
    }
    const bookmaker = mergeBook(saved.payload.bookmaker, pulled.bookmaker)
    await remember(
      admin,
      `nfl-event:${eventId}`,
      { game: saved.payload.game ?? pulled.game, bookmaker, fetchedMarkets: saved.payload.fetchedMarkets },
      pulled.credits,
    )
    for (const market of pulled.bookmaker?.markets ?? []) {
      for (const outcome of market.outcomes ?? []) {
        const ids = outcomeIds(market, outcome)
        if (!ids.marketId || !ids.selectionId || !wanted.has(legKey(ids.marketId, ids.selectionId))) continue
        if (outcome.price == null || !Number.isFinite(outcome.price)) continue
        updates.push({ marketId: ids.marketId, selectionId: ids.selectionId, americanOdds: outcome.price })
      }
    }
  }
  return json({ updates, warning: missed ? 'Some FanDuel prices could not be refreshed.' : null })
}
