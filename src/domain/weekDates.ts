import { isMondaySpecialLabel } from './rules'
import type { Pick, Week } from './types'

export interface SlateGame {
  date: string
  weekday: string
  teams: string[]
}

/** 2026 regular-season Sundays, used until the ESPN scoreboard answers. */
const SUNDAYS_2026: Record<number, string> = {
  1: '2026-09-13',
  2: '2026-09-20',
  3: '2026-09-27',
  4: '2026-10-04',
  5: '2026-10-11',
  6: '2026-10-18',
  7: '2026-10-25',
  8: '2026-11-01',
  9: '2026-11-08',
  10: '2026-11-15',
  11: '2026-11-22',
  12: '2026-11-29',
  13: '2026-12-06',
  14: '2026-12-13',
  15: '2026-12-20',
  16: '2026-12-27',
  17: '2027-01-03',
  18: '2027-01-10',
}

const gameCache = new Map<string, Promise<SlateGame[]>>()

export function isNumberedWeek(label: string): boolean {
  return /^week\s+\d+$/i.test(label.trim())
}

export function knownSunday(seasonYear: number, espnWeek: number | null): string | null {
  if (seasonYear !== 2026 || espnWeek == null) return null
  return SUNDAYS_2026[espnWeek] ?? null
}

export function isOpeningDay(label: string): boolean {
  return /^opening day$/i.test(label.trim())
}

/** 2026 kickoff was Wednesday, September 9, used until the ESPN scoreboard answers. */
export function knownOpener(seasonYear: number): string | null {
  return seasonYear === 2026 ? '2026-09-09' : null
}

export function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function weekdayUtc(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay()
}

/** Fourth Thursday in November. */
export function thanksgivingDate(seasonYear: number): string {
  const novemberFirst = `${seasonYear}-11-01`
  const weekday = weekdayUtc(novemberFirst)
  const firstThursday = addDays(novemberFirst, (4 - weekday + 7) % 7)
  return addDays(firstThursday, 21)
}

/** Sunday that closes the NFL week containing this date. Monday belongs to the Sunday before it. */
export function sundayForSlateDate(date: string): string {
  const weekday = weekdayUtc(date)
  if (weekday === 1) return addDays(date, -1)
  return addDays(date, (7 - weekday) % 7)
}

export function espnWeekForSlateDate(date: string, seasonYear: number): number | null {
  if (seasonYear !== 2026) return null
  const sunday = sundayForSlateDate(date)
  const opener = knownOpener(seasonYear)
  if (opener && date <= opener && sunday === SUNDAYS_2026[1]) return 1
  for (const [week, known] of Object.entries(SUNDAYS_2026)) {
    if (known === sunday) return Number(week)
  }
  return null
}

/** Date used to place a week on the board. */
export function comparisonDate(week: Week, seasonYear: number): string | null {
  if (week.slateDate) return week.slateDate
  if (isNumberedWeek(week.label)) return knownSunday(seasonYear, week.espnWeek)
  if (isOpeningDay(week.label)) return knownOpener(seasonYear)
  if (/thank/i.test(week.label)) return thanksgivingDate(seasonYear)
  if (week.mondayRule || isMondaySpecialLabel(week.label)) {
    const sunday = knownSunday(seasonYear, week.espnWeek)
    return sunday ? addDays(sunday, 1) : null
  }
  return null
}

export interface SlatePlacement {
  sortOrder: number
  parentWeekId: string | null
  espnWeek: number | null
}

