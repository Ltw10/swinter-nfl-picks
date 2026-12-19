import { describe, expect, it } from 'vitest'
import { furthestMisses, gooseEggs, seasonProduction, tallyPlayers, topBy } from './playerStats'
import type { Pick, Week } from './types'

function pick(partial: Partial<Pick> & Pick): Pick {
  return partial
}

const base = {
  id: 'p',
  weekId: 'w',
  playerId: 'a',
  description: 'C. Brown 3+ Recs',
  americanOdds: null,
  statKey: null,
  subjectName: null,
  team: null,
  espnAthleteId: null,
  line: null,
  side: null,
  fanduelMarketId: null,
  fanduelSelectionId: null,
  result: 'hit' as const,
  resultNote: null,
  updatedAt: '',
  updatedBy: '',
}

describe('player stats', () => {
  it('counts the same NFL player across sheet text and a stored name', () => {
    const rows = tallyPlayers([
      pick({ ...base, id: '1', result: 'hit' }),
      pick({ ...base, id: '2', description: 'Chase Brown 80+ Receiving Yards Over', subjectName: 'Chase Brown', espnAthleteId: '4362238', result: 'miss' }),
      pick({ ...base, id: '3', description: 'Bears ML', result: 'hit' }),
      pick({ ...base, id: '4', description: 'James Cook 80+ Rushing Yards Over', subjectName: 'James Cook', result: 'pending' }),
    ])
    const brown = rows.find((row) => row.athleteId === '4362238')
    const cook = rows.find((row) => row.athleteId === '4379399')
    expect(brown).toMatchObject({ bets: 2, hits: 1, misses: 1 })
    expect(cook).toMatchObject({ bets: 1, hits: 0, misses: 0 })
    expect(rows).toHaveLength(2)
  })

  it('returns the top three by the chosen count', () => {
    const rows = [
      { key: 'a', name: 'A', athleteId: '1', bets: 5, hits: 0, misses: 0 },
      { key: 'b', name: 'B', athleteId: '2', bets: 4, hits: 0, misses: 0 },
      { key: 'c', name: 'C', athleteId: '3', bets: 3, hits: 0, misses: 0 },
      { key: 'd', name: 'D', athleteId: '4', bets: 3, hits: 0, misses: 0 },
      { key: 'e', name: 'E', athleteId: '5', bets: 1, hits: 0, misses: 0 },
    ]
    expect(topBy(rows, 'bets').map((row) => row.name)).toEqual(['A', 'B', 'C'])
  })

  it('reads this season yards per game from ESPN stats', () => {
    const production = seasonProduction(
      {
        categories: [
          {
            name: 'rushing',
            labels: ['GP', 'CAR', 'YDS'],
            statistics: [{ season: { year: 2026 }, stats: ['10', '20', '40'] }],
          },
          {
            name: 'receiving',
            labels: ['GP', 'REC', 'TGTS', 'YDS'],
            statistics: [{ season: { year: 2026 }, stats: ['10', '4', '6', '1,010'] }],
          },
          {
            name: 'passing',
            labels: ['GP', 'CMP', 'ATT', 'CMP%', 'YDS'],
            statistics: [{ season: { year: 2025 }, stats: ['10', '1', '1', '100', '500'] }],
          },
        ],
      },
      2026,
    )
    expect(production).toEqual({ games: 10, yards: 1050, yardsPerGame: 105 })
  })

  it('ranks the misses that finished furthest from the line', () => {
    const week = { id: 'w1', label: 'Week 4' } as Week
    const rows = furthestMisses(
      [
        pick({ ...base, id: 'close', weekId: 'w1', result: 'miss', line: 70, side: 'over', subjectName: 'Close', statKey: 'receiving_yards' }),
        pick({ ...base, id: 'far', weekId: 'w1', result: 'miss', line: 80, side: 'over', subjectName: 'Far', statKey: 'receiving_yards' }),
        pick({ ...base, id: 'egg', weekId: 'w1', result: 'miss', line: 20, side: 'over', subjectName: 'Egg', statKey: 'receiving_yards' }),
        pick({ ...base, id: 'hit', weekId: 'w1', result: 'hit', line: 40, side: 'over', subjectName: 'Hit', statKey: 'receiving_yards' }),
      ],
      [week],
      { close: 62, far: 8, egg: 0, hit: 55 },
    )
    expect(rows.map((row) => row.pickId)).toEqual(['far', 'close'])
    expect(rows[0]).toMatchObject({ actual: 8, line: 80, weekLabel: 'Week 4' })
  })

  it('lists yard bets that finished at zero', () => {
    const week = { id: 'w1', label: 'Week 6', sortOrder: 6 } as Week
    const rows = gooseEggs(
      [
        pick({ ...base, id: 'zero', weekId: 'w1', result: 'miss', subjectName: 'Zero', statKey: 'receiving_yards' }),
        pick({ ...base, id: 'yards', weekId: 'w1', result: 'miss', subjectName: 'Yards', statKey: 'rushing_yards' }),
        pick({ ...base, id: 'recs', weekId: 'w1', result: 'miss', subjectName: 'Recs', statKey: 'receptions' }),
        pick({ ...base, id: 'under', weekId: 'w1', result: 'hit', subjectName: 'Under', statKey: 'passing_yards', side: 'under' }),
      ],
      [week],
      { zero: 0, yards: 4, recs: 0, under: 0 },
    )
    expect(rows.map((row) => row.pickId)).toEqual(['under', 'zero'])
    expect(rows[1]).toMatchObject({ name: 'Zero', weekLabel: 'Week 6', statLabel: 'receiving yards' })
  })
})
