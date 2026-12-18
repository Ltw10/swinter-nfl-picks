-- Replace the empty uuid keys with the app's text ids, and add the
-- functions the client uses to load and save a season. Still only swinter.

drop table if exists swinter.pot_snapshots cascade;
drop table if exists swinter.ledger_entries cascade;
drop table if exists swinter.picks cascade;
drop table if exists swinter.weeks cascade;
drop table if exists swinter.players cascade;
drop table if exists swinter.seasons cascade;
drop function if exists swinter.current_player_id();
drop function if exists swinter.is_commissioner();

create table swinter.seasons (
  id text primary key,
  name text not null,
  buy_in_cents integer not null default 1000,
  miss_fee_cents integer not null default 500,
  weekly_stake_bps integer not null default 1500,
  monday_stake_bps integer not null default 300,
  odds_floor integer not null default -300,
  monday_threshold_bps integer not null default 5000,
  fanduel_state text not null default ''
);

create table swinter.players (
  id text primary key,
  season_id text not null references swinter.seasons(id) on delete cascade,
  auth_user_id uuid references auth.users(id),
  name text not null,
  email text not null default '',
  is_commissioner boolean not null default false,
  active boolean not null default true,
  sheet_official text,
  sheet_specials text,
  sort_order integer not null default 0
);

create unique index players_season_email on swinter.players (season_id, email) where email <> '';
create index players_auth_user on swinter.players (auth_user_id) where auth_user_id is not null;

create table swinter.weeks (
  id text primary key,
  season_id text not null references swinter.seasons(id) on delete cascade,
  label text not null,
  type text not null check (type in ('official', 'special')),
  status text not null check (status in ('scheduled', 'open', 'locked', 'settled', 'void')),
  ledger_mode text not null check (ledger_mode in ('sheet', 'app')),
  sort_order numeric not null,
  locks_at timestamptz,
  parent_week_id text references swinter.weeks(id),
  eligible_player_ids text[],
  monday_rule boolean not null default false,
  espn_week integer,
  settled_stake_cents integer,
  settled_miss_fee_cents integer,
  settled_ticket_status text check (settled_ticket_status in ('won', 'lost', 'void')),
  settled_payout_cents integer,
  settled_odds integer
);

create table swinter.picks (
  id text primary key,
  week_id text not null references swinter.weeks(id) on delete cascade,
  player_id text not null references swinter.players(id) on delete cascade,
  description text not null,
  american_odds integer,
  stat_key text,
  subject_name text,
  team text,
  espn_athlete_id text,
  line numeric,
  side text,
  fanduel_market_id text,
  fanduel_selection_id text,
  result text not null default 'pending' check (result in ('pending', 'hit', 'miss', 'push', 'void')),
  result_note text,
  updated_at timestamptz not null default now(),
  updated_by text,
  unique (week_id, player_id)
);

create index picks_espn_athlete_id_idx on swinter.picks (espn_athlete_id)
  where espn_athlete_id is not null;

create table swinter.ledger_entries (
  id text primary key,
  season_id text not null references swinter.seasons(id) on delete cascade,
  week_id text references swinter.weeks(id),
  player_id text references swinter.players(id),
  type text not null check (type in ('import', 'buy_in', 'stake', 'payout', 'miss_fee', 'adjustment', 'distribution')),
  amount_cents integer not null,
  note text not null,
  created_at timestamptz not null default now(),
  created_by text,
  generated boolean not null default false
);

create table swinter.pot_snapshots (
  id text primary key,
  season_id text not null references swinter.seasons(id) on delete cascade,
  label text not null,
  pot_cents integer not null,
  kind text not null check (kind in ('sheet', 'app'))
);

-- One-time setup codes. No policies and no grants for signed-in users,
-- so the hash is not readable through the Data API.
create table swinter.claim_codes (
  id text primary key,
  code_hash text not null,
  used_at timestamptz
);

alter table swinter.seasons enable row level security;
alter table swinter.players enable row level security;
alter table swinter.weeks enable row level security;
alter table swinter.picks enable row level security;
alter table swinter.ledger_entries enable row level security;
alter table swinter.pot_snapshots enable row level security;
alter table swinter.claim_codes enable row level security;

create or replace function swinter.current_player_id()
returns text
language sql
stable
security definer
set search_path = swinter
as $$
  select id from swinter.players
  where auth_user_id = auth.uid() and active
  limit 1
$$;

create or replace function swinter.is_commissioner()
returns boolean
language sql
stable
security definer
set search_path = swinter
as $$
  select exists (
    select 1 from swinter.players
    where auth_user_id = auth.uid() and active and is_commissioner
  )
$$;

