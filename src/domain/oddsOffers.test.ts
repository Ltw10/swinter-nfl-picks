import { describe, expect, it } from 'vitest'
import {
  formatChoiceLine,
  gameHasStarted,
  gamesThroughSundayNight,
  lineNeedsSideChoice,
  linesForSelection,
  offersFromBook,
  marketsForStat,
  pickSubjects,
  PLAYER_PROP_STATS,
  searchOffers,
  searchSubjects,
  seedFromOffer,
  statsForPickSubject,
  TEAM_BET_STATS,
  type OddsGame,
  type PickSubject,
} from './oddsOffers'

const game: OddsGame = {
  id: 'abc',
  awayTeam: 'Arizona Cardinals',
  homeTeam: 'Los Angeles Rams',
  commenceTime: '2026-12-20T18:00:00Z',
}

describe('game list stops at Sunday night', () => {
  const slate: OddsGame[] = [
    { id: 'sat', awayTeam: 'Seattle Seahawks', homeTeam: 'Philadelphia Eagles', commenceTime: '2026-12-19T22:00:00Z' },
    { id: 'snf', awayTeam: 'Detroit Lions', homeTeam: 'Minnesota Vikings', commenceTime: '2026-12-21T01:20:00Z' },
    { id: 'mnf', awayTeam: 'New England Patriots', homeTeam: 'Kansas City Chiefs', commenceTime: '2026-12-22T01:15:00Z' },
    { id: 'next', awayTeam: 'Green Bay Packers', homeTeam: 'Chicago Bears', commenceTime: '2026-12-25T18:00:00Z' },
  ]

  it('keeps Saturday and Sunday night, and drops Monday and the next week', () => {
    expect(gamesThroughSundayNight(slate, '2026-12-20T18:00:00.000Z').map((game) => game.id)).toEqual(['sat', 'snf'])
  })

  it('treats a kickoff that has passed as started', () => {
    const now = Date.parse('2026-12-19T23:00:00Z')
    expect(gameHasStarted('2026-12-19T22:00:00Z', now)).toBe(true)
    expect(gameHasStarted('2026-12-20T18:00:00Z', now)).toBe(false)
  })
})

