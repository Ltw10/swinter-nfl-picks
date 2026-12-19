-- Players can remove their own leg while the week is still open.
-- Commissioners already write any pick, including after lock.

create policy "players delete their open pick"
  on swinter.picks for delete to authenticated
  using (
    player_id = swinter.current_player_id()
    and exists (select 1 from swinter.weeks w where w.id = week_id and w.status = 'open')
    and (
      exists (select 1 from swinter.weeks w where w.id = week_id and w.eligible_player_ids is null)
      or exists (
        select 1 from swinter.weeks w
        where w.id = week_id and swinter.current_player_id() = any (w.eligible_player_ids)
      )
    )
  );
