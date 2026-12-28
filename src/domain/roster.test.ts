import { describe, expect, it } from 'vitest'
import { espnTeamId, espnTeamIdsFromPayload, skillPlayersFromRoster, subjectsForGame } from './roster'
import { searchSubjects } from './oddsOffers'

const game = {
  id: 'abc',
  awayTeam: 'Arizona Cardinals',
  homeTeam: 'Los Angeles Rams',
  commenceTime: '2026-12-20T18:00:00Z',
}

describe('ESPN skill roster', () => {
  it('reads team ids by abbreviation', () => {
    const ids = espnTeamIdsFromPayload({
      sports: [{ leagues: [{ teams: [{ team: { id: '14', abbreviation: 'LAR', displayName: 'Los Angeles Rams' } }] }] }],
    })
    expect(ids.get('LAR')).toBe('14')
    expect(espnTeamId('BUF')).toBe('2')
    expect(espnTeamId('MIA')).toBe('15')
    expect(espnTeamId('WSH')).toBe('28')
  })

  it('keeps quarterbacks, backs, receivers, and tight ends, including injured players', () => {
    const players = skillPlayersFromRoster(
      {
        athletes: [
          {
            position: 'offense',
            items: [
              { id: '1', displayName: 'Matthew Stafford', position: { abbreviation: 'QB' } },
              { id: '2', displayName: 'Kyren Williams', position: { abbreviation: 'RB' } },
              { id: '3', displayName: 'Rob Havenstein', position: { abbreviation: 'OT' } },
            ],
          },
          {
            position: 'injuredReserveOrOut',
            items: [{ id: '4', displayName: 'Puka Nacua', position: { abbreviation: 'WR' } }],
          },
          {
            position: 'practiceSquad',
            items: [{ id: '5', displayName: 'Alex Bachman', position: { abbreviation: 'WR' } }],
          },
          {
            position: 'defense',
            items: [{ id: '6', displayName: 'Aaron Donald', position: { abbreviation: 'DT' } }],
          },
        ],
      },
      'LAR',
    )
    expect(players.map((player) => player.name)).toEqual(['Kyren Williams', 'Matthew Stafford', 'Puka Nacua'])
  })

  it('searches ESPN players and the two teams in the game', () => {
    const subjects = subjectsForGame(game, [
      { id: '4', name: 'Puka Nacua', team: 'LAR', position: 'WR' },
      { id: '2', name: 'Kyren Williams', team: 'LAR', position: 'RB' },
    ])
    expect(searchSubjects(subjects, 'puka').map((subject) => subject.label)).toEqual(['Puka Nacua'])
    expect(searchSubjects(subjects, 'los angeles rams').map((subject) => subject.label)).toEqual([
      'Kyren Williams',
      'Los Angeles Rams',
      'Puka Nacua',
    ])
    expect(subjects.some((subject) => subject.kind === 'total')).toBe(false)
  })
})