describe('FanDuel lines become a pick', () => {
  const offers = offersFromBook(game, {
    key: 'fanduel',
    markets: [
      {
        key: 'player_reception_yds',
        sid: '42.100',
        outcomes: [
          { name: 'Over', description: 'Puka Nacua', team: 'Los Angeles Rams', price: -115, point: 69.5, sid: 9001 },
          { name: 'Under', description: 'Puka Nacua', team: 'Los Angeles Rams', price: -105, point: 69.5, sid: 9002 },
        ],
      },
      {
        key: 'player_reception_yds_alternate',
        sid: '42.101',
        outcomes: [{ name: 'Over', description: 'Puka Nacua', team: 'Los Angeles Rams', price: 120, point: 89.5, sid: 9005 }],
      },
      {
        key: 'player_anytime_td',
        sid: '42.200',
        outcomes: [{ name: 'Yes', description: 'Kyren Williams', price: 140, sid: 9003 }],
      },
      {
        key: 'spreads',
        sid: '42.300',
        outcomes: [{ name: 'Arizona Cardinals', price: -110, point: 16.5, sid: 9004 }],
      },
      {
        key: 'h2h',
        outcomes: [{ name: 'Los Angeles Rams', price: -250 }],
      },
      {
        key: 'totals',
        outcomes: [
          { name: 'Over', price: -108, point: 47.5 },
          { name: 'Under', price: -112, point: 47.5 },
        ],
      },
    ],
  })

  it('names the line the way the board does and keeps the FanDuel ids', () => {
    const puka = offers.find((offer) => offer.label === 'Puka Nacua 70+ Receiving Yards Over')
    expect(puka?.label).toBe('Puka Nacua 70+ Receiving Yards Over')
    expect(puka?.team).toBe('LAR')
    expect(seedFromOffer(puka!)).toMatchObject({
      description: 'Puka Nacua 70+ Receiving Yards Over',
      americanOdds: -115,
      subjectName: 'Puka Nacua',
      team: 'LAR',
      statKey: 'receiving_yards',
      line: 69.5,
      side: 'over',
      fanduelMarketId: '42.100',
      fanduelSelectionId: '9001',
      espnAthleteId: null,
    })
    expect(offers.find((offer) => offer.statKey === 'anytime_td')?.label).toBe('Kyren Williams Anytime Touchdown')
    expect(offers.find((offer) => offer.statKey === 'spread')?.label).toBe('Arizona Cardinals +16.5 Spread')
    expect(offers.find((offer) => offer.statKey === 'moneyline')?.label).toBe('Los Angeles Rams Moneyline')
    expect(offers.find((offer) => offer.side === 'under' && offer.statKey === 'total')?.label).toBe(
      'Arizona Cardinals at Los Angeles Rams 47.5 Over/Under Under',
    )
  })

  it('finds a line from a player and a number, including the raw point', () => {
    expect(searchOffers(offers, 'puka 69.5').map((offer) => offer.side).sort()).toEqual(['over', 'under'])
    expect(searchOffers(offers, 'kyren').map((offer) => offer.label)).toEqual(['Kyren Williams Anytime Touchdown'])
    const subjects = pickSubjects(offers)
    expect(searchSubjects(subjects, 'puka').map((subject) => subject.label)).toEqual(['Puka Nacua'])
    expect(searchSubjects(subjects, 'rams').map((subject) => subject.label)).toContain('Los Angeles Rams')
    const puka: PickSubject = {
      key: 'player:puka',
      label: 'Puka Nacua',
      detail: 'Los Angeles Rams',
      searchText: 'puka nacua',
      kind: 'player',
      team: 'LAR',
      athleteId: '123',
    }
    expect(statsForPickSubject(puka)).toEqual(PLAYER_PROP_STATS)
    expect(statsForPickSubject(puka)).toEqual(expect.arrayContaining(['rush_rec_yards', 'passing_tds']))
    expect(linesForSelection(offers, puka, 'receiving_yards')).toEqual([69.5, 89.5])
    expect(lineNeedsSideChoice(offers, puka, 'receiving_yards', 69.5)).toBe(true)
    expect(lineNeedsSideChoice(offers, puka, 'receiving_yards', 89.5)).toBe(false)
    expect(seedFromOffer(offers.find((offer) => offer.label === 'Puka Nacua 70+ Receiving Yards Over')!, puka).espnAthleteId).toBe('123')
    expect(formatChoiceLine('receiving_yards', 69.5, { over: true, under: true })).toBe('69.5')
    expect(formatChoiceLine('receiving_yards', 24.5, { over: true, under: false })).toBe('25+')
    expect(formatChoiceLine('receiving_yards', 31.5, { over: true, under: false })).toBe('31.5')
    expect(formatChoiceLine('spread', 16.5)).toBe('+16.5')
    const rams: PickSubject = {
      key: 'team:LAR',
      label: 'Los Angeles Rams',
      detail: 'Team',
      searchText: 'los angeles rams',
      kind: 'team',
      team: 'LAR',
      athleteId: null,
    }
    expect(statsForPickSubject(rams)).toEqual(TEAM_BET_STATS)
    expect(marketsForStat('receiving_yards')).toEqual(['player_reception_yds', 'player_reception_yds_alternate'])
    expect(marketsForStat('anytime_td')).toEqual(['player_anytime_td'])
    expect(searchOffers(offers, '')).toEqual([])
  })

  it('reads the FanDuel market id from the bet-slip link when the market sid is empty', () => {
    const linked = offersFromBook(game, {
      key: 'fanduel',
      markets: [
        {
          key: 'player_reception_yds',
          sid: null,
          outcomes: [
            {
              name: 'Over',
              description: 'Puka Nacua',
              team: 'Los Angeles Rams',
              price: -115,
              point: 69.5,
              sid: 9001,
              link: 'https://sportsbook.fanduel.com/addToBetslip?marketId=42.448600011&selectionId=9001',
            },
          ],
        },
      ],
    })
    expect(linked[0]).toMatchObject({
      fanduelMarketId: '42.448600011',
      fanduelSelectionId: '9001',
    })
  })
})