/** Put an added slate on the board by its date, between the weeks around it. */
export function placementForDate(weeks: Week[], date: string, seasonYear: number): SlatePlacement {
  const ordered = [...weeks].sort((a, b) => a.sortOrder - b.sortOrder)
  const nextIndex = ordered.findIndex((week) => {
    const other = comparisonDate(week, seasonYear)
    return other != null && other > date
  })
  const before = nextIndex === -1 ? ordered.at(-1) : nextIndex === 0 ? undefined : ordered[nextIndex - 1]
  const after = nextIndex === -1 ? undefined : ordered[nextIndex]
  let sortOrder = 1
  if (before && after) sortOrder = (before.sortOrder + after.sortOrder) / 2
  else if (before) sortOrder = before.sortOrder + 1
  else if (after) sortOrder = after.sortOrder - 1

  const espnWeek = espnWeekForSlateDate(date, seasonYear)
  const parent =
    ordered.find((week) => week.espnWeek === espnWeek && isNumberedWeek(week.label)) ??
    ordered.find((week) => isOpeningDay(week.label) && espnWeek === 1)
  return { sortOrder, parentWeekId: parent?.id ?? null, espnWeek }
}

/** Re-seat added slates that have a date, so the board and the pot follow that date. */
export function placeDatedSpecials(weeks: Week[], seasonYear: number): Week[] {
  const moving = weeks.filter((week) => week.slateDate && week.id.startsWith('special-') && !week.mondayRule)
  if (moving.length === 0) return weeks
  let rest = weeks.filter((week) => !moving.includes(week))
  const ordered = [...moving].sort(
    (a, b) => (a.slateDate ?? '').localeCompare(b.slateDate ?? '') || a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
  )
  for (const week of ordered) {
    const slot = placementForDate(rest, week.slateDate as string, seasonYear)
    rest = [
      ...rest,
      {
        ...week,
        sortOrder: slot.sortOrder,
        espnWeek: week.espnWeek ?? slot.espnWeek,
        parentWeekId: week.parentWeekId ?? slot.parentWeekId,
      },
    ]
  }
  return rest
}

/** Dates that can be shown before the ESPN scoreboard answers. */
export function knownDatesForWeek(week: Week, seasonYear: number): string[] {
  if (week.slateDate) return [week.slateDate]
  if (isNumberedWeek(week.label)) {
    const sunday = knownSunday(seasonYear, week.espnWeek)
    return sunday ? [sunday] : []
  }
  if (isOpeningDay(week.label)) {
    const opener = knownOpener(seasonYear)
    return opener ? [opener] : []
  }
  return []
}

export function firstGameDate(games: SlateGame[]): string | null {
  return games.map((game) => game.date).sort()[0] ?? null
}

function easternParts(iso: string): { date: string; weekday: string } | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return { date: `${value('year')}-${value('month')}-${value('day')}`, weekday: value('weekday') }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

export function parseSlateGames(data: unknown): SlateGame[] {
  const events = asRecord(data)?.events
  if (!Array.isArray(events)) return []
  return events.flatMap((event) => {
    const record = asRecord(event)
    const iso = typeof record?.date === 'string' ? record.date : ''
    const parts = iso ? easternParts(iso) : null
    const competition = Array.isArray(record?.competitions) ? asRecord(record.competitions[0]) : null
    const competitors = Array.isArray(competition?.competitors) ? competition.competitors : []
    const teams = competitors.flatMap((competitor) => {
      const abbreviation = asRecord(asRecord(competitor)?.team)?.abbreviation
      return typeof abbreviation === 'string' ? [abbreviation] : []
    })
    if (!parts || teams.length === 0) return []
    return [{ date: parts.date, weekday: parts.weekday, teams }]
  })
}

export async function fetchSlateGames(seasonYear: number, espnWeek: number): Promise<SlateGame[]> {
  const key = `${seasonYear}-${espnWeek}`
  const cached = gameCache.get(key)
  if (cached) return cached
  const pending = fetch(
    `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${seasonYear}&seasontype=2&week=${espnWeek}`,
  ).then(async (response) => {
    if (!response.ok) throw new Error(`ESPN scoreboard returned ${response.status}`)
    return parseSlateGames(await response.json())
  })
  gameCache.set(key, pending)
  try {
    return await pending
  } catch (error) {
    gameCache.delete(key)
    throw error
  }
}

function nearbyWeeks(espnWeek: number | null): number[] {
  if (espnWeek == null) return []
  return [espnWeek - 1, espnWeek, espnWeek + 1].filter((week) => week >= 1 && week <= 18)
}

