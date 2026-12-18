import { readFileSync, writeFileSync } from 'node:fs'
import { importSpreadsheet } from '../src/domain/importSpreadsheet'

const csv = readFileSync(new URL('../Swinter Picks Pool 2026 - Sheet1.csv', import.meta.url), 'utf8')
const state = importSpreadsheet(csv)
const payload = { seasonId: 'season-2026', ...state }
const out = new URL('../supabase/.seed-payload.json', import.meta.url)
writeFileSync(out, JSON.stringify(payload))
console.log(
  JSON.stringify({
    players: state.players.map((player) => player.id),
    weeks: state.weeks.length,
    picks: state.picks.length,
    ledger: state.ledger.length,
    snapshots: state.snapshots.length,
  }),
)
