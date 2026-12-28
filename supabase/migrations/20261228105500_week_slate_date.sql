-- Added slates carry the date they are played, so the board and the pot follow that date.

alter table swinter.weeks add column if not exists slate_date date;

update swinter.weeks
set
  slate_date = '2026-12-25',
  sort_order = 21.5,
  espn_week = coalesce(espn_week, 16),
  parent_week_id = coalesce(parent_week_id, 'week-22-week-16')
where id like 'special-%'
  and label ilike '%christmas%'
  and slate_date is null;

create or replace function swinter.write_pool(payload jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
declare
  sid text := payload->>'seasonId';
  kept jsonb;
begin
  if sid is null or sid = '' then
    raise exception 'Missing season';
  end if;

  insert into swinter.seasons (
    id, name, buy_in_cents, miss_fee_cents, weekly_stake_bps, monday_stake_bps,
    odds_floor, monday_threshold_bps, fanduel_state
  )
  values (
    sid,
    payload->'settings'->>'seasonName',
    (payload->'settings'->>'buyInCents')::integer,
    (payload->'settings'->>'missFeeCents')::integer,
    (payload->'settings'->>'weeklyStakeBps')::integer,
    (payload->'settings'->>'mondayStakeBps')::integer,
    (payload->'settings'->>'oddsFloor')::integer,
    (payload->'settings'->>'mondayThresholdBps')::integer,
    coalesce(payload->'settings'->>'fanduelState', '')
  )
  on conflict (id) do update set
    name = excluded.name,
    buy_in_cents = excluded.buy_in_cents,
    miss_fee_cents = excluded.miss_fee_cents,
    weekly_stake_bps = excluded.weekly_stake_bps,
    monday_stake_bps = excluded.monday_stake_bps,
    odds_floor = excluded.odds_floor,
    monday_threshold_bps = excluded.monday_threshold_bps,
    fanduel_state = excluded.fanduel_state;

  insert into swinter.players (
    id, season_id, name, email, is_commissioner, active, sheet_official, sheet_specials, sort_order
  )
  select
    p.id,
    sid,
    p.name,
    coalesce(p.email, ''),
    coalesce(p."isCommissioner", false),
    coalesce(p.active, true),
    p."sheetOfficial",
    p."sheetSpecials",
    t.ord::integer
  from jsonb_array_elements(payload->'players') with ordinality as t(value, ord)
  cross join lateral jsonb_to_record(t.value) as p(
    id text,
    name text,
    email text,
    "isCommissioner" boolean,
    active boolean,
    "sheetOfficial" text,
    "sheetSpecials" text
  )
  on conflict (id) do update set
    season_id = excluded.season_id,
    name = excluded.name,
    email = excluded.email,
    is_commissioner = excluded.is_commissioner,
    active = excluded.active,
    sheet_official = excluded.sheet_official,
    sheet_specials = excluded.sheet_specials,
    sort_order = excluded.sort_order;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'slateDate', slate_date,
    'sortOrder', sort_order,
    'espnWeek', espn_week,
    'parentWeekId', parent_week_id
  )), '[]'::jsonb)
  into kept
  from swinter.weeks
  where season_id = sid and slate_date is not null;

  delete from swinter.picks
  where week_id in (select id from swinter.weeks where season_id = sid);

  delete from swinter.ledger_entries where season_id = sid;
  delete from swinter.pot_snapshots where season_id = sid;
  delete from swinter.weeks where season_id = sid and parent_week_id is not null;
  delete from swinter.weeks where season_id = sid;

  delete from swinter.players
  where season_id = sid
    and id not in (
      select p.id
      from jsonb_to_recordset(payload->'players') as p(id text)
    );

  insert into swinter.weeks (
    id, season_id, label, type, status, ledger_mode, sort_order, locks_at,
    parent_week_id, eligible_player_ids, monday_rule, espn_week, slate_date, stake_bps,
    settled_stake_cents, settled_miss_fee_cents, settled_ticket_status,
    settled_payout_cents, settled_odds
  )
  select
    w.id,
    sid,
    w.label,
    w.type,
    w.status,
    w."ledgerMode",
    w."sortOrder",
    w."locksAt",
    w."parentWeekId",
    case
      when w."eligiblePlayerIds" is null or jsonb_typeof(w."eligiblePlayerIds") = 'null' then null
      else (
        select coalesce(array_agg(elem), array[]::text[])
        from jsonb_array_elements_text(w."eligiblePlayerIds") as elem
      )
    end,
    coalesce(w."mondayRule", false),
    w."espnWeek",
    nullif(w."slateDate", '')::date,
    w."stakeBps",
    w."settledStakeCents",
    w."settledMissFeeCents",
    w."settledTicketStatus",
    w."settledPayoutCents",
    w."settledOdds"
  from jsonb_to_recordset(payload->'weeks') as w(
    id text,
    label text,
    type text,
    status text,
    "ledgerMode" text,
    "sortOrder" numeric,
    "locksAt" timestamptz,
    "parentWeekId" text,
    "eligiblePlayerIds" jsonb,
    "mondayRule" boolean,
    "espnWeek" integer,
    "slateDate" text,
    "stakeBps" integer,
    "settledStakeCents" integer,
    "settledMissFeeCents" integer,
    "settledTicketStatus" text,
    "settledPayoutCents" integer,
    "settledOdds" integer
  )
  order by w."sortOrder";

  update swinter.weeks as week
  set
    slate_date = (item->>'slateDate')::date,
    sort_order = case
      when week.sort_order > (
        select coalesce(max(other.sort_order), 0)
        from swinter.weeks as other
        where other.season_id = sid and other.id not like 'special-%'
      ) then (item->>'sortOrder')::numeric
      else week.sort_order
    end,
    espn_week = coalesce(week.espn_week, (item->>'espnWeek')::integer),
    parent_week_id = coalesce(week.parent_week_id, item->>'parentWeekId')
  from jsonb_array_elements(kept) as item
  where week.id = item->>'id'
    and week.slate_date is null;

  insert into swinter.picks (
    id, week_id, player_id, description, american_odds, stat_key, subject_name,
    team, espn_athlete_id, line, side, fanduel_market_id, fanduel_selection_id,
    result, result_note, paid_up, updated_at, updated_by
  )
  select
    k.id,
    k."weekId",
    k."playerId",
    k.description,
    k."americanOdds",
    k."statKey",
    nullif(k."subjectName", ''),
    nullif(k.team, ''),
    nullif(k."espnAthleteId", ''),
    k.line,
    k.side,
    nullif(k."fanduelMarketId", ''),
    nullif(k."fanduelSelectionId", ''),
    coalesce(k.result, 'pending'),
    k."resultNote",
    coalesce(k."paidUp", false),
    coalesce(k."updatedAt", now()),
    k."updatedBy"
  from jsonb_to_recordset(payload->'picks') as k(
    id text,
    "weekId" text,
    "playerId" text,
    description text,
    "americanOdds" integer,
    "statKey" text,
    "subjectName" text,
    team text,
    "espnAthleteId" text,
    line numeric,
    side text,
    "fanduelMarketId" text,
    "fanduelSelectionId" text,
    result text,
    "resultNote" text,
    "paidUp" boolean,
    "updatedAt" timestamptz,
    "updatedBy" text
  );

  insert into swinter.ledger_entries (
    id, season_id, week_id, player_id, type, amount_cents, note, created_at, created_by, generated
  )
  select
    e.id,
    sid,
    e."weekId",
    e."playerId",
    e.type,
    e."amountCents",
    e.note,
    coalesce(e."createdAt", now()),
    e."createdBy",
    coalesce(e.generated, false)
  from jsonb_to_recordset(payload->'ledger') as e(
    id text,
    "weekId" text,
    "playerId" text,
    type text,
    "amountCents" integer,
    note text,
    "createdAt" timestamptz,
    "createdBy" text,
    generated boolean
  );

  insert into swinter.pot_snapshots (id, season_id, label, pot_cents, kind)
  select
    'snap-' || lpad(t.ord::text, 4, '0'),
    sid,
    t.value->>'label',
    (t.value->>'potCents')::integer,
    t.value->>'kind'
  from jsonb_array_elements(payload->'snapshots') with ordinality as t(value, ord);
end;
$$;
