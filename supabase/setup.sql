-- Language Learning Lab: sync between devices.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- How it's protected: the tables have row level security on and no policies, so the
-- public key in the app can't read or write them directly. The app can only call the
-- two functions below, and each needs your private sync code (the "space"). Without
-- the code there's nothing to read.

create sequence if not exists lab_seq;

-- Every answer from every device. Append-only: rows are never changed, except that an
-- Undo marks one as undone.
create table if not exists lab_reviews (
  space   text   not null,
  id      text   not null,
  card_id text   not null,
  log     jsonb  not null,
  undone  boolean not null default false,
  seq     bigint not null default nextval('lab_seq'),
  primary key (space, id)
);
create index if not exists lab_reviews_seq on lab_reviews (space, seq);

-- Small things that aren't answers: settings, your own words, cards you switched on/off.
-- Newest change wins.
create table if not exists lab_state (
  space text not null,
  kind  text not null,
  key   text not null,
  value jsonb not null,
  at    timestamptz not null,
  primary key (space, kind, key)
);

alter table lab_reviews enable row level security;
alter table lab_state enable row level security;
revoke all on lab_reviews, lab_state from anon, authenticated;
revoke all on sequence lab_seq from anon, authenticated;

create or replace function lab_push(p_space text, p_reviews jsonb, p_undone jsonb, p_state jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_space is null or length(p_space) < 20 then raise exception 'bad sync code'; end if;
  if jsonb_array_length(coalesce(p_reviews, '[]')) > 2000 then raise exception 'too many reviews in one push'; end if;

  insert into lab_reviews (space, id, card_id, log)
  select p_space, r->>'id', r->>'cardId', r
  from jsonb_array_elements(coalesce(p_reviews, '[]')) r
  on conflict (space, id) do nothing;

  -- Undo: mark as undone (and give it a new seq so other devices see the change).
  insert into lab_reviews (space, id, card_id, log, undone)
  select p_space, u->>'id', u->>'cardId', '{}'::jsonb, true
  from jsonb_array_elements(coalesce(p_undone, '[]')) u
  on conflict (space, id) do update set undone = true, seq = nextval('lab_seq')
  where not lab_reviews.undone;

  insert into lab_state (space, kind, key, value, at)
  select p_space, s->>'kind', s->>'key', s->'value', (s->>'at')::timestamptz
  from jsonb_array_elements(coalesce(p_state, '[]')) s
  on conflict (space, kind, key) do update set value = excluded.value, at = excluded.at
  where lab_state.at < excluded.at;
end $$;

-- Everything after `p_after` (up to 1000 answers at a time) plus all the small state.
create or replace function lab_pull(p_space text, p_after bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_space is null or length(p_space) < 20 then raise exception 'bad sync code'; end if;
  return jsonb_build_object(
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('seq', seq, 'id', id, 'cardId', card_id, 'log', log, 'undone', undone) order by seq)
      from (select * from lab_reviews where space = p_space and seq > p_after order by seq limit 1000) r
    ), '[]'),
    'state', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'key', key, 'value', value, 'at', at))
      from lab_state where space = p_space
    ), '[]')
  );
end $$;

revoke all on function lab_push(text, jsonb, jsonb, jsonb), lab_pull(text, bigint) from public;
grant execute on function lab_push(text, jsonb, jsonb, jsonb), lab_pull(text, bigint) to anon, authenticated;
