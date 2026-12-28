import { describe, expect, it } from 'vitest'
import { datesFromGames, firstGameDate, formatBoardDates, formatSlateDates, knownSunday, placementForDate, thanksgivingDate, type SlateGame } from './weekDates'
import type { Week } from './types'

const games: SlateGame[] = [
  { date: '2026-11-15', weekday: 'Sun', teams: ['BAL', 'NO'] },
  { date: '2026-11-16', weekday: 'Mon', teams: ['BAL', 'LAC'] },
  { date: '2026-11-15', weekday: 'Sun', teams: ['HOU', 'CLE'] },
  { date: '2026-11-15', weekday: 'Sun', teams: ['IND', 'MIA'] },
  { date: '2026-11-19', weekday: 'Thu', teams: ['HOU', 'IND'] },
  { date: '2026-09-09', weekday: 'Wed', teams: ['SEA', 'NE'] },
  { date: '2026-09-10', weekday: 'Thu', teams: ['SF', 'LAR'] },
]

describe('week dates', () => {
  it('knows the 2026 Sunday for a numbered week', () => {
    expect(knownSunday(2026, 15)).toBe('2026-12-20')
    expect(formatSlateDates(['2026-12-20'])).toBe('Sunday, December 20, 2026')
    expect(formatBoardDates(['2026-12-20'])).toBe('Sun, Dec 20')
  })

  it('shortens a multi-day slate for the board', () => {
    expect(formatBoardDates(['2026-11-15', '2026-11-16'])).toBe('Nov 15–16')
  })

  it('dates a Monday special from that Monday game, not the Sunday game', () => {
    expect(datesFromGames(games, ['BAL'], 'MNF Special')).toEqual(['2026-11-16'])
  })

  it('dates a Thursday special from the Thursday game those teams played', () => {
    expect(datesFromGames(games, ['HOU', 'IND'], 'TNF Special')).toEqual(['2026-11-19'])
  })

  it('dates Opening Day from the first game of the season', () => {
    const openingGames = games.filter((game) => game.date === '2026-09-09' || game.date === '2026-09-10')
    expect(firstGameDate(openingGames)).toBe('2026-09-09')
    expect(formatSlateDates(['2026-09-09'])).toBe('Wednesday, September 9, 2026')
  })

  it('places a Christmas slate between Week 15 and Week 16', () => {
    expect(thanksgivingDate(2026)).toBe('2026-11-26')
    const weeks = [
      { id: 'w15', label: 'Week 15', sortOrder: 21, espnWeek: 15, slateDate: null, mondayRule: false },
      { id: 'w16', label: 'Week 16', sortOrder: 22, espnWeek: 16, slateDate: null, mondayRule: false },
      { id: 'w17', label: 'Week 17', sortOrder: 23, espnWeek: 17, slateDate: null, mondayRule: false },
    ] as Week[]
    const slot = placementForDate(weeks, '2026-12-25', 2026)
    expect(slot.sortOrder).toBe(21.5)
    expect(slot.espnWeek).toBe(16)
    expect(slot.parentWeekId).toBe('w16')
  })
})
