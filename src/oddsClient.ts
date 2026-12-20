import { offersFromBook, type OddsGame, type OddsOffer, type RawBookmaker } from './domain/oddsOffers'
import { supabase } from './supabase'

interface GamesResponse {
  games?: OddsGame[]
  error?: string
}

interface GameResponse {
  game?: OddsGame
  bookmaker?: RawBookmaker | null
  cached?: boolean
  fetchedAt?: string
  creditsRemaining?: number | null
  error?: string
}

interface RefreshResponse {
  updates?: { marketId: string; selectionId: string; americanOdds: number }[]
  warning?: string | null
  error?: string
}

export interface FanDuelLeg {
  marketId: string
  selectionId: string
}

async function callOdds<T>(
  body: { action: 'games' } | { action: 'game'; eventId: string; markets: string[] } | { action: 'refresh'; legs: FanDuelLeg[] },
): Promise<T> {
  const { data, error } = await supabase.functions.invoke('odds', { body })
  if (error) throw new Error('The FanDuel lines could not be loaded.')
  const payload = data as T & { error?: string }
  if (payload?.error) throw new Error(payload.error)
  return payload
}

export function loadOddsGames(): Promise<OddsGame[]> {
  return callOdds<GamesResponse>({ action: 'games' }).then((payload) => payload.games ?? [])
}

export async function loadOddsGame(
  eventId: string,
  markets: string[],
): Promise<{ game: OddsGame; offers: OddsOffer[]; cached: boolean; fetchedAt: string | null }> {
  const payload = await callOdds<GameResponse>({ action: 'game', eventId, markets })
  if (!payload.game) throw new Error('That game is no longer listed.')
  return {
    game: payload.game,
    offers: offersFromBook(payload.game, payload.bookmaker),
    cached: payload.cached === true,
    fetchedAt: payload.fetchedAt ?? null,
  }
}

/** Current FanDuel price for each filed market and selection. Used when the commissioner locks the week. */
export async function refreshBetOdds(
  legs: FanDuelLeg[],
): Promise<{ updates: { marketId: string; selectionId: string; americanOdds: number }[]; warning: string | null }> {
  if (legs.length === 0) return { updates: [], warning: null }
  const payload = await callOdds<RefreshResponse>({ action: 'refresh', legs })
  return {
    updates: (payload.updates ?? []).filter((item) => item.marketId && item.selectionId && Number.isFinite(item.americanOdds)),
    warning: payload.warning ?? null,
  }
}