create policy "players read the pool"
  on swinter.seasons for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players read players"
  on swinter.players for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players read weeks"
  on swinter.weeks for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players read picks"
  on swinter.picks for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players write their open pick"
  on swinter.picks for insert to authenticated
  with check (
    player_id = swinter.current_player_id()
    and exists (select 1 from swinter.weeks w where w.id = week_id and w.status = 'open')
    and (
      exists (select 1 from swinter.weeks w where w.id = week_id and w.eligible_player_ids is null)
      or exists (select 1 from swinter.weeks w where w.id = week_id and swinter.current_player_id() = any (w.eligible_player_ids))
    )
  );

create policy "players update their open pick"
  on swinter.picks for update to authenticated
  using (player_id = swinter.current_player_id())
  with check (
    player_id = swinter.current_player_id()
    and exists (select 1 from swinter.weeks w where w.id = week_id and w.status = 'open')
  );

create policy "commissioners write any pick"
  on swinter.picks for all to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

create policy "players read the ledger"
  on swinter.ledger_entries for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players read snapshots"
  on swinter.pot_snapshots for select to authenticated
  using (swinter.current_player_id() is not null);

-- Commissioners save through replace_pool, which checks is_commissioner()
-- and writes as the function owner. Direct table writes stay closed so a
-- signed-in player cannot replace the season outside that function.

create or replace function swinter.write_pool(payload jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
declare
  sid text := payload->>'seasonId';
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
    parent_week_id, eligible_player_ids, monday_rule, espn_week,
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
    "settledStakeCents" integer,
    "settledMissFeeCents" integer,
    "settledTicketStatus" text,
    "settledPayoutCents" integer,
    "settledOdds" integer
  )
  order by w."sortOrder";

  insert into swinter.picks (
    id, week_id, player_id, description, american_odds, stat_key, subject_name,
    team, espn_athlete_id, line, side, fanduel_market_id, fanduel_selection_id,
    result, result_note, updated_at, updated_by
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

create or replace function swinter.replace_pool(payload jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
begin
  if not swinter.is_commissioner() then
    raise exception 'Only a commissioner can save the pool';
  end if;
  perform swinter.write_pool(payload);
end;
$$;

create or replace function swinter.seed_pool(payload jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
begin
  if auth.uid() is not null then
    raise exception 'seed_pool cannot be called from a signed-in session';
  end if;
  perform swinter.write_pool(payload);
end;
$$;

create or replace function swinter.claim_session(code text)
returns text
language plpgsql
security definer
set search_path = swinter
as $$
declare
  linked text;
  jwt_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;

  select id into linked
  from swinter.players
  where auth_user_id = auth.uid() and active
  limit 1;
  if linked is not null then
    return linked;
  end if;

  if jwt_email <> '' then
    update swinter.players
    set auth_user_id = auth.uid()
    where id = (
      select players.id
      from swinter.players
      where players.auth_user_id is null
        and lower(players.email) = jwt_email
      order by players.sort_order
      limit 1
    )
    returning players.id into linked;
    if linked is not null then
      return linked;
    end if;
  end if;

  if code is null or code = '' then
    return null;
  end if;

  if not exists (
    select 1 from swinter.claim_codes
    where used_at is null and code_hash = md5(code)
  ) then
    return null;
  end if;

  if exists (
    select 1 from swinter.players
    where is_commissioner and auth_user_id is not null
  ) then
    return null;
  end if;

  update swinter.players
  set auth_user_id = auth.uid(),
      email = coalesce(nullif(auth.jwt() ->> 'email', ''), players.email)
  where players.id = 'luke-w' and players.auth_user_id is null
  returning players.id into linked;

  if linked is null then
    return null;
  end if;

  update swinter.claim_codes
  set used_at = now()
  where used_at is null and code_hash = md5(code);

  return linked;
end;
$$;

revoke all on function swinter.write_pool(jsonb) from public, anon, authenticated;
revoke all on function swinter.seed_pool(jsonb) from public, anon, authenticated;
revoke all on function swinter.replace_pool(jsonb) from public, anon, authenticated;
revoke all on function swinter.claim_session(text) from public, anon, authenticated;
revoke all on function swinter.current_player_id() from public, anon, authenticated;
revoke all on function swinter.is_commissioner() from public, anon, authenticated;

grant execute on function swinter.replace_pool(jsonb) to authenticated;
grant execute on function swinter.claim_session(text) to authenticated;
grant execute on function swinter.current_player_id() to authenticated;
grant execute on function swinter.is_commissioner() to authenticated;

grant select on swinter.seasons, swinter.players, swinter.weeks, swinter.picks, swinter.ledger_entries, swinter.pot_snapshots to authenticated;
grant insert, update on swinter.picks to authenticated;
grant all on all tables in schema swinter to service_role;
revoke all on swinter.claim_codes from anon, authenticated;
