import { parseDollarsCell } from './money'
import { classifyWeeks, isAddedSlateLabel, isMondaySpecialLabel } from './rules'
import type { Pick, Player, PoolState, Settings, Week } from './types'

export const DEFAULT_SETTINGS: Settings = {
  seasonName: '2026',
  buyInCents: 1000,
  missFeeCents: 500,
  weeklyStakeBps: 1500,
  mondayStakeBps: 300,
  oddsFloor: -300,
  mondayThresholdBps: 5000,
  fanduelState: '',
}

const INITIAL_COMMISSIONER = 'Luke W.'

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((parsed) => parsed.some((value) => value.trim() !== ''))
}

export function slug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function uniqueId(base: string, used: Set<string>): string {
  let next = base
  let suffix = 2
  while (used.has(next)) {
    next = `${base}-${suffix}`
    suffix += 1
  }
  used.add(next)
  return next
}

/** Opening Day is the Week 1 opener. Thanksgiving is a separate slate inside ESPN week 12. */
export function espnWeekFromLabel(label: string): number | null {
  const text = label.trim()
  const match = text.match(/^Week\s+(\d+)$/i)
  if (match) return Number(match[1])
  if (/^opening day$/i.test(text)) return 1
  if (/thank/i.test(text)) return 12
  return null
}

function rowLabel(row: string[]): string {
  return (row[0] ?? '').trim()
}

export function importSpreadsheet(csv: string): PoolState {
  const rows = parseCsv(csv)
  const headers = (rows[0] ?? []).slice(1).map((header) => header.trim())
  const playerRows: string[][] = []
  const labeled = new Map<string, string[]>()
  const records = new Map<string, { official: string; specials: string }>()
  let section: 'picks' | 'money' | 'records' = 'picks'

  for (const row of rows.slice(1)) {
    const label = rowLabel(row)
    if (label === 'Name' && (row[1] ?? '').includes('Official')) {
      section = 'records'
      continue
    }
    if (section === 'records') {
      if (!label || label === 'Payments Owed') break
      records.set(label, { official: (row[1] ?? '').trim(), specials: (row[2] ?? '').trim() })
      continue
    }
    if (label.replace(/:$/, '') === 'Current Pot Amount') section = 'money'
    if (section === 'money') {
      if (label) labeled.set(label.replace(/:$/, ''), row)
      continue
    }
    if (!label) continue
    playerRows.push(row)
  }

  const usedIds = new Set<string>()
  const players: Player[] = []
  const seenNames = new Set<string>()
  for (const row of playerRows) {
    const name = rowLabel(row)
    if (!name || seenNames.has(name) || name === 'Official Record') continue
    if (!row.slice(1).some((cell) => cell.trim())) continue
    seenNames.add(name)
    const record = records.get(name)
    players.push({
      id: uniqueId(slug(name), usedIds),
      name,
      email: '',
      isCommissioner: name === INITIAL_COMMISSIONER,
      active: true,
      sheetOfficial: record?.official || null,
      sheetSpecials: record?.specials || null,
    })
  }

  const weeks: Week[] = []
  let lastOfficial: Week | null = null
  headers.forEach((label, index) => {
    if (!label) return
    const monday = isMondaySpecialLabel(label)
    const added = isAddedSlateLabel(label)
    const type = monday ? 'special' : 'official'
    const week: Week = {
      id: `week-${index}-${slug(label)}`,
      label,
      type,
      status: 'settled',
      ledgerMode: 'sheet',
      sortOrder: index,
      locksAt: null,
      parentWeekId: monday || added ? lastOfficial?.id ?? null : null,
      eligiblePlayerIds: null,
      mondayRule: false,
      espnWeek: monday || added ? lastOfficial?.espnWeek ?? espnWeekFromLabel(label) : espnWeekFromLabel(label),
      stakeBps: null,
      settledStakeCents: null,
      settledMissFeeCents: null,
      settledTicketStatus: null,
      settledPayoutCents: null,
      settledOdds: null,
    }
    weeks.push(week)
    if (!monday) lastOfficial = week
  })

  const picks: Pick[] = []
  for (const row of playerRows) {
    const name = rowLabel(row)
    const player = players.find((candidate) => candidate.name === name)
    if (!player) continue
    headers.forEach((label, index) => {
      const description = (row[index + 1] ?? '').trim()
      if (!label || !description) return
      const week = weeks.find((candidate) => candidate.sortOrder === index)
      if (!week) return
      picks.push({
        id: `pick-${week.id}-${player.id}`,
        weekId: week.id,
        playerId: player.id,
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
        updatedAt: '2026-12-18T00:00:00.000Z',
        updatedBy: 'import',
      })
    })
  }

  const usedColumn = (index: number) => {
    const hasPick = picks.some((pick) => weeks.find((week) => week.id === pick.weekId)?.sortOrder === index)
    const current = labeled.get('Current Pot Amount')
    const next = labeled.get('Next Week Pot')
    return hasPick || parseDollarsCell(current?.[index + 1] ?? '') != null || parseDollarsCell(next?.[index + 1] ?? '') != null
  }

  let opened = false
  for (const week of weeks) {
    if (usedColumn(week.sortOrder)) {
      week.status = 'settled'
      week.ledgerMode = 'sheet'
      continue
    }
    if (!opened && week.type === 'official') {
      week.status = 'open'
      week.ledgerMode = 'app'
      week.locksAt = '2026-12-20T18:00:00.000Z'
      opened = true
      continue
    }
    week.status = 'scheduled'
    week.ledgerMode = 'app'
  }

  const snapshots = weeks.flatMap((week) => {
    const cents = parseDollarsCell(labeled.get('Next Week Pot')?.[week.sortOrder + 1] ?? '')
    if (cents == null) return []
    return [{ label: `After ${week.label}`, potCents: cents, kind: 'sheet' as const }]
  })
  const importedPot = snapshots.length > 0 ? snapshots[snapshots.length - 1].potCents : 0

  return classifyWeeks({
    settings: { ...DEFAULT_SETTINGS },
    players,
    weeks,
    picks,
    ledger: [
      {
        id: 'ledger-import',
        weekId: null,
        type: 'import',
        amountCents: importedPot,
        playerId: null,
        note: 'Pot imported from the spreadsheet after the last settled week.',
        createdAt: '2026-12-18T00:00:00.000Z',
        createdBy: null,
        generated: false,
      },
    ],
    snapshots,
  })
}
