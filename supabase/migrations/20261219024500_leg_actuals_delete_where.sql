-- Safe updates reject a DELETE with no WHERE clause.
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
