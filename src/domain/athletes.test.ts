import { describe, expect, it } from 'vitest'
import { catalogTeam, espnIdForPlayerName, formatPickDescription, knownLeg, withKnownAthlete } from './knownAthletes'
import { identityFromOddsOutcome } from './oddsApi'
import type { Pick } from './types'

const SHEET = [
  'A. Jeanty 50+ Rushing',
  'A. Richardson 40+ Rushing',
  'A.J. Brown 50+ Receiving',
  'Amon Ra 7+ Recs',
  'Amon Ra 70+ Receiving',
  'Amon Ra ATD',
  'B. Allen 50+ Rushing',
  'B. Bowers ATD',
  'B. Corum 40+ Rushing',
  'B. Hall ATD',
  'B. Irving 3+ Recs',
  'B. Irving 50+ Rushing',
  'Bears ML',
  'Bijan 70+ Rush',
  'Bills -1.5',
  'Burden 4+ Recs',
  'C. Brown 3+ Recs',
  'C. Brown 5+ Recs',
  'C. Godwin 20+ Receiving',
  'C. Godwin 4+ Recs',
  'C. Hubbard 20+ Receiving',
  'C. Hubbard 60+ Rushing',
  'C. Lamb 60+ Receiving',
  'C. Lamb ATD',
  "C. Parkinson 25+ Rec'ving",
  'C. Rod 60+ Rushing',
  'C. Stroud 2+ TDs',
  'C. Tate 70+ Receiving',
  'C. Watson 70+ Receiving',
  'C. Williams 2+ Passing TDs',
  'Cardinals Spread 16.5+',
  'CMC 4+ Receptions',
  'CMC 40+ Rushing',
  'CMC 49.5+ Rushing',
  'CMC 50+ Rushing',
  'D. Adams 40+ Receiving',
  'D. Adams 70+ Receiving',
  'D. Henry ATD',
  'D. Maye under 232.5 Passing',
  'D. Singletary ATD',
  'D. Swift 16+ Rushing',
  'D. Swift 2+ Receptions',
  'D. Swift 2+ Recs',
  'D. Swift 50+ Rushing',
  'D. Waller 2+ Recs',
  "Davante 60+ Rec'ving",
  'Downs 40+ Recieving',
  'E. Johnson 3+ Recs',
  'E. Johnson 70+ Rushing',
  'Flournoy 20+ Receiving',
  'G. Kittle 50+ Receiving',
  'G. Pickens 50+ Receiving',
  'Germie Bernard 4+ Recs',
  'Giants +6.5',
  'Gibbs 4+ Recs',
  'H. Fannin 3+ Recs',
  'Hockenson 3+ Receptions',
  'I. Likely 40+ Receiving',
  'J. Allen 20+ Rushing',
  'J. Allen 31.5+ Rushing',
  'J. Chase 70+ Receiving',
  'J. Chase 80+ Receiving',
  'J. Cook 2+ Recs',
  'J. Cook ATD',
  'J. Cuevas 15+ Receiving',
  'J. Downs 30+ Receiving',
  'J. Downs 40+ Receiving',
  'J. Goff 250+ Passing',
  'J. Jefferson 70+',
  'J. Jefferson 70+ Receiving',
  'J. Jefferson 80+ Receiving',
  'J. Johnson 4+ Recs',
  'J. Love 50+ Rushing',
  'J. Price 40+ Rushing',
  'J. Taylor 60+ Rushing',
  'J. Taylor 70+ Rushing',
  'J. Warren 50+ Rushing',
  'Ja. Williams 40+ Recieving',
  'Jags ML',
  'Jeanty 35+ Rushing',
  'Juwan 4+ Receptions',
  'K. Gainwell 3+ Receptions',
  'K. Monongai 70+ Rushing',
  'K. Murray 20+ Rushing',
  'K. Williams 60+ Rushing/Receiving',
  'K. Williams ATD',
  'L. Burden 40+ Receiving',
  'L. Burden 50+ Receiving',
  'Lions ML',
  'M. Fields 2+ Recs',
  'M. Gesicki 30+ Receiving',
  'M. Nabers 70+ Receiving',
  'McBride 50+ Receiving',
  'Monongai 40+ R/R',
  'N. Collins 50+ Receiving',
  'N. Collins 60+ Receiving',
  'N. Collins 70+ Receiving',
  'Nico 50+ Receiving',
  'O. Gordon 60+ Rushing',
  'Olave 70+ Receiving',
  'P. Friermuth 3+ Recs',
  'Panthers +2.5',
  'Pickens 50+ Receiving',
  'Puka 70+ Receiving',
  'Puka 80+ Receiving',
  'R. Doubs 25+ Receiving',
  'S. Diggs 30+ Receiving',
  'S. Diggs 4+ Recs',
  'S. Diggs 50+ Receiving',
  'S. McGowan 30+ Rushing',
  'S. Perine 30+ Rushing',
  'Saints +8.5',
  'Saquon 60+ Rushing',
  'Saquon 80+ Rushing',
  'Saquon ATD',
  'Shough 225+ Passing',
  'Skattebo 40+ Rushing',
  'Swift 50+ Rushing',
  'T. Henderson 30+ Rushing',
  'T. Higbee 20+ Receiving',
  'T. Higgins 50+ Receiving',
  'T. Kelce 40+ Receiving',
  'T. Law 237.5+ Passing',
  'T. McBride 70+ Receiving',
  'T. McMillan 5+ Recs',
  'T. Shough 200+ Passing',
  'T. Shough 225+ Passing',
  'T. Warren 30+ Receiving',
  'Tank Dell 40+ Receiving',
  'Z. Flowers 60+ Receiving',
  'Z. Flowers 70 + Receiving',
]

