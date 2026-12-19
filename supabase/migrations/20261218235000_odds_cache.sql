-- Saved FanDuel boards. The odds Edge Function writes these with the service role.
-- Signed-in browsers never read or write this table, and the API key is not stored here.

create table swinter.odds_cache (
  cache_key text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  credits_remaining integer
);

alter table swinter.odds_cache enable row level security;

revoke all on table swinter.odds_cache from public, anon, authenticated;
grant select, insert, update, delete on table swinter.odds_cache to service_role;