/** Dates for a special, Opening Day, or Thanksgiving, from the games those picks are on. */
export function datesFromGames(games: SlateGame[], teams: string[], label: string): string[] {
  const wanted = new Set(teams.filter(Boolean))
  if (wanted.size === 0) return []
  let matched = games.filter((game) => game.teams.some((team) => wanted.has(team)))
  if (isMondaySpecialLabel(label)) matched = matched.filter((game) => game.weekday === 'Mon')
  else if (/tnf|thursday|thank/i.test(label)) matched = matched.filter((game) => game.weekday === 'Thu' || game.weekday === 'Wed')
  return [...new Set(matched.map((game) => game.date))].sort()
}

export function formatSlateDates(dates: string[]): string | null {
  if (dates.length === 0) return null
  const formatted = dates.map((date) =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`)),
  )
  if (formatted.length === 1) return formatted[0]
  const first = new Date(`${dates[0]}T12:00:00Z`)
  const last = new Date(`${dates[dates.length - 1]}T12:00:00Z`)
  const sameMonth = first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()
  if (sameMonth) {
    const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(first)
    return `${month} ${first.getUTCDate()}–${last.getUTCDate()}, ${first.getUTCFullYear()}`
  }
  return `${formatted[0]} – ${formatted[formatted.length - 1]}`
}

/** Compact date for the board columns, such as Sun, Dec 20. */
export function formatBoardDates(dates: string[]): string | null {
  if (dates.length === 0) return null
  const short = (date: string) =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`))
  if (dates.length === 1) return short(dates[0])
  const first = new Date(`${dates[0]}T12:00:00Z`)
  const last = new Date(`${dates[dates.length - 1]}T12:00:00Z`)
  const sameMonth = first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()
  if (sameMonth) {
    const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(first)
    return `${month} ${first.getUTCDate()}–${last.getUTCDate()}`
  }
  return `${short(dates[0])} – ${short(dates[dates.length - 1])}`
}

export async function datesForWeek(week: Week, picks: Pick[], seasonYear: number): Promise<string[]> {
  if (week.slateDate) return [week.slateDate]
  if (isNumberedWeek(week.label)) {
    const fallback = knownSunday(seasonYear, week.espnWeek)
    if (week.espnWeek == null) return fallback ? [fallback] : []
    try {
      const games = await fetchSlateGames(seasonYear, week.espnWeek)
      const sunday = games.find((game) => game.weekday === 'Sun')?.date ?? fallback
      return sunday ? [sunday] : []
    } catch {
      return fallback ? [fallback] : []
    }
  }

  if (isOpeningDay(week.label)) {
    const fallback = knownOpener(seasonYear)
    if (week.espnWeek == null) return fallback ? [fallback] : []
    try {
      const games = await fetchSlateGames(seasonYear, week.espnWeek)
      const opener = firstGameDate(games) ?? fallback
      return opener ? [opener] : []
    } catch {
      return fallback ? [fallback] : []
    }
  }

  const teams = picks.filter((pick) => pick.weekId === week.id).flatMap((pick) => (pick.team ? [pick.team] : []))
  if (week.espnWeek == null) return []
  const current = await fetchSlateGames(seasonYear, week.espnWeek).catch(() => [])
  const onThisWeek = datesFromGames(current, teams, week.label)
  if (onThisWeek.length > 0) return onThisWeek
  const nearby = nearbyWeeks(week.espnWeek).filter((espnWeek) => espnWeek !== week.espnWeek)
  const games = (await Promise.all(nearby.map((espnWeek) => fetchSlateGames(seasonYear, espnWeek).catch(() => [])))).flat()
  return datesFromGames(games, teams, week.label)
}

export async function dateLabelForWeek(week: Week, picks: Pick[], seasonYear: number): Promise<string | null> {
  return formatSlateDates(await datesForWeek(week, picks, seasonYear))
}