function blank(description: string): Pick {
  return {
    id: 'p',
    weekId: 'w',
    playerId: 'a',
    description,
    americanOdds: null,
    statKey: null,
    subjectName: null,
    team: null,
    espnAthleteId: null,
    line: null,
    side: null,
    fanduelMarketId: null,
    fanduelSelectionId: null,
    result: 'pending',
    resultNote: null,
    updatedAt: '',
    updatedBy: '',
  }
}

describe('sheet player names', () => {
  it('fills every sheet pick except the ambiguous J. Johnson', () => {
    for (const description of SHEET) {
      const known = knownLeg(description)
      if (description === 'J. Johnson 4+ Recs') {
        expect(known).toBeNull()
        continue
      }
      expect(known, description).not.toBeNull()
      expect(known?.team, description).toBeTruthy()
      if (known?.espnAthleteId) {
        expect(known.subjectName, description).toBeTruthy()
        if (description === 'J. Jefferson 70+') expect(known.statKey).toBeNull()
        else expect(known.statKey, description).toBeTruthy()
      } else {
        expect(known?.subjectName).toBeNull()
        expect(known?.statKey, description).toBeTruthy()
        if (description.startsWith('Cardinals')) expect(known?.line).toBeNull()
      }
    }
  })

  it('uses the ESPN display name and does not replace a different typed name', () => {
    expect(knownLeg('Puka 70+ Receiving')).toMatchObject({
      subjectName: 'Puka Nacua',
      team: 'LAR',
      espnAthleteId: '4426515',
      statKey: 'receiving_yards',
      line: 69.5,
      side: 'over',
    })
    expect(knownLeg('D. Maye under 232.5 Passing')).toMatchObject({
      subjectName: 'Drake Maye',
      statKey: 'passing_yards',
      line: 232.5,
      side: 'under',
    })
    expect(knownLeg('K. Monongai 70+ Rushing')?.subjectName).toBe('Kyle Monangai')
    const custom = withKnownAthlete({ ...blank('Puka 70+ Receiving'), subjectName: 'Someone Else' })
    expect(custom.subjectName).toBe('Someone Else')
    expect(custom.espnAthleteId).toBeNull()
    const filled = withKnownAthlete(blank('Bears ML'))
    expect(filled.team).toBe('CHI')
    expect(filled.subjectName).toBeNull()
    expect(filled.statKey).toBe('moneyline')
    expect(formatPickDescription(knownLeg('K. Williams 60+ Rushing/Receiving')!)).toBe(
      'Kyren Williams 60+ Rushing + Receiving Yards Over',
    )
    expect(formatPickDescription(knownLeg('C. Brown 3+ Recs')!)).toBe('Chase Brown 2.5 Receptions Over')
    expect(formatPickDescription(knownLeg('C. Brown 5+ Recs')!)).toBe('Chase Brown 5+ Receptions Over')
    expect(formatPickDescription(knownLeg('J. Allen 31.5+ Rushing')!)).toBe('Josh Allen 31.5 Rushing Yards Over')
    expect(formatPickDescription(knownLeg('T. Law 237.5+ Passing')!)).toBe('Trevor Lawrence 237.5 Passing Yards Over')
    expect(formatPickDescription(knownLeg('K. Williams ATD')!)).toBe('Kyren Williams Anytime Touchdown')
    expect(formatPickDescription(knownLeg('Bills -1.5')!)).toBe('Buffalo Bills -1.5 Spread')
    expect(formatPickDescription(knownLeg('Giants +6.5')!)).toBe('New York Giants +6.5 Spread')
    expect(formatPickDescription(knownLeg('Bears ML')!)).toBe('Chicago Bears Moneyline')
    expect(espnIdForPlayerName('James Cook')).toBe('4379399')
    expect(catalogTeam('James Cook')).toBe('BUF')
    expect(espnIdForPlayerName('James Cook III')).toBe('4379399')
    expect(
      formatPickDescription({
        subjectName: 'Buffalo Bills at Kansas City Chiefs',
        team: null,
        statKey: 'total',
        line: 47.5,
        side: 'over',
      }),
    ).toBe('Buffalo Bills at Kansas City Chiefs 47.5 Over/Under Over')
  })
})

describe('Odds API identity', () => {
  it('takes the player from a prop description and the team from a team-market name', () => {
    expect(identityFromOddsOutcome({ name: 'Over', description: 'David Blough' }, 'player_pass_yds')).toEqual({
      subjectName: 'David Blough',
      team: null,
    })
    expect(
      identityFromOddsOutcome({ name: 'Over', description: 'Puka Nacua', team: 'Los Angeles Rams' }, 'player_reception_yds'),
    ).toEqual({ subjectName: 'Puka Nacua', team: 'Los Angeles Rams' })
    expect(identityFromOddsOutcome({ name: 'Kansas City Chiefs' }, 'h2h')).toEqual({
      subjectName: null,
      team: 'Kansas City Chiefs',
    })
    expect(identityFromOddsOutcome({ name: 'Buffalo Bills' }, 'spreads')).toEqual({
      subjectName: null,
      team: 'Buffalo Bills',
    })
  })
})
