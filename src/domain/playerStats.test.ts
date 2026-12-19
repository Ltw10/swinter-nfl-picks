import { describe, expect, it } from 'vitest'
import { biggestWins, furthestMisses, gooseEggs, lowestLosses, pickerNamesForPlayer, playersByAverageOdds, seasonProduction, tallyPlayers, topBy } from './playerStats'
import type { Pick, Player, Week } from './types'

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
        pick({ ...base, id: 'catches', weekId: 'w1', result: 'miss', line: 4.5, side: 'over', subjectName: 'Catches', statKey: 'receptions' }),
        pick({ ...base, id: 'pass', weekId: 'w1', result: 'miss', line: 224.5, side: 'over', subjectName: 'Passer', statKey: 'passing_yards' }),
        pick({ ...base, id: 'tds', weekId: 'w1', result: 'miss', line: 1.5, side: 'over', subjectName: 'Tds', statKey: 'passing_tds' }),
        pick({ ...base, id: 'spread', weekId: 'w1', result: 'miss', line: -1.5, side: null, subjectName: null, statKey: 'spread' }),
      ],
      [week],
      { close: 62, far: 8, egg: 0, hit: 55, catches: 1, pass: 175, tds: 0, spread: 0 },
    )
    expect(rows.map((row) => row.pickId)).toEqual(['far', 'catches', 'pass'])
    expect(rows[0]).toMatchObject({ actual: 8, line: 80, percent: 10, weekLabel: 'Week 4' })
    expect(rows[1]).toMatchObject({ actual: 1, line: 5, percent: 20 })
    expect(rows[2]).toMatchObject({ actual: 175, line: 225, percent: 78 })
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

  it('ranks pool members by the average price of their saved picks', () => {
    const people = [
      { id: 'a', name: 'Luke' },
      { id: 'b', name: 'JD' },
    ] as Player[]
    const picks = [
      pick({ ...base, id: 'long', playerId: 'a', description: 'Long Shot Anytime Touchdown', subjectName: 'Long Shot', americanOdds: 150, result: 'miss' }),
      pick({ ...base, id: 'team', playerId: 'a', description: 'Bills -1.5', subjectName: null, americanOdds: 105, result: 'hit' }),
      pick({ ...base, id: 'short', playerId: 'b', description: 'Favorite 20+ Receiving Yards Over', subjectName: 'Favorite', americanOdds: -250, result: 'hit' }),
      pick({ ...base, id: 'blank', playerId: 'b', description: 'No Price 10+ Receiving Yards Over', subjectName: 'No Price', americanOdds: null, result: 'hit' }),
    ]
    expect(playersByAverageOdds(picks, people, 'highest').map((row) => row.name)).toEqual(['Luke', 'JD'])
    expect(playersByAverageOdds(picks, people, 'lowest').map((row) => row.name)).toEqual(['JD', 'Luke'])
    expect(playersByAverageOdds(picks, people, 'lowest')).toMatchObject([{ name: 'JD', legs: 1, averageOdds: -250 }, { name: 'Luke', legs: 2 }])
    expect(playersByAverageOdds(picks, people, 'highest')[0]?.legs).toBe(2)
  })

  it('awards the longest hit and the shortest miss', () => {
    const weeks = [
      { id: 'w1', label: 'Week 1', sortOrder: 1 },
      { id: 'w2', label: 'Week 2', sortOrder: 2 },
    ] as Week[]
    const people = [
      { id: 'a', name: 'Jacob S.' },
      { id: 'b', name: 'Gio' },
    ] as Player[]
    const picks = [
      pick({ ...base, id: 'plus-hit', playerId: 'a', weekId: 'w1', description: 'Bills -1.5', subjectName: null, americanOdds: 105, result: 'hit' }),
      pick({ ...base, id: 'player-hit', playerId: 'b', weekId: 'w2', description: 'Hit 50+ Rushing Yards Over', subjectName: 'Hit', americanOdds: -106, result: 'hit' }),
      pick({ ...base, id: 'long-miss', playerId: 'a', weekId: 'w2', description: 'Missed Long Anytime Touchdown', subjectName: 'Missed Long', americanOdds: 115, result: 'miss' }),
      pick({ ...base, id: 'short-miss', playerId: 'b', weekId: 'w1', description: 'Short Miss 20+ Receiving Yards Over', subjectName: 'Short Miss', americanOdds: -275, result: 'miss' }),
      pick({ ...base, id: 'push', playerId: 'a', weekId: 'w1', description: 'Push 30+ Receiving Yards Over', subjectName: 'Push', americanOdds: -300, result: 'push' }),
      pick({ ...base, id: 'no-odds', playerId: 'b', weekId: 'w2', description: 'No Odds 40+ Receiving Yards Over', subjectName: 'No Odds', americanOdds: null, result: 'miss' }),
    ]
    expect(biggestWins(picks, weeks, people).map((row) => row.pickId)).toEqual(['plus-hit', 'player-hit'])
    expect(biggestWins(picks, weeks, people)[0]).toMatchObject({ pickId: 'plus-hit', name: 'Bills -1.5', pickerName: 'Jacob S.', weekLabel: 'Week 1', odds: 105 })
    expect(lowestLosses(picks, weeks, people).map((row) => row.pickId)).toEqual(['short-miss', 'long-miss'])
    expect(lowestLosses(picks, weeks, people)[0]).toMatchObject({ pickId: 'short-miss', name: 'Short Miss', pickerName: 'Gio', weekLabel: 'Week 1', odds: -275 })
  })

  it('names the pool member who bet on an NFL player', () => {
    const people = [
      { id: 'a', name: 'Luke' },
      { id: 'b', name: 'Gio' },
    ] as Player[]
    const picks = [
      pick({ ...base, id: '1', playerId: 'a', description: 'Romeo Doubs 25+ Receiving Yards Over', subjectName: 'Romeo Doubs', espnAthleteId: '4361432' }),
      pick({ ...base, id: '2', playerId: 'b', description: 'Romeo Doubs Anytime Touchdown', subjectName: 'Romeo Doubs', espnAthleteId: '4361432' }),
    ]
    expect(pickerNamesForPlayer(picks, people, '4361432')).toEqual(['Gio', 'Luke'])
  })
})
