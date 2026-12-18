-- Swinter pool, on a Supabase database shared with other apps.
-- Every table, function, and policy for this app lives in the swinter schema.
-- Nothing here creates or alters objects in public or in any other app's schema.
--
-- swinter is included in the project's exposed Data API schemas.
-- That list stays additive: public and the other apps stay exposed.
-- The app client must use supabase.schema('swinter').

create schema if not exists swinter;

grant usage on schema swinter to authenticated, service_role;

create table swinter.seasons (
  id uuid primary key default gen_random_uuid(),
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
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references swinter.seasons(id) on delete cascade,
  auth_user_id uuid references auth.users(id),
  name text not null,
  email text not null default '',
  is_commissioner boolean not null default false,
  active boolean not null default true,
  sheet_official text,
  sheet_specials text
);

create unique index players_season_email on swinter.players (season_id, email) where email <> '';

create table swinter.weeks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references swinter.seasons(id) on delete cascade,
  label text not null,
  type text not null check (type in ('official', 'special')),
  status text not null check (status in ('scheduled', 'open', 'locked', 'settled', 'void')),
  ledger_mode text not null check (ledger_mode in ('sheet', 'app')),
  sort_order numeric not null,
  locks_at timestamptz,
  parent_week_id uuid references swinter.weeks(id),
  eligible_player_ids uuid[],
  monday_rule boolean not null default false,
  espn_week integer,
  settled_stake_cents integer,
  settled_miss_fee_cents integer,
  settled_ticket_status text check (settled_ticket_status in ('won', 'lost', 'void')),
  settled_payout_cents integer,
  settled_odds integer
);

create table swinter.picks (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references swinter.weeks(id) on delete cascade,
  player_id uuid not null references swinter.players(id) on delete cascade,
  description text not null,
  american_odds integer,
  stat_key text,
  subject_name text,
  line numeric,
  side text,
  fanduel_market_id text,
  fanduel_selection_id text,
  result text not null default 'pending' check (result in ('pending', 'hit', 'miss', 'push', 'void')),
  result_note text,
  updated_at timestamptz not null default now(),
  updated_by uuid references swinter.players(id),
  unique (week_id, player_id)
);

create table swinter.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references swinter.seasons(id) on delete cascade,
  week_id uuid references swinter.weeks(id),
  player_id uuid references swinter.players(id),
  type text not null check (type in ('import', 'buy_in', 'stake', 'payout', 'miss_fee', 'adjustment', 'distribution')),
  amount_cents integer not null,
  note text not null,
  created_at timestamptz not null default now(),
  created_by uuid references swinter.players(id),
  generated boolean not null default false
);

create table swinter.pot_snapshots (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references swinter.seasons(id) on delete cascade,
  label text not null,
  pot_cents integer not null,
  kind text not null check (kind in ('sheet', 'app'))
);

alter table swinter.seasons enable row level security;
alter table swinter.players enable row level security;
alter table swinter.weeks enable row level security;
alter table swinter.picks enable row level security;
alter table swinter.ledger_entries enable row level security;
alter table swinter.pot_snapshots enable row level security;

create or replace function swinter.current_player_id()
returns uuid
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

create policy "commissioners edit seasons"
  on swinter.seasons for update to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

create policy "players read players"
  on swinter.players for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "commissioners write players"
  on swinter.players for all to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

create policy "players read weeks"
  on swinter.weeks for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "commissioners write weeks"
  on swinter.weeks for all to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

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

create policy "commissioners write the ledger"
  on swinter.ledger_entries for all to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

create policy "players read snapshots"
  on swinter.pot_snapshots for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "commissioners write snapshots"
  on swinter.pot_snapshots for all to authenticated
  using (swinter.is_commissioner())
  with check (swinter.is_commissioner());

grant select, insert, update, delete on all tables in schema swinter to authenticated;
grant all on all tables in schema swinter to service_role;
grant execute on all functions in schema swinter to authenticated, service_role;

alter default privileges in schema swinter
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema swinter
  grant all on tables to service_role;
alter default privileges in schema swinter
  grant execute on functions to authenticated, service_role;
