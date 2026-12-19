-- Store each imported week's stake from the spreadsheet Bet Amount.
-- Only fills weeks that still have no saved stake. Schema stays swinter.

update swinter.weeks as week
set
  settled_stake_cents = stake.settled_stake_cents,
  stake_bps = stake.stake_bps
from (
  values
    ('week-0-opening-day', 1200, 1500),
    ('week-1-week-1', 1245, 1500),
    ('week-2-week-2', 1358, 1500),
    ('week-3-week-2-mnf-special', 291, 300),
    ('week-4-week-3', 1411, 1500),
    ('week-5-week-3-mnf-special', 300, 300),
    ('week-6-week-4', 1454, 1500),
    ('week-7-week-5', 1311, 1500),
    ('week-8-week-6', 1340, 1500),
    ('week-9-week-7', 1289, 1500),
    ('week-10-week-8', 1380, 1500),
    ('week-11-week-9', 1248, 1500),
    ('week-12-week-10', 1286, 1500),
    ('week-13-mnf-special', 294, 300),
    ('week-14-tnf-special', 375, 300),
    ('week-15-week-11', 1819, 1500),
    ('week-16-thankgiving-week', 1747, 1545),
    ('week-17-week-12', 1631, 1544),
    ('week-18-mnf-special', 338, 309),
    ('week-19-week-13', 1634, 1543),
    ('week-20-week-14', 1616, 1545)
) as stake(id, settled_stake_cents, stake_bps)
where week.id = stake.id
  and week.ledger_mode = 'sheet'
  and week.settled_stake_cents is null
  and week.stake_bps is null;
