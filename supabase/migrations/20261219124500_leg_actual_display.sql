-- Week pages show a saved actual: a yard or reception number, a touchdown count,
-- a final score, or a game total. Completed games do not change after they are stored.

alter table swinter.leg_actuals
  alter column actual drop not null;

alter table swinter.leg_actuals
  add column if not exists display text;

update swinter.leg_actuals
set display = case
  when actual = trunc(actual) then trunc(actual)::bigint::text
  else actual::text
end
where display is null
  and actual is not null;

alter table swinter.leg_actuals
  drop constraint if exists leg_actuals_value;

alter table swinter.leg_actuals
  add constraint leg_actuals_value
  check (
    actual is not null
    or (display is not null and length(display) between 1 and 80)
  );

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
  insert into swinter.leg_actuals (pick_id, actual, display, fetched_at)
  select
    row.pick_id,
    row.actual,
    coalesce(nullif(btrim(row.display), ''), case
      when row.actual = trunc(row.actual) then trunc(row.actual)::bigint::text
      else row.actual::text
    end),
    now()
  from jsonb_to_recordset(actual_rows) as row(pick_id text, actual numeric, display text)
  where row.pick_id is not null
    and length(row.pick_id) between 1 and 120
    and (
      row.actual is not null
      or (row.display is not null and length(btrim(row.display)) between 1 and 80)
    );
end;
$$;

create or replace function swinter.save_leg_actuals(actual_rows jsonb)
returns void
language plpgsql
security definer
set search_path = swinter
as $$
begin
  if not swinter.is_commissioner() then
    raise exception 'Only a commissioner can save leg actuals.';
  end if;
  if jsonb_typeof(actual_rows) <> 'array' then
    raise exception 'Stats payload is not valid.';
  end if;

  insert into swinter.leg_actuals (pick_id, actual, display, fetched_at)
  select
    row.pick_id,
    row.actual,
    coalesce(nullif(btrim(row.display), ''), case
      when row.actual = trunc(row.actual) then trunc(row.actual)::bigint::text
      else row.actual::text
    end),
    now()
  from jsonb_to_recordset(actual_rows) as row(pick_id text, actual numeric, display text)
  where row.pick_id is not null
    and length(row.pick_id) between 1 and 120
    and exists (select 1 from swinter.picks where picks.id = row.pick_id)
    and (
      row.actual is not null
      or (row.display is not null and length(btrim(row.display)) between 1 and 80)
    )
  on conflict (pick_id) do update
    set actual = excluded.actual,
        display = excluded.display,
        fetched_at = excluded.fetched_at;
end;
$$;

revoke all on function swinter.save_refreshed_stats(integer, jsonb, jsonb) from public, anon;
grant execute on function swinter.save_refreshed_stats(integer, jsonb, jsonb) to authenticated, service_role;

revoke all on function swinter.save_leg_actuals(jsonb) from public, anon;
grant execute on function swinter.save_leg_actuals(jsonb) to authenticated, service_role;
