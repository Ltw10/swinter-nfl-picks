-- Actuals stay off a week until a commissioner grades from ESPN.
-- Clearing or rewriting a leg drops the saved number. replace_pool deletes and
-- reinserts picks, so actuals cannot cascade from pick deletes.

create or replace function swinter.clear_leg_actual_on_bet_change()
returns trigger
language plpgsql
security definer
set search_path = swinter
as $$
begin
  delete from swinter.leg_actuals where pick_id = new.id;
  return new;
end;
$$;

drop trigger if exists picks_clear_actual_on_bet_change on swinter.picks;
create trigger picks_clear_actual_on_bet_change
after update on swinter.picks
for each row
when (
  old.description is distinct from new.description
  or old.stat_key is distinct from new.stat_key
  or old.subject_name is distinct from new.subject_name
  or old.team is distinct from new.team
  or old.espn_athlete_id is distinct from new.espn_athlete_id
  or old.line is distinct from new.line
  or old.side is distinct from new.side
)
execute function swinter.clear_leg_actual_on_bet_change();

create or replace function swinter.delete_leg_actuals(pick_ids text[])
returns void
language plpgsql
security definer
set search_path = swinter
as $$
declare
  actor text := swinter.current_player_id();
begin
  if actor is null then
    raise exception 'Sign in before clearing a leg actual.';
  end if;
  if pick_ids is null then
    return;
  end if;

  delete from swinter.leg_actuals actual
  where actual.pick_id = any (pick_ids)
    and (
      swinter.is_commissioner()
      or exists (
        select 1 from swinter.picks pick
        where pick.id = actual.pick_id
          and pick.player_id = actor
      )
      or (
        not exists (select 1 from swinter.picks pick where pick.id = actual.pick_id)
        and right(actual.pick_id, length(actor) + 1) = '-' || actor
      )
    );
end;
$$;

create or replace function swinter.delete_orphan_leg_actuals()
returns void
language plpgsql
security definer
set search_path = swinter
as $$
begin
  if not swinter.is_commissioner() then
    raise exception 'Only a commissioner can clear leftover leg actuals.';
  end if;
  delete from swinter.leg_actuals actual
  where not exists (select 1 from swinter.picks pick where pick.id = actual.pick_id);
end;
$$;

revoke all on function swinter.clear_leg_actual_on_bet_change() from public, anon, authenticated;
revoke all on function swinter.delete_leg_actuals(text[]) from public, anon;
revoke all on function swinter.delete_orphan_leg_actuals() from public, anon;
grant execute on function swinter.delete_leg_actuals(text[]) to authenticated, service_role;
grant execute on function swinter.delete_orphan_leg_actuals() to authenticated, service_role;

-- Week 15 still has pending legs. Drop the actuals that were saved before grading.
delete from swinter.leg_actuals actual
using swinter.picks pick
where actual.pick_id = pick.id
  and pick.result = 'pending';
