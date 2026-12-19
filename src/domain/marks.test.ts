import { describe, expect, it } from 'vitest'
import { athleteFromSearch, markForPick, playerFromSearch, teamMentioned, teamsInGame } from './marks'

describe('pick marks', () => {
  it('picks the NFL player on the given team', () => {
    const items = [
      { id: '3918298', displayName: 'Josh Allen', league: 'nfl', type: 'player', teamRelationships: [{ core: { abbreviation: 'BUF' } }] },
      { id: '17102', displayName: 'Josh Allen', league: 'nfl', type: 'player', teamRelationships: [{ core: { abbreviation: 'ARI' } }] },
      { id: '4892153', displayName: 'Josh Allen', league: 'college-football', type: 'player' },
    ]
    expect(athleteFromSearch(items, 'Josh Allen', 'BUF')).toBe('3918298')
    expect(athleteFromSearch(items, 'Josh Allen', null)).toBeNull()
    expect(playerFromSearch(items, 'Josh Allen', ['BUF', 'MIA'])).toEqual({ id: '3918298', team: 'BUF' })
    expect(
      playerFromSearch(
        [{ id: '3915511', displayName: 'Joe Burrow', league: 'nfl', type: 'player', teamRelationships: [{ core: { abbreviation: 'CIN' } }] }],
        'Joe Burrow',
        null,
      ),
    ).toEqual({ id: '3915511', team: 'CIN' })
    expect(
      playerFromSearch(
        [{ id: '4379399', displayName: 'James Cook III', league: 'nfl', type: 'player', teamRelationships: [{ core: { abbreviation: 'BUF' } }] }],
        'James Cook',
        null,
      ),
    ).toEqual({ id: '4379399', team: 'BUF' })
  })

  it('reads a team defense as that team, and a matchup as neither', () => {
    expect(teamMentioned('Cincinnati Bengals Defense')).toBe('CIN')
    expect(teamMentioned('Cincinnati Bengals at Carolina Panthers')).toBeNull()
  })

  it('reads both teams from a game total', () => {
    expect(teamsInGame('Cincinnati Bengals at Carolina Panthers')).toEqual(['CIN', 'CAR'])
  })

  it('uses a headshot for a player prop and a logo for a spread', () => {
    expect(
      markForPick({
        description: 'Chase Brown 60+ Rushing Yards Over',
        statKey: 'rushing_yards',
        subjectName: 'Chase Brown',
        team: 'CIN',
        espnAthleteId: '4362238',
      }),
    ).toMatchObject({ kind: 'player', athleteId: '4362238', team: 'CIN' })
    expect(
      markForPick({
        description: 'Bears ML',
        statKey: null,
        subjectName: null,
        team: null,
        espnAthleteId: null,
      }),
    ).toMatchObject({ kind: 'team', team: 'CHI' })
  })
})
