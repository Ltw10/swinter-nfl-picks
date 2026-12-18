# Swinter picks

A private web app for the Swinter NFL pool. Each person files one FanDuel leg a week. Those legs become one group parlay. A commissioner places it, grades the results, and the pot follows.

The season lives in Supabase, in the `swinter` schema. Copy `.env.example` to `.env.local` and set the publishable key before `npm run dev`. Sign in with email. The first commissioner enters the one-time setup code. Everyone else is linked when a commissioner saves that person's email on the roster.

## Run it

```bash
npm install
npm test
npm run dev
```

Open the printed local URL and sign in. You stay signed in as yourself. A commissioner clicks any pick on the board to change the leg or the result. A player clicks their own open pick.

`npm run build` writes a static site to `dist/`. The routes use a hash (`/#/settings`) so the build can be hosted on GitHub Pages without a server.

## What you can do

- See every pick on the board before anyone locks the week.
- File a leg with American odds. Players cannot file a price worse than the odds floor (default -300).
- Lock, unlock, or void a week, edit anyone's leg, and override a grade. Commissioners can do all of that.
- Post a settlement. A lost official week removes the stake and adds the miss fee for each miss. A win adds the payout FanDuel returned. Specials do not charge the miss fee.
- Let the app open Monday when half or fewer of the roster hit, and only those hitters can file a Monday leg.
- Change the buy-in, miss fee, stake percents, odds floor, Monday cutoff, and FanDuel state on the Settings tab.
- Set the pot to an exact amount. The change is stored with a note.
- Ask ESPN for a suggested grade on legs that have a player and a stat filled in. The commissioner still posts the result.

## Where the decisions live

- [Product rules](docs/product.md) — the pool, the Monday rule, who can see and edit what, and how the spreadsheet was imported.
- [Architecture](docs/architecture.md) — the stack, Supabase, FanDuel links, the free odds plan, and ESPN grading.
- [Data model](docs/data-model.md) — the records the app stores, matched by the Supabase migration.

## Odds and FanDuel

Odds are typed in with the pick. The free plan of [The Odds API](https://the-odds-api.com/) can later fill FanDuel prices, the player name, and the team. That key stays on a server (a Supabase Edge Function), not in this site. A leg already on the bet-slip link keeps its market id and selection id.

**Open in FanDuel** builds `https://{state}.sportsbook.fanduel.com/addToBetslip` with one `marketId` and `selectionId` per leg. It opens the slip. It does not place the bet. Set the two-letter state on Settings first, because FanDuel market ids differ by state.

## Supabase

The migrations in `supabase/migrations` build the `swinter` schema: seasons, players, weeks, picks, a ledger, and pot snapshots. This Supabase database is shared with other projects, so nothing in those migrations writes to `public` or to another app's schema. Row-level security lets any signed-in player read the pool and edit their own open pick. Commissioners save the whole season through `replace_pool`.

`swinter` is included in the project's exposed Data API schemas. The client in `src/supabase.ts` selects that schema. Do not put an odds API key in a `VITE_` variable.
