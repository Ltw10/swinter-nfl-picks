-- The claim function declared a variable named email, which collided with
-- players.email and aborted linking before the setup code was checked.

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
