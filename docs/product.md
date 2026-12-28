# Product rules

This is the 2026 Swinter NFL pool, moved off the spreadsheet. The numbers below are the defaults. A commissioner changes them on the Settings tab. A change applies to weeks that are still open and to settlements that have not been posted. A week already settled keeps the stake, miss fee, and ticket it was closed with. Correcting that week means editing it directly.

## The pool

Eight people buy in at **$10**. The spreadsheet's bankroll after Week 14 is **$93.43**, and that is the pot the app starts from.

Each official week, one person places a single FanDuel parlay of the group's legs. The week still costs **15%** of the pot, rounded to the cent. Week 15's cost on the imported pot is **$14.01**. FanDuel Bet Protect adds **3%** on top of the wager, so the amount placed in FanDuel is the largest stake whose wager plus that fee stays inside the 15%. On that $14.01 week the FanDuel bet is **$13.60**.

A player files one leg. The price has to be **-300 or longer**: -300, -150, and +100 are allowed, and -400 is not. "Longer" is the better price for the bettor. Players can see everyone else's picks before they submit and before the commissioner locks the week.

At the end of the year the pot splits equally among the active players. The app records the rules for that split; it does not move the money yet.

## What a miss costs

On an official week, a missed leg costs **$5**, added to the pot. No pick at settlement counts as a miss. A push or a void does not. Specials, including Monday, do not charge the miss fee.

The commissioner enters the week cost FanDuel actually took, including the protect fee, and the cash FanDuel returned. A loss subtracts that cost and adds the miss fees. A win subtracts that cost and adds the payout (the payout includes the FanDuel wager coming back). A void does not take the stake.

## Monday

Monday opens when the number of Sunday hits is **at or below half the active roster**, and at least one person hit. With eight people, four hits open it and five do not. Zero hits leave it closed.

Only the players who hit on Sunday can file a Monday leg. A miss, a push, a void, or a skipped Sunday pick does not get in. The Monday week still costs **3%** of the pot after Sunday's settlement. The FanDuel wager is that cost with the 3% protect fee backed out.

If a commissioner later changes a Sunday grade, Monday is rewritten to match, as long as that Monday week is not already locked or settled. A locked or settled Monday is left in place. Re-posting the Sunday settlement applies the rule again.

A commissioner can also open an extra slate, such as the Thursday special already in the spreadsheet. That slate uses the Monday stake percent and starts open to the whole group. Thanksgiving is an official week, not a special: it uses the 15% stake and the miss fee. That matches how the sheet treated it.

## Who can do what

Everyone in the pool can read the board, the pot, the standings, and the settings. Everyone can also open the week's FanDuel bet slip.

A player can file and edit their own leg while the week is open, and only if they are eligible.

A commissioner is an admin for the whole account:

- Edit any leg at any time, including after lock and after the games. They can also save a leg that no longer clears the odds floor, which is how a moved FanDuel line gets corrected.
- Change any grade, including one suggested by ESPN. Posting the correction rewrites that week's miss fees, stake, payout, and Monday invite list.
- Lock, unlock, open, and void weeks.
- Set the pot to an exact dollar amount. The app stores the difference as an adjustment with a required note.
- Change every rule on the Settings tab.
- Add and remove players, set sign-in emails, and choose who else is an admin, on the Users tab. The last admin cannot be removed.

Luke W. is the admin in the imported season. Add the others from Users.

Sign-in is the access boundary. A commissioner is always acting as themselves. They click a pick on the board or the week page to change that leg or its result, including after lock. A player clicks only their own open pick.

## Grading

ESPN can suggest a result when a leg has the player's ESPN name, or their ESPN athlete id, and a stat: receiving yards, receptions, rushing yards, rushing plus receiving yards, passing yards, passing touchdowns, or anytime touchdown. The name has to match exactly. "70+" is stored as Over 69.5, which is how that bet is priced. A player missing from the box score is suggested as a void, because FanDuel pulls a leg when someone does not play. The commissioner confirms or changes every suggestion before it affects the pot or Monday.

The Actual column stays blank until a commissioner presses Grade Results from ESPN. Clearing a leg also clears its actual.

Moneyline and spread legs are graded by hand.

Legs imported from the spreadsheet keep their original text. When that text names one player, the app stores the ESPN name, team, athlete id, and the stat written in the pick. They still have no odds. ESPN will not grade a leg that has no stat, or a week with no ESPN week number. Their season records are shown in the standings as the sheet printed them (Allen and Jordan 12–3, through Luke 6–9). Those records look one week behind the pot, which already includes Week 14. Grading old weeks in the app fills the "Graded" column without moving the imported pot, unless the commissioner checks "Post stake, payout, and miss fees."

## The spreadsheet

`Swinter Picks Pool 2026 - Sheet1.csv` is the import source.

- Pick text is kept. A stray cell reading "Mar" under Week 7, with no name, is ignored.
- The win-loss table at the bottom is stored on each player as the sheet record. It is not turned into per-week hits, because the sheet does not say who missed which week.
- The pot is one imported balance: the last "Next Week Pot," **$93.43**. The chart draws the sheet's running pot, including the weeks where the cells do not quite add up.
- Week 7 is off by a dollar in the sheet (`$85.90 − $12.89` is `$73.01`, and the sheet says `$72.01`). The import does not try to repair that. It keeps the ending pot.
- One Monday column shows `$30.10` in the misses row while the pot went up. That was a winning special's profit, not miss fees. It is inside the imported balance, not stored as eight miss charges.
- Week 15 is open. Weeks 16 through 18 are scheduled until a commissioner opens them. The suggested lock for Week 15 is Sunday, December 20, 2026, at 1:00 p.m. Eastern. The clock does not lock the week by itself.
