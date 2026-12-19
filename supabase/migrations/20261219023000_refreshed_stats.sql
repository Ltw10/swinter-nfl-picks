-- Season production and box-score actuals used by the Stats page.
-- Players can read them. Only a commissioner can replace them, through save_refreshed_stats.

create table swinter.player_season_stats (
  athlete_id text not null,
  season_year integer not null,
  games integer not null,
  yards integer not null,
  fetched_at timestamptz not null default now(),
  primary key (athlete_id, season_year),
  constraint player_season_stats_athlete check (athlete_id ~ '^[0-9]{1,12}$'),
  constraint player_season_stats_games check (games >= 0),
  constraint player_season_stats_yards check (yards >= 0)
);

create table swinter.leg_actuals (
  pick_id text primary key,
  actual numeric not null,
  fetched_at timestamptz not null default now()
);

alter table swinter.player_season_stats enable row level security;
alter table swinter.leg_actuals enable row level security;

revoke all on table swinter.player_season_stats from public, anon, authenticated;
revoke all on table swinter.leg_actuals from public, anon, authenticated;
grant select on table swinter.player_season_stats to authenticated;
grant select on table swinter.leg_actuals to authenticated;
grant select, insert, update, delete on table swinter.player_season_stats to service_role;
grant select, insert, update, delete on table swinter.leg_actuals to service_role;

create policy "players read season stats"
  on swinter.player_season_stats for select to authenticated
  using (swinter.current_player_id() is not null);

create policy "players read leg actuals"
  on swinter.leg_actuals for select to authenticated
  using (swinter.current_player_id() is not null);

create or replace function swinter.save_refreshed_stats(season_year integer, season_rows jsonb, actual_rows jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
begin
  if not swinter.is_commissioner() then
    raise exception 'Only a commissioner can refresh stats.';
  end if;
  if season_year is null or season_year < 2000 or season_year > 2100 then
    raise exception 'Season year is not valid.';
  end if;
  if jsonb_typeof(season_rows) <> 'array' or jsonb_typeof(actual_rows) <> 'array' then
    raise exception 'Stats payload is not valid.';
  end if;

  delete from swinter.player_season_stats where player_season_stats.season_year = save_refreshed_stats.season_year;
  insert into swinter.player_season_stats (athlete_id, season_year, games, yards, fetched_at)
  select
    row.athlete_id,
    save_refreshed_stats.season_year,
    row.games,
    row.yards,
    now()
  from jsonb_to_recordset(season_rows) as row(athlete_id text, games integer, yards integer)
  where row.athlete_id ~ '^[0-9]{1,12}$'
    and row.games >= 0
    and row.yards >= 0;

  delete from swinter.leg_actuals where pick_id is not null;
  insert into swinter.leg_actuals (pick_id, actual, fetched_at)
  select row.pick_id, row.actual, now()
  from jsonb_to_recordset(actual_rows) as row(pick_id text, actual numeric)
  where row.pick_id is not null
    and length(row.pick_id) between 1 and 120
    and row.actual is not null;
end;
$$;

revoke all on function swinter.save_refreshed_stats(integer, jsonb, jsonb) from public, anon;
grant execute on function swinter.save_refreshed_stats(integer, jsonb, jsonb) to authenticated, service_role;
