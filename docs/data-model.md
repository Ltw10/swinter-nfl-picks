# Data model

The app and the migrations in `supabase/migrations` describe the same season. In Postgres those objects are in the `swinter` schema, not `public`, because the Supabase database is shared with other projects. Player ids are the text ids from the spreadsheet, such as `luke-w`. Money is cents. Stake percents are basis points: 1500 is 15%, 300 is 3%, 5000 is half.

## Settings

One row per season.

| Field | Default | Meaning |
| --- | --- | --- |
| season name | 2026 | Shown in the header |
| buy-in | 1000 | $10, charged when someone joins a new season |
| miss fee | 500 | $5 per missed official leg |
| weekly stake | 1500 | 15% of the pot |
| Monday stake | 300 | 3% of the pot |
| odds floor | -300 | American price a player must beat or equal |
| Monday threshold | 5000 | Monday opens when hits are at or below this share of the roster |
| FanDuel state | empty | Two-letter host for the bet-slip link |

## Players

`id`, `name`, `email`, `isCommissioner`, `active`, plus the sheet's official and specials records. Email is the sign-in address. The next time that person signs in, the account links to this player. `isCommissioner` is the admin flag. `active` false removes someone from new weeks and keeps their old legs.

## Weeks

`type` is `official` or `special`. `status` is `scheduled`, `open`, `locked`, `settled`, or `void`.

`ledgerMode` is `sheet` or `app`. Sheet weeks are the imported season. Grading them does not post money unless a commissioner asks. App weeks are Week 15 onward, and any Monday or extra slate the app creates.

`eligiblePlayerIds` null means the whole active roster may pick. The Monday rule sets it to the Sunday hitters. `mondayRule` marks the week the app created, so a regrade can open or close that week without touching a Thursday special from the sheet.

`parentWeekId` ties a special to the official week it followed. `espnWeek` is the NFL week number passed to ESPN, or null when we should not guess.

When a week is settled for money, the stake, miss fee, ticket status, payout, and ticket odds are stored on the week. Later edits to Settings do not recalculate them.

## Picks

One pick per player per week. The board shows `description`. `americanOdds` is the price at filing. The optional stat fields (`statKey`, `subjectName`, `team`, `line`, `side`) are what ESPN grades. `espnAthleteId` is the ESPN athlete id when the player is known. `side` is `over`, `under`, or `yes` for an anytime touchdown. Moneyline and spread are team bets. Over/Under is a game total.

`fanduelMarketId` and `fanduelSelectionId` are optional. Both have to be present for that leg to be added to the bet-slip link.

`result` is `pending`, `hit`, `miss`, `push`, or `void`.

## Ledger

The pot is the sum of the ledger. Entries are signed: a stake is negative, a payout and a miss fee are positive.

| Type | When |
| --- | --- |
| import | The spreadsheet's ending pot |
| stake | Removed when a week is settled as lost, won, or void (a void is stored as zero) |
| payout | Cash FanDuel returned on a win |
| miss_fee | One row per player who missed an official week |
| adjustment | A commissioner set the pot to a new amount |
| buy_in, distribution | Reserved for a new season and the year-end split |

Rows created by settlement have `generated` true and are deleted and rewritten when that week is posted again. The import and adjustments do not.

## Snapshots

The chart is the sheet's "Next Week Pot" after each column, labeled `After {week}`, plus a point written when an app week is settled. The live pot in the header is the ledger, not the last chart point. They match at import ($93.43) and diverge only if a commissioner sets the pot without settling a week. A pot adjustment does not add a chart point. The ledger still shows it.
