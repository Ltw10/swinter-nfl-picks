# Architecture

## Stack

The app is a Vite + React + TypeScript site. Routes use a hash (`/#/week/...`) and the build uses a relative base, so the `dist` folder can sit on GitHub Pages.

`src/store.tsx` loads the season from Supabase and saves changes back. The screens still talk to `usePool()`, and `src/domain/reduce.ts` is still the only place that decides whether a change is allowed. A commissioner save calls `swinter.replace_pool`. A player save writes that one pick. **Reset to the spreadsheet** on the Settings tab replaces the shared season with the import and keeps the sign-in links.

The client is `src/supabase.ts`. It uses the `swinter` schema. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` live in `.env.local`. The value can be the publishable key. It is safe to ship only because the policies, not the key, decide who can write.

### Shared database

The connected project is **19th Hole Golf League** (`xzrejoqepngjabwfhbud`), in the Luke Side Projects org. That database is shared. The golf league already lives in the schema `nhgl`. The pool does not live in `public` or in `nhgl`. Every table, function, policy, and grant for this app is in the schema `swinter`. The migration `swinter_init` created that schema. Migrations must not create or alter objects outside `swinter`, and must not change roles or API settings in a way that removes another app's schema.

`swinter` is on the project's exposed Data API schemas, alongside the schemas that were already listed. The client selects it:

```ts
createClient(url, anonKey, { db: { schema: 'swinter' } })
```

`anon` is not granted use of `swinter`. Signed-in players and the service role are. Auth is shared with the other app on this project. The sign-in email is the project's Magic link template, edited to send `{{ .Token }}` instead of a link, and the same change is on the Confirm signup template. The screen collects that six-digit code. The first commissioner then uses a one-time setup code. After that, a player links when their roster email matches the sign-in email.

### Connecting the Supabase MCP

The project config is `.cursor/mcp.json`, pointed at `https://mcp.supabase.com/mcp`. Cursor does not always pop a sign-in window when that file appears. Open **Settings → Tools & MCP**, find the Supabase server, and use its connect or login control. Reload the window if the server is missing. This chat only gains the tools after that login succeeds.

Once connected, migrations are applied with the server's migration tool, and only as SQL that stays inside `swinter`. Tell the chat which Supabase project to use if the account has more than one.

## Domain

`src/domain/reduce.ts` is the only place that changes the season. The screens dispatch actions. Tests in `src/domain/pool.test.ts` cover the import, the odds floor, settlement math, the Monday rule, a commissioner's correction, and the FanDuel link.

Money is integer cents. A week budget is `round(pot * basisPoints / 10000)`. 15% of $80.00 is $12.00. 15% of $93.43 is $14.01. FanDuel Bet Protect charges 3% of the wager on top of that wager, so the amount placed in FanDuel is the largest stake whose wager plus the fee stays inside the week budget.

Settlement of an app week replaces that week's generated ledger rows (stake, payout, miss fees) so posting again does not double-charge. Adjustments and the imported balance are not generated, so they stay. Sheet weeks default to saving grades only. Their money is already inside the imported pot.

## FanDuel

`src/domain/fanduel.ts` builds:

```text
https://{state}.sportsbook.fanduel.com/addToBetslip?marketId[0]=…&selectionId[0]=…&marketId[1]=…
```

The state comes from Settings. Selection ids are the same across states; market ids are not, so a Kentucky market id fails on another state's slip. Legs without ids are left off the link and listed in the checklist, which can be copied for the person placing the bet.

The link opens a slip. The commissioner still confirms the stake and the price FanDuel offers, then types those numbers into the settlement form. Same-game legs are repriced by FanDuel. The in-app parlay price is the product of the decimal odds and is labeled as an estimate.

## Odds, without a paid plan

Use the free Starter plan of The Odds API: 500 credits a month. FanDuel is included, including player props and alternate lines (the 70+ and 4+ markets this pool bets), and the response can include the selection ids the bet-slip link needs. Listing games is free. Each prop market on each game costs one credit. A full Sunday board is on the order of 140 credits, and three of those fit in a month. Four weekly dumps do not.

The way to stay inside the free plan:

- Save fetched markets in the database and read the copy.
- Load player names from ESPN. Fetch FanDuel odds only after the player or team and the bet are chosen.
- Keep each fetched market for the week, so the next person who wants that same bet on that game does not spend credits again.
- Show the remaining credits, which the API returns, and stop calling when the month is thin.
- If the month runs out, keep the last saved lines and let a player type the line and the odds. A typed leg joins the bet-slip link once it has a selection id.

The API key lives in a Supabase Edge Function named `odds`, as the secret `ODDS_API_KEY`. A `VITE_` variable would ship the key to every browser, so the app does not have a key field. On a week page, a player presses their name and then Make pick. They choose a game. The function lists games for free. The app then loads that game's ESPN rosters and keeps quarterbacks, running backs, receivers, and tight ends, including injured players. Choosing a player shows passing yards, passing touchdowns, rushing yards, rushing plus receiving yards, receiving yards, receptions, and anytime touchdown. Choosing a team shows moneyline, spread, and over/under. After that choice, the function loads only the FanDuel markets for that bet. A saved market is reused for the week. Choosing a line fills the pick name, the price, the ESPN fields, and the FanDuel selection id when the feed sends one. When the commissioner locks the week, the function fetches the current price of each filed bet and stores that price.

ESPN's public scoreboard has scores and some game lines. Its roster feed has the player names used to choose a pick. Neither has FanDuel prop prices or bet-slip ids, so ESPN is used for names and grading. Other free FanDuel feeds were set aside: TheRundown's free key stops at the moneyline, spread, and total, and the newer FanDuel-only APIs are either too small on their free tier or do not return bet-slip ids.

## ESPN grading

`src/domain/espn.ts` reads two public endpoints, with no key:

- `site.api.espn.com/.../nfl/scoreboard?dates={year}&seasontype=2&week={n}`
- `site.api.espn.com/.../nfl/summary?event={id}` for each final game

Receiving yards, receptions, rushing yards, and passing stats come from the box score. Rushing plus receiving is the sum. Anytime touchdown comes from the scoring plays, so a reception, a rush, and a return all count. The passer on a touchdown throw is not marked as the scorer.

A name matches the box score only when it is the same name. A stored ESPN athlete id matches that player and does not fall back to someone else. Two name matches leave the leg pending. A player in no box score is suggested as a void. Someone who played but has no line in that stat table is graded as zero. Player props from The Odds API use the outcome's player description and its team field. A moneyline or spread uses the outcome name as the team.

The commissioner can change every suggestion. ESPN revises stats, and "active but never took a snap" is the case a box score can get wrong. Nothing hits the pot until they post.

The week page leaves Actual blank until a commissioner presses Grade Results from ESPN. That button saves each finished leg’s box-score number, then writes the grades. Clearing a leg, or saving a different bet on the same pick, deletes that saved actual.

Official weeks labeled "Week N" carry ESPN week N. Monday specials use the parent week's number, because that scoreboard includes the Monday game. Opening Day and Thanksgiving do not guess a week number.

## What is left

- Refreshing bet-slip ids when FanDuel replaces a line, so the link still opens. Locking updates the price of a line that is still listed.
- The end-of-year equal split, as a ledger distribution once the season is closed.
